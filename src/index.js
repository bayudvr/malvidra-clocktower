import { Client, GatewayIntentBits, Events, SlashCommandBuilder, ChannelType,
  PermissionFlagsBits as P, OverwriteType, MessageFlags, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, DiscordAPIError } from 'discord.js';
import { randomUUID } from 'node:crypto';
import { cottageChatPermissions, sendToCottage } from './cottage-chat.js';
import { freshNight, editable, assign, drawHidden, buildPlan, messageChunks, deliver } from './first-night.js';
import { detectPlayers, recommend, formatSuggestion } from './setup-advisor.js';
import { findRole, catalogEntry, roleReferenceLines, roleLookup, firstNightReference } from './catalog.js';
import { defaultScript, decodeScriptLink, fetchScriptResources, buildScript, roleOptions, nightGuide, suggestScript } from './custom-script.js';
import { effects, noteRecord, setCondition, addNote, removeNote, playerMarkers } from './story-notes.js';
import { newVotingDay, openBallot, castVote, closeBallot, tally, resultText, ballotText } from './ballot.js';
import { openStore, partitionMembers, isParticipant, validatePlayerRole, snapshotVoiceMembers, eachSafe, serialByGuild } from './core.js';

const {DISCORD_TOKEN:token, DISCORD_GUILD_ID:guildId}=process.env;
if (!token || !guildId) throw new Error('Isi DISCORD_TOKEN dan DISCORD_GUILD_ID di .env.');
const store=openStore(process.env.DATA_FILE || './data/towns.json');
const lock=serialByGuild();
const timers=new Map();
const nightPreviews=new Map();
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildVoiceStates]});
const command=(name,description)=>new SlashCommandBuilder().setName(name).setDescription(description);
const commands=[
  command('setup','Hubungkan Town Square dan buat area cottage privat.')
    .setDefaultMemberPermissions(P.ManageGuild)
    .addChannelOption(o=>o.setName('town-square').setDescription('Voice channel utama dalam kategori Daytime').addChannelTypes(ChannelType.GuildVoice).setRequired(true))
    .addRoleOption(o=>o.setName('storyteller').setDescription('Role Storyteller yang boleh mengontrol bot'))
    .addChannelOption(o=>o.setName('night-category').setDescription('Kategori Night yang sudah ada (opsional)').addChannelTypes(ChannelType.GuildCategory))
    .addRoleOption(o=>o.setName('player-role').setDescription('Role Discord peserta; penonton tanpa role ini diabaikan')),
  command('playerrole','Atur role Discord khusus peserta tanpa setup ulang')
    .addRoleOption(o=>o.setName('role').setDescription('Role peserta, bukan Storyteller atau @everyone').setRequired(true)),
  command('panel','Buka panel kontrol Storyteller'),
  command('night','Pisahkan pemain ke cottage privat'),
  command('day','Kembalikan pemain ke Town Square'),
  command('vote','Kumpulkan pemain dari ruang diskusi'),
  command('ballot','Voting nominasi interaktif (Storyteller)')
    .addSubcommand(c=>c.setName('nominate').setDescription('Mulai voting publik untuk satu nominasi')
      .addUserOption(o=>o.setName('nominator').setDescription('Pemain yang menominasikan').setRequired(true))
      .addUserOption(o=>o.setName('nominee').setDescription('Pemain yang dinominasikan').setRequired(true)))
    .addSubcommand(c=>c.setName('adjust').setDescription('Koreksi suara sebelum ditutup')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addStringOption(o=>o.setName('choice').setDescription('Suara yang berlaku').setRequired(true).addChoices({name:'Yes',value:'yes'},{name:'Pass',value:'pass'},{name:'Clear',value:'clear'})))
    .addSubcommand(c=>c.setName('close').setDescription('Kunci voting aktif dan hitung hasil'))
    .addSubcommand(c=>c.setName('cancel').setDescription('Batalkan voting aktif tanpa memakai ghost vote'))
    .addSubcommand(c=>c.setName('refresh').setDescription('Perbarui pesan voting aktif jika tampilan tertinggal'))
    .addSubcommand(c=>c.setName('result').setDescription('Lihat semua hasil nominasi hari ini'))
    .addSubcommand(c=>c.setName('end').setDescription('Tutup nominasi hari ini dan umumkan kandidat eksekusi')),
  command('timer','Mulai timer diskusi dan kumpulkan pemain setelah selesai')
    .addIntegerOption(o=>o.setName('minutes').setDescription('Durasi menit').setRequired(true).setMinValue(1).setMaxValue(30)),
  command('stoptimer','Batalkan timer diskusi'),
  command('status','Cek konfigurasi, voice channel, dan timer'),
  command('suggest','Deteksi pemain Daytime dan rekomendasikan role secara privat')
    .addStringOption(o=>o.setName('difficulty').setDescription('Target gaya dan kesulitan setup').addChoices(
      {name:'Easy / Beginner',value:'easy'},{name:'Balanced',value:'balanced'},{name:'Hard / Experienced',value:'hard'}))
    .addBooleanOption(o=>o.setName('baron').setDescription('Sertakan Baron (ubah 2 Townsfolk menjadi Outsider)')),
  command('script','Kelola script aktif untuk Storyteller')
    .addSubcommand(c=>c.setName('import').setDescription('Pakai link Copy Script Link dari Script Tool resmi')
      .addStringOption(o=>o.setName('link').setDescription('Link Script Tool').setRequired(true).setMaxLength(6000)))
    .addSubcommand(c=>c.setName('show').setDescription('Lihat script aktif'))
    .addSubcommand(c=>c.setName('trouble-brewing').setDescription('Gunakan kembali Trouble Brewing'))
    .addSubcommand(c=>c.setName('night').setDescription('Lihat panduan giliran malam untuk script aktif')
      .addStringOption(o=>o.setName('phase').setDescription('Pilih malam').setRequired(true)
        .addChoices({name:'First Night',value:'firstNight'},{name:'Other Nights',value:'otherNight'}))),
  command('firstnight','Persiapkan dan kirim informasi First Night privat')
    .addSubcommand(c=>c.setName('pick').setDescription('Pilih role dari script aktif')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addStringOption(o=>o.setName('role').setDescription('Role dari katalog').setRequired(true).setAutocomplete(true))
      .addStringOption(o=>o.setName('info').setDescription('Tambahan info privat untuk pemain').setMaxLength(1000))
      .addStringOption(o=>o.setName('eligible').setDescription('Override kandidat randomizer (opsional)').addChoices(
        {name:'Neither',value:'neither'},{name:'Drunk',value:'drunk'},{name:'Red Herring',value:'red-herring'},{name:'Both',value:'both'})))
    .addSubcommand(c=>c.setName('assign').setDescription('Assign role yang akan dilihat pemain')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addStringOption(o=>o.setName('role').setDescription('Role yang dipercaya pemain').setRequired(true).setMaxLength(80))
      .addStringOption(o=>o.setName('team').setDescription('Tim aktual untuk Evil Call').setRequired(true).addChoices(
        {name:'Good',value:'good'},{name:'Minion',value:'minion'},{name:'Demon',value:'demon'},{name:'Other',value:'other'}))
      .addStringOption(o=>o.setName('info').setDescription('Penjelasan role dan informasi privat (teks yang pemain boleh tahu)').setRequired(true).setMaxLength(1000))
      .addStringOption(o=>o.setName('eligible').setDescription('Kelayakan kandidat penanda rahasia').addChoices(
        {name:'Neither',value:'neither'},{name:'Drunk',value:'drunk'},{name:'Red Herring',value:'red-herring'},{name:'Both',value:'both'})))
    .addSubcommand(c=>c.setName('info').setDescription('Edit info privat tanpa mengubah hasil randomizer')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addStringOption(o=>o.setName('text').setDescription('Info tambahan (katalog) atau seluruh deskripsi (custom)').setRequired(true).setMaxLength(1000)))
    .addSubcommand(c=>c.setName('remove').setDescription('Hapus assignment sebelum pengiriman')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true)))
    .addSubcommand(c=>c.setName('configure').setDescription('Atur Evil Call otomatis dan bluff untuk Demon')
      .addBooleanOption(o=>o.setName('evil-call').setDescription('Bagikan identitas tim Evil otomatis?').setRequired(true))
      .addStringOption(o=>o.setName('bluffs').setDescription('Bluff yang boleh diketahui Demon').setMaxLength(200)))
    .addSubcommand(c=>c.setName('draw').setDescription('Randomize penanda rahasia dari kandidat yang eligible')
      .addBooleanOption(o=>o.setName('drunk').setDescription('Pilih Drunk?').setRequired(true))
      .addBooleanOption(o=>o.setName('red-herring').setDescription('Pilih Red Herring?').setRequired(true))
      .addBooleanOption(o=>o.setName('distinct').setDescription('Pastikan kedua penanda jatuh pada orang berbeda?'))
      .addStringOption(o=>o.setName('drunk-mode').setDescription('Default permanen Malvidra; Outsider untuk aturan standar').addChoices(
        {name:'Permanent condition (Malvidra)',value:'condition'},{name:'Actual Outsider (standard)',value:'outsider'})))
    .addSubcommand(c=>c.setName('inspect').setDescription('Lihat persis pesan cottage untuk satu pemain')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true)))
    .addSubcommand(c=>c.setName('preview').setDescription('Review roster dan konfirmasi pengiriman / retry'))
    .addSubcommand(c=>c.setName('reset').setDescription('Bersihkan data First Night untuk game baru')
      .addBooleanOption(o=>o.setName('confirm').setDescription('Hapus semua assignment dan status kirim?').setRequired(true))),
  command('roles','Referensi role dari script aktif')
    .addSubcommand(c=>c.setName('list').setDescription('Daftar role berdasarkan tipe'))
    .addSubcommand(c=>c.setName('show').setDescription('Baca ringkasan role dan referensi resmi')
      .addStringOption(o=>o.setName('role').setDescription('Role').setRequired(true).setAutocomplete(true))),
  command('notes','Catatan dan reminder privat Storyteller')
    .addSubcommand(c=>c.setName('overview').setDescription('Lihat status seluruh roster'))
    .addSubcommand(c=>c.setName('player').setDescription('Lihat role aktual, marker, status dan catatan pemain')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true)))
    .addSubcommand(c=>c.setName('status').setDescription('Aktifkan atau hapus status pemain')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addStringOption(o=>o.setName('condition').setDescription('Status').setRequired(true).addChoices(...Object.entries(effects).filter(([id])=>id!=='red-herring').map(([value,e])=>({name:e.name,value}))))
      .addBooleanOption(o=>o.setName('active').setDescription('Status aktif?').setRequired(true))
      .addStringOption(o=>o.setName('source').setDescription('Sumber status').setMaxLength(100))
      .addStringOption(o=>o.setName('until').setDescription('Kapan berakhir (pengingat manual)').setMaxLength(100)))
    .addSubcommand(c=>c.setName('add').setDescription('Tambah catatan privat')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addStringOption(o=>o.setName('text').setDescription('Isi catatan').setRequired(true).setMaxLength(300)))
    .addSubcommand(c=>c.setName('remove').setDescription('Hapus catatan berdasarkan nomor')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addIntegerOption(o=>o.setName('number').setDescription('Nomor catatan').setRequired(true).setMinValue(1).setMaxValue(20)))
    .addSubcommand(c=>c.setName('effects').setDescription('Panduan ringkas efek dan cara mengelola marker')
      .addStringOption(o=>o.setName('condition').setDescription('Status (kosong untuk semua)').addChoices(...Object.entries(effects).map(([value,e])=>({name:e.name,value})))))
].map(x=>x.toJSON());

function permitted(i,cfg) {
  return i.memberPermissions?.has(P.ManageGuild) || (cfg?.storytellerRole && i.member?.roles?.cache?.has(cfg.storytellerRole));
}
function canReadRoles(i,cfg) {
  if(permitted(i,cfg)||!cfg?.playerRole)return true;
  const memberRoles=i.member?.roles;
  return Array.isArray(memberRoles)?memberRoles.includes(cfg.playerRole):memberRoles?.cache?.has(cfg.playerRole);
}
function isStoryteller(member,cfg) {
  return Boolean(cfg.storytellerRole && member.roles?.cache?.has(cfg.storytellerRole));
}
function cancelTimer(id) {
  const timer=timers.get(id); if(timer) clearTimeout(timer.handle); timers.delete(id);
}
function errorLabel(err) {
  if(err instanceof DiscordAPIError) {
    const details=err.rawError?.errors ? JSON.stringify(err.rawError.errors).slice(0,500) : '';
    return 'Discord '+err.status+' / '+err.code+': '+err.message.split('\n')[0]+' '+details;
  }
  return err.message || String(err);
}
function panel() {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('mk:night').setLabel('Night').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('mk:day').setLabel('Day').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('mk:vote').setLabel('Gather for Vote').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('mk:stoptimer').setLabel('Stop timer').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('mk:notes').setLabel('Notes').setStyle(ButtonStyle.Secondary)
  )];
}
function privateOverwrites(guild,cfg,userId,controllerId) {
  const allow=[P.ViewChannel,P.Connect,P.Speak,...cottageChatPermissions];
  const entries=new Map();
  entries.set(guild.id,{id:guild.id,type:OverwriteType.Role,deny:[P.ViewChannel,P.Connect]});
  if(cfg.storytellerRole) entries.set(cfg.storytellerRole,{id:cfg.storytellerRole,type:OverwriteType.Role,allow});
  for(const id of new Set([userId,controllerId])) entries.set(id,{id,type:OverwriteType.Member,allow});
  entries.set(client.user.id,{id:client.user.id,type:OverwriteType.Member,allow:[...allow,P.ManageChannels,P.MoveMembers,P.ManageRoles]});
  return [...entries.values()];
}
async function getTown(guild,cfg) {
  if(!cfg) throw new Error('Jalankan /setup dulu.');
  const [square,night]=await Promise.all([guild.channels.fetch(cfg.square),guild.channels.fetch(cfg.nightCategory)]);
  if(square?.type!==ChannelType.GuildVoice || square.parentId!==cfg.dayCategory || night?.type!==ChannelType.GuildCategory)
    throw new Error('Konfigurasi channel berubah atau channel hilang.');
  return {square,night};
}
async function setup(i) {
  const guild=i.guild;
  if(store.get(guild.id)) throw new Error('Town sudah terdaftar. Gunakan /status. Untuk mengganti town, hentikan bot dan edit file data sesuai README.');
  const square=await guild.channels.fetch(i.options.getChannel('town-square',true).id);
  if(!square.parentId) throw new Error('Town Square harus berada di kategori Daytime.');
  const role=i.options.getRole('storyteller');
  if(role?.id===guild.id) throw new Error('Role @everyone tidak boleh menjadi Storyteller.');
  const playerRole=i.options.getRole('player-role');
  if(playerRole)validatePlayerRole(playerRole.id,guild.id,role?.id);
  const existing=i.options.getChannel('night-category');
  if(existing?.id===square.parentId) throw new Error('Kategori Night dan Day harus berbeda.');
  const me=await guild.members.fetchMe();
  for(const permission of [P.ManageChannels,P.ManageRoles,P.MoveMembers,P.ViewChannel,P.Connect,...cottageChatPermissions]) {
    if(!me.permissions.has(permission)) throw new Error('Bot belum memiliki permission yang diperlukan: '+permission.toString());
  }
  const night=existing ? await guild.channels.fetch(existing.id) : await guild.channels.create({
    name:'Clocktower Observer — Night',type:ChannelType.GuildCategory,
    permissionOverwrites:[
      {id:guild.id,type:OverwriteType.Role,deny:[P.ViewChannel,P.Connect]},
      {id:client.user.id,type:OverwriteType.Member,allow:[P.ViewChannel,P.Connect,P.ManageChannels,P.ManageRoles,P.MoveMembers]},
      ...(role?[{id:role.id,type:OverwriteType.Role,allow:[P.ViewChannel,P.Connect,P.Speak]}]:[])
    ]
  });
  const cfg={square:square.id,dayCategory:square.parentId,nightCategory:night.id,storytellerRole:role?.id??null,playerRole:playerRole?.id??null,cottages:{},phase:'day'};
  store.set(guild.id,cfg);
  return 'Town siap. Town Square: <#'+square.id+'>. Cottage akan dibuat otomatis saat /night. Gunakan /panel. '+(playerRole?'Filter peserta: <@&'+playerRole.id+'>.':'Opsional: /playerrole untuk mengecualikan penonton.');
}
async function configurePlayerRole(i,cfg){
  if(!cfg)throw Error('Jalankan /setup dahulu.');
  if(cfg.phase!=='day'||cfg.voting?.active)throw Error('Atur role peserta saat fase Day dan tidak ada voting aktif.');
  const role=i.options.getRole('role',true);
  validatePlayerRole(role.id,i.guildId,cfg.storytellerRole);
  store.set(i.guildId,{...cfg,playerRole:role.id});
  return 'Filter peserta aktif: <@&'+role.id+'>. Bot, Storyteller, dan penonton tanpa role ini tidak dihitung atau dipindahkan. Tidak perlu setup ulang.';
}
async function cottageFor(guild,cfg,state,controller) {
  let c=null;
  if(cfg.cottages[state.id]) {
    c=await guild.channels.fetch(cfg.cottages[state.id]).catch(err=>{if(err.code===10003)return null;throw err;});
    if(c && (c.type!==ChannelType.GuildVoice || c.parentId!==cfg.nightCategory)) throw new Error('Cottage tersimpan bukan voice di kategori Night.');
  }
  const overwrites=privateOverwrites(guild,cfg,state.id,controller);
  if(!c) {
    c=await guild.channels.create({name:'Cottage '+String(Object.keys(cfg.cottages).length+1).padStart(2,'0'),type:ChannelType.GuildVoice,parent:cfg.nightCategory,permissionOverwrites:overwrites});
    cfg.cottages[state.id]=c.id;
    store.set(guild.id,cfg);
  } else {
    // Reject accidental occupancy by another player instead of exposing night info.
    if([...c.members.values()].some(m=>m.id!==state.id && m.id!==controller && !m.user.bot && !isStoryteller(m,cfg))) throw new Error('Cottage sedang ditempati pemain lain.');
    await c.permissionOverwrites.set(overwrites,'Clocktower Observer private cottage');
  }
  const bot=await guild.members.fetchMe();
  if(!c.permissionsFor(bot)?.has([P.ViewChannel,P.Connect,P.MoveMembers])) throw new Error('Bot tidak bisa mengakses cottage.');
  return c;
}
async function ensurePlayerRole(guild,cfg){
  if(cfg.playerRole && !await guild.roles.fetch(cfg.playerRole,{force:true}))throw Error('Role peserta sudah tidak tersedia. Atur ulang melalui /playerrole.');
}
async function transition(guild,cfg,controller,mode) {
  const {square}=await getTown(guild,cfg);
  if(mode==='night'||mode==='vote')await ensurePlayerRole(guild,cfg);
  if(mode!=='vote' && cfg.voting?.active)throw Error('Tutup atau batalkan voting aktif dahulu.');
  if(mode!=='vote') cancelTimer(guild.id);
  const states=await snapshotVoiceMembers([...guild.voiceStates.cache.values()],cfg,mode,id=>guild.members.fetch({user:id,force:true}));
  const targets=partitionMembers(states,cfg,controller,m=>isStoryteller(m,cfg),mode);
  if(mode==='night' && targets.length>30) throw new Error('Maksimal 30 pemain per transisi.');
  const bot=await guild.members.fetchMe();
  const result=await eachSafe(targets,async s=>{
    const latest=guild.voiceStates.cache.get(s.id);
    if(!latest?.channelId || latest.channelId!==s.channelId) throw new Error('Voice state berubah; coba ulang.');
    if(cfg.playerRole){
      const current=await guild.members.fetch({user:s.id,force:true});
      if(!isParticipant(current,s.id,cfg,controller,m=>isStoryteller(m,cfg)))throw Error('Role peserta berubah; tidak dipindahkan.');
    }
    if(!s.channel?.permissionsFor(bot)?.has(P.MoveMembers)) throw new Error('Bot tidak memiliki Move Members di channel asal.');
    const target=mode==='night'?await cottageFor(guild,cfg,s,controller):square;
    if(!target.permissionsFor(bot)?.has([P.ViewChannel,P.Connect,P.MoveMembers])) throw new Error('Permission bot tidak cukup di tujuan.');
    await latest.setChannel(target.id,'MALVIDRA Clocktower Observer '+mode);
  });
  if(mode==='night' || mode==='day') {if(mode==='day'&&!result.failed.length&&['night','partial-night','partial-day'].includes(cfg.phase))cfg.voting=newVotingDay();cfg.phase=result.failed.length?'partial-'+mode:mode;store.set(guild.id,cfg);}
  for(const f of result.failed) console.error('[move]',mode,f.item.id,errorLabel(f.error));
  return {summary:mode.toUpperCase()+': '+result.ok.length+' berhasil, '+result.failed.length+' gagal. (Pemain target '+targets.length+')',
    details:result.failed.map(f=>f.item.member.displayName+': '+errorLabel(f.error)).join('\n').slice(0,1400)};
}
function roleReference(i,cfg) {
  const script=cfg?.script ?? defaultScript;
  if(i.options.getSubcommand()==='show'){
    const r=findRole(i.options.getString('role',true),script.roles);
    return ['**'+r.name+' · '+r.type+'**',r.summary,
      ...(r.url?['Referensi resmi: <'+r.url+'>']:[]),
      ...(permitted(i,cfg)&&r.setup?['Periksa aturan setup karakter ini sebelum membagi role.']:[]),
      ...(permitted(i,cfg)&&r.id==='drunk'&&!r.selectable?['Gunakan /firstnight draw dengan perceived Townsfolk.']:[])].join('\n');
  }
  return privateChunks(i,[...roleReferenceLines(script),roleLookup]);
}
async function manageScript(i,cfg){
  const sub=i.options.getSubcommand();
  const current=cfg.script ?? defaultScript;
  if(sub==='show')return '**'+current.name+'**'+(current.author?' · '+current.author:'')+' · '+current.roles.length+' karakter. Gunakan /roles list untuk melihat daftar.';
  if(sub==='night'){
    if(!cfg.script)return 'Panduan malam tersedia untuk script yang diimpor. Untuk Trouble Brewing, lihat <https://wiki.bloodontheclocktower.com/Trouble_Brewing>.';
    return privateChunks(i,nightGuide(current,i.options.getString('phase',true),cfg.firstNight?.entries));
  }
  if(cfg.phase!=='day'||cfg.voting?.active||Object.keys(cfg.firstNight?.entries ?? {}).length)
    throw Error('Ganti script saat Day sebelum membagi role untuk game baru. Selesaikan game aktif dan gunakan /firstnight reset untuk memulai game baru.');
  if(sub==='trouble-brewing'){
    const next={...cfg};
    delete next.script;
    store.set(i.guildId,next);
    return 'Trouble Brewing aktif.';
  }
  const entries=decodeScriptLink(i.options.getString('link',true));
  const script=buildScript(entries,await fetchScriptResources());
  store.set(i.guildId,{...cfg,script});
  return '**'+script.name+'** aktif · '+script.roles.length+' karakter. Gunakan /suggest untuk lineup, /firstnight pick untuk membagi role, dan /script night untuk panduan malam.';
}
async function privateChunks(i,lines){
  const opts={allowedMentions:{parse:[]}};
  const chunks=messageChunks(lines);
  await i.editReply({content:chunks.shift()||'Tidak ada catatan.',...opts});
  for(const content of chunks)await i.followUp({content,flags:MessageFlags.Ephemeral,...opts});
  return null;
}
async function storyNotes(i,cfg){
  const sub=i.isButton()?'overview':i.options.getSubcommand();
  if(sub==='effects'){
    const selected=i.options.getString('condition');
    return privateChunks(i,['**Pengingat efek — Storyteller**',...Object.entries(effects).filter(([id])=>!selected||id===selected).map(([,e])=>'**'+e.name+'**: '+e.text),'Drunk (karakter Outsider) berbeda dengan kondisi drunk. Status tidak mengubah role atau dikirim ke pemain.','Referensi: <https://wiki.bloodontheclocktower.com/States>']);
  }
  const night=structuredClone(cfg.firstNight??freshNight());
  if(sub==='overview'){
    return privateChunks(i,['**Storyteller — private roster**',...Object.entries(night.entries).map(([id,e])=>{
      const n=noteRecord(night,id);
      const markers=[...playerMarkers(night,id),...Object.keys(n.conditions).map(k=>effects[k]?.name??k)];
      return '<@'+id+'> — '+e.role+(markers.length?' | '+markers.join(', '):'')+' | '+n.notes.length+' catatan';
    }),...(Object.keys(night.entries).length?[]:['Roster kosong. Gunakan /firstnight pick.'])]);
  }
  const id=i.options.getUser('player',true).id;
  const record=noteRecord(night,id);
  if(sub==='player'){
    const e=night.entries[id];const markers=playerMarkers(night,id);
    return privateChunks(i,['**Catatan privat <@'+id+'>**','Role terlihat: '+e.role,'Role aktual awal: '+(night.hidden?.drunk===id&&night.drunkMode!=='condition'?'Drunk':e.role),
      ...(e.roleText?[e.roleText]:[]),...(markers.length?['Marker: '+markers.join(', ')]:[]),
      ...(night.hidden?.drunk===id?[night.drunkMode==='condition'?'Drunk permanen: role asli tetap sama, kemampuan tidak aktif.':'Drunk karakter: perceived Townsfolk tidak memiliki kemampuan tersebut.']:[]),
      ...(night.hidden?.redHerring===id?[effects['red-herring'].text]:[]),
      '**Status**',...Object.entries(record.conditions).map(([k,v])=>'• '+(effects[k]?.name??k)+(v.source?' | sumber: '+v.source:'')+(v.until?' | sampai: '+v.until:'')+' — '+(effects[k]?.text??'')),
      '**Catatan**',...record.notes.map((n,k)=>(k+1)+'. '+n)]);
  }
  if(sub==='status'){
    const key=i.options.getString('condition',true);const active=i.options.getBoolean('active',true);
    if(cfg.voting?.active&&['dead','ghost-vote-used'].includes(key))throw Error('Tutup atau batalkan voting aktif sebelum mengubah status hidup/ghost vote.');
    setCondition(night,id,key,active,i.options.getString('source')??'',i.options.getString('until')??'');
    store.set(i.guildId,{...cfg,firstNight:night});
    return effects[key].name+': '+(active?'aktif':'dihapus')+' untuk <@'+id+'>. '+effects[key].text;
  }
  if(sub==='add'){
    const number=addNote(night,id,i.options.getString('text',true));
    store.set(i.guildId,{...cfg,firstNight:night});
    return 'Catatan #'+number+' tersimpan secara privat.';
  }
  if(sub==='remove'){
    removeNote(night,id,i.options.getInteger('number',true));
    store.set(i.guildId,{...cfg,firstNight:night});return 'Catatan dihapus.';
  }
  throw Error('Subcommand tidak dikenal.');
}
async function firstNight(i,cfg,name) {
  const guild=i.guild;
  // Clone before editing so failed validation does not mutate the stored state.
  const night=structuredClone(cfg.firstNight ?? freshNight());
  const persist=()=>store.set(guild.id,{...cfg,firstNight:night});
  const mentions={parse:[]};
  const sub=name==='firstnight'?i.options.getSubcommand():'send';
  const playerReference=()=>firstNightReference(cfg.script ?? defaultScript);
  const planForGame=()=>buildPlan(night,playerReference());
  if(cfg.voting?.active&&['assign','pick','remove','reset'].includes(sub))throw Error('Tutup atau batalkan voting aktif dahulu.');
  if(sub==='assign'||sub==='pick'){
    editable(night);
    const user=i.options.getUser('player',true);
    const member=await guild.members.fetch({user:user.id,force:!!cfg.playerRole});
    if(!isParticipant(member,user.id,cfg,i.user.id,m=>isStoryteller(m,cfg))) throw new Error('Pilih pemain yang memenuhi filter role peserta, bukan bot atau Storyteller.');
    if(sub==='pick')assign(night,user.id,catalogEntry(i.options.getString('role',true),i.options.getString('info')??'',i.options.getString('eligible'),(cfg.script ?? defaultScript).roles));
    else assign(night,user.id,{role:i.options.getString('role',true),team:i.options.getString('team',true),
      info:i.options.getString('info',true),eligible:i.options.getString('eligible')??'neither'});
    persist();nightPreviews.delete(guild.id);
    const e=night.entries[user.id];return 'Assignment tersimpan untuk <@'+user.id+'> — '+e.role+' ('+e.team+'). Eligibility: '+e.eligible+'. Draw sebelumnya direset; jalankan draw setelah roster final.';
  }
  if(sub==='info'){
    editable(night);
    const id=i.options.getUser('player',true).id;
    const info=i.options.getString('text',true);
    if(!night.entries[id])throw new Error('Pemain belum di-assign.');
    if(!info.trim())throw new Error('Info tidak boleh kosong.');
    night.entries[id].info=night.entries[id].roleText && info==='-'?'':info;
    persist();nightPreviews.delete(guild.id);return 'Info privat diperbarui; hasil randomizer tidak berubah.';
  }
  if(sub==='remove'){
    editable(night);const id=i.options.getUser('player',true).id;delete night.entries[id];if(night.notes)delete night.notes[id];night.hidden={};
    persist();nightPreviews.delete(guild.id);return 'Assignment dihapus. Draw sebelumnya direset.';
  }
  if(sub==='configure'){
    editable(night);night.evilCall=i.options.getBoolean('evil-call',true);night.bluffs=i.options.getString('bluffs')??'';
    if(!night.evilCall && night.bluffs)throw new Error('Bluffs otomatis membutuhkan Evil Call aktif. Gunakan info individual untuk pengecualian.');
    persist();nightPreviews.delete(guild.id);return 'Evil Call '+(night.evilCall?'aktif':'nonaktif')+'.';
  }
  if(sub==='draw'){
    const h=drawHidden(night,{drunk:i.options.getBoolean('drunk',true),redHerring:i.options.getBoolean('red-herring',true),distinct:i.options.getBoolean('distinct')??false,drunkMode:i.options.getString('drunk-mode')??'condition'});
    persist();nightPreviews.delete(guild.id);
    return 'Hasil rahasia Storyteller:\nDrunk ('+(night.drunkMode==='condition'?'permanen':'Outsider')+'): '+(h.drunk?'<@'+h.drunk+'>':'—')+'\nRed Herring: '+(h.redHerring?'<@'+h.redHerring+'>':'—')+'\nTidak dimasukkan ke pesan pemain.';
  }
  if(sub==='reset'){
    if(!i.options.getBoolean('confirm',true))return 'Reset dibatalkan.';
    delete cfg.firstNight;delete cfg.voting;store.set(guild.id,cfg);nightPreviews.delete(guild.id);return 'Data First Night direset. Pesan yang sudah dikirim tetap ada di chat tujuan.';
  }
  if(sub==='inspect'){
    const id=i.options.getUser('player',true).id;
    const message=planForGame().find(p=>p.id===id);
    if(!message)throw new Error('Pemain belum di-assign.');
    return privateChunks(i,[message.content,...(message.followUps ?? [])]);
  }
  if(sub==='preview'){
    const plan=planForGame();
    const nonce=randomUUID();
    nightPreviews.set(guild.id,{nonce,owner:i.user.id,session:night.id,expires:Date.now()+300_000});
    const h=night.hidden;
    const pending=plan.filter(p=>!night.sent[p.id]).length;
    const rows=Object.entries(night.entries).map(([id,e])=>'<@'+id+'> — '+e.role+' ('+e.team+', '+e.eligible+') '+(night.sent[id]?'✅':'⏳'));
    const heading='**First Night — Storyteller Only**\nPending: '+pending+' / '+plan.length+' | Evil Call: '+(night.evilCall?'ON':'OFF')+
      '\nDrunk ('+(night.drunkMode==='condition'?'permanen':'Outsider')+'): '+(h.drunk?'<@'+h.drunk+'>':'—')+' | Red Herring: '+(h.redHerring?'<@'+h.redHerring+'>':'—')+
      '\nGunakan /firstnight inspect untuk melihat pesan persis. Konfirmasi hanya saat fase Night; berlaku 5 menit.';
    const components=pending?[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('mk:fn-send:'+nonce).setLabel(night.plan?'Retry pesan cottage':'Kirim ke chat cottage').setStyle(ButtonStyle.Danger))]:[];
    await i.editReply({content:heading,components,allowedMentions:mentions});
    for(const content of messageChunks([...rows,'',...playerReference()]))
      await i.followUp({content,flags:MessageFlags.Ephemeral,allowedMentions:mentions});
    return null;
  }
  if(sub==='send'){
    const preview=nightPreviews.get(guild.id);
    if(!preview || preview.nonce!==name.slice('fn-send:'.length) || preview.owner!==i.user.id || preview.session!==night.id || Date.now()>preview.expires)
      throw new Error('Konfirmasi sudah kedaluwarsa atau bukan milikmu. Jalankan /firstnight preview lagi.');
    if(cfg.phase!=='night')throw new Error('Jalankan /night dan pastikan perpindahan sukses sebelum mengirim pesan cottage.');
    if(cfg.playerRole){
      for(const id of Object.keys(night.entries)){
        const member=await guild.members.fetch({user:id,force:true});
        if(!isParticipant(member,id,cfg,i.user.id,m=>isStoryteller(m,cfg)))throw Error('Roster First Night memuat non-peserta; periksa roster sebelum mengirim pesan cottage.');
      }
    }
    nightPreviews.delete(guild.id);
    night.plan=planForGame();persist();
    const bot=await guild.members.fetchMe();
    const failures=new Map();
    const result=await deliver(night,async(id,content)=>{
      try {
        const member=await guild.members.fetch({user:id,force:!!cfg.playerRole});
        if(!isParticipant(member,id,cfg,i.user.id,m=>isStoryteller(m,cfg))) throw Error('Bukan pemain.');
        await sendToCottage(guild,cfg,member,bot,i.user.id,content);
      } catch (err) {
        failures.set(id,err instanceof DiscordAPIError?'Discord '+err.status+' / '+err.code:errorLabel(err));
        throw err;
      }
    },persist);
    const heading='Terkirim ke chat cottage: '+result.ok.length+' | Sudah terkirim sebelumnya: '+result.skipped.length+' | Gagal: '+result.failed.length;
    if (!result.failed.length) return heading;
    return privateChunks(i,[heading,...result.failed.map(id=>'<@'+id+'> — '+failures.get(id)),
      'Setelah cottage dan posisi pemain siap, jalankan /firstnight preview untuk retry.']);
  }
  throw new Error('Subcommand First Night tidak dikenal.');
}
// Queue voting interactions so rapid simultaneous clicks are processed in order.
const ballotQueues=new Map();
function queueBallot(id,task){
  const prev=ballotQueues.get(id)??Promise.resolve();
  const next=prev.catch(()=>{}).then(task);
  ballotQueues.set(id,next);
  return next.finally(()=>{if(ballotQueues.get(id)===next)ballotQueues.delete(id);});
}
function ballotComponents(b){
  const btn=(action,label,style)=>new ButtonBuilder().setCustomId('mk:ballot:'+b.id+':'+action).setLabel(label).setStyle(style);
  return [new ActionRowBuilder().addComponents(
    btn('yes','Yes / Execute',ButtonStyle.Danger),btn('pass','Pass',ButtonStyle.Secondary),
    btn('close','Close · ST',ButtonStyle.Primary),btn('cancel','Cancel · ST',ButtonStyle.Secondary))];
}
async function updateBallotMessage(i,b,day,status='active'){
  const channel=await i.guild.channels.fetch(b.channelId);
  const message=await channel.messages.fetch(b.messageId);
  await message.edit({content:ballotText(b,day,status),components:status==='active'?ballotComponents(b):[],allowedMentions:{parse:[]}});
}
async function handleBallot(i){
  const button=i.isButton(), parts=button?i.customId.split(':'):[];
  await i.deferReply({flags:MessageFlags.Ephemeral});
  try {
    const response=await queueBallot(i.guildId,()=>lock(i.guildId,async()=>{
      const cfg=store.get(i.guildId);
      if(!cfg)throw Error('Town belum dikonfigurasi.');
      const sub=button?parts[3]:i.options.getSubcommand();
      const playerAction=button&&['yes','pass'].includes(sub);
      if(!playerAction&&!permitted(i,cfg))throw Error('Hanya Storyteller yang boleh melakukan ini.');
      if(playerAction){
        const member=cfg.playerRole?await i.guild.members.fetch({user:i.user.id,force:true}):i.member;
        if(!isParticipant(member,i.user.id,cfg,null,m=>isStoryteller(m,cfg)))throw Error('Hanya pemain yang memiliki hak suara.');
      }
      if(cfg.phase!=='day')throw Error('Voting hanya tersedia pada fase Day.');
      const day=structuredClone(cfg.voting??newVotingDay());
      const night=structuredClone(cfg.firstNight??freshNight());
      const persist=()=>store.set(i.guildId,{...cfg,voting:day,firstNight:night});
      if(button&&(!day.active||parts[2]!==day.active.id||i.message.id!==day.active.messageId))throw Error('Voting ini sudah tidak aktif.');
      if(sub==='nominate'){
        if(cfg.playerRole){
          const invalid=[];
          for(const id of Object.keys(night.entries)){
            const m=await i.guild.members.fetch({user:id,force:true});
            if(!isParticipant(m,id,cfg,i.user.id,x=>isStoryteller(x,cfg)))invalid.push(id);
          }
          if(invalid.length)throw Error('Roster First Night memuat non-peserta. Periksa roster sebelum voting: '+invalid.map(id=>'<@'+id+'>').join(', '));
        }
        const b=openBallot(day,night,i.options.getUser('nominator',true).id,i.options.getUser('nominee',true).id);
        if(b.eligible.includes(i.user.id)||b.nominator===i.user.id||b.nominee===i.user.id)throw Error('Storyteller tidak boleh ikut roster pemain.');
        const channel=i.channel;
        if(!channel?.isTextBased()||!channel.send)throw Error('Gunakan command di channel teks yang dapat dilihat semua pemain.');
        const message=await channel.send({content:ballotText(b,day),components:ballotComponents(b),allowedMentions:{parse:[]}});
        b.channelId=channel.id;b.messageId=message.id;day.active=b;
        try{persist();}catch(err){await message.edit({content:'Voting gagal dibuat.',components:[]}).catch(()=>{});throw err;}
        return 'Voting dibuka. Pemain dapat memilih pada pesan publik.';
      }
      if(sub==='result')return '**Hasil nominasi hari ini**\n'+(day.history.map(b=>'<@'+b.nominee+'>: '+b.total+' / '+b.threshold+' suara').join('\n')||'Belum ada voting selesai.')+'\n'+resultText(day)+(day.active?'\nMasih ada voting aktif.':'');
      if(sub==='end'){
        if(day.active)throw Error('Tutup voting aktif dahulu.');
        if(day.ended)throw Error('Nominasi hari ini sudah ditutup.');
        day.ended=true;persist();
        await i.channel.send({content:'**Nominasi hari ini ditutup.**\n'+resultText(day)+'\nStoryteller akan mengonfirmasi eksekusi; tidak ada perubahan status mati otomatis.',allowedMentions:{parse:[]}});
        return 'Nominasi ditutup. Konfirmasi hasil eksekusi secara manual.';
      }
      const b=day.active;if(!b)throw Error('Tidak ada voting aktif.');
      let status='active', reply='Tampilan diperbarui.';
      if(sub==='yes'||sub==='pass'){
        castVote(b,i.user.id,sub);persist();reply='Suara kamu: '+sub.toUpperCase()+'.';
      }else if(sub==='adjust'){
        castVote(b,i.options.getUser('player',true).id,i.options.getString('choice',true));persist();reply='Suara dikoreksi.';
      }else if(sub==='close'){
        closeBallot(day,night);persist();status='closed';reply='Voting dikunci. '+resultText(day);
      }else if(sub==='cancel'){
        day.active=null;persist();status='cancelled';reply='Voting dibatalkan.';
      }else if(sub!=='refresh')throw Error('Aksi voting tidak dikenal.');
      try{await updateBallotMessage(i,b,day,status);}catch(err){
        console.error('[ballot display]',errorLabel(err));
        reply+=' Pesan publik gagal diperbarui. '+(status==='active'?'Gunakan /ballot refresh.':'Voting tetap sudah ditutup; cek /ballot result.');
      }
      return reply;
    }));
    await i.editReply({content:response,allowedMentions:{parse:[]}});
  }catch(err){await i.editReply({content:'Gagal: '+errorLabel(err).slice(0,1200),allowedMentions:{parse:[]}});}
}
client.once(Events.ClientReady,async c=>{
  try {
    const guild=await c.guilds.fetch(guildId);
    // Dedicated bot: replace only this application's commands in the configured guild.
    await guild.commands.set(commands);
    console.log('Clocktower Observer online as '+c.user.tag+' in '+guild.name);
  } catch(err){console.error('Registration failed:',errorLabel(err));client.destroy();process.exitCode=1;}
});
client.on(Events.InteractionCreate,async i=>{
  if(!i.inGuild() || i.guildId!==guildId)return;
  if(i.isAutocomplete()){
    const cfg=store.get(i.guildId);
    const allowed=i.commandName==='roles'?canReadRoles(i,cfg):i.commandName==='firstnight'&&permitted(i,cfg);
    await i.respond(allowed?roleOptions(cfg?.script ?? defaultScript,i.options.getFocused(),i.commandName==='firstnight'):[])
      .catch(err=>console.error('[autocomplete]',errorLabel(err)));
    return;
  }
  if(!i.isChatInputCommand() && !(i.isButton()&&i.customId.startsWith('mk:')))return;
  if((i.isButton()&&i.customId.startsWith('mk:ballot:'))||(i.isChatInputCommand()&&i.commandName==='ballot'))return handleBallot(i);
  const name=i.isButton()?i.customId.slice(3):i.commandName;
  const cfg=store.get(i.guildId);
  const allowed=name==='setup'?i.memberPermissions?.has(P.ManageGuild):name==='roles'?canReadRoles(i,cfg):permitted(i,cfg);
  if(!allowed){
    const content=name==='roles'?'Referensi role tersedia untuk pemain dan Storyteller.':'Hanya Storyteller atau pengelola server yang dapat menjalankan ini.';
    await i.reply({content,flags:MessageFlags.Ephemeral});return;
  }
  await i.deferReply({flags:MessageFlags.Ephemeral});
  try {
    if(name==='roles'){
      const result=await roleReference(i,cfg);
      if(result!==null)await i.editReply({content:result,allowedMentions:{parse:[]}});
      return;
    }
    if(name==='panel') {if(!cfg)throw new Error('Jalankan /setup dahulu.');await i.editReply({content:'Clocktower Observer — Storyteller controls',components:panel()});return;}
    const result=await lock(i.guildId,async()=>{
      const cfg=store.get(i.guildId);
      if(name==='setup')return setup(i);
      if(name==='playerrole')return configurePlayerRole(i,cfg);
      await getTown(i.guild,cfg);
      if(name==='script')return manageScript(i,cfg);
      if(name==='suggest'){
        await ensurePlayerRole(i.guild,cfg);
        const players=await detectPlayers([...i.guild.voiceStates.cache.values()],cfg,i.user.id,m=>isStoryteller(m,cfg),id=>i.guild.members.fetch({user:id,force:true}));
        if(players.length<5||players.length>15)return 'Pemain Daytime terdeteksi: '+players.length+' (sesuai filter peserta). Advisor mendukung 5–15 pemain. '+players.slice(0,20).map(id=>'<@'+id+'>').join(', ')+(players.length>20?' …':'');
        const options={difficulty:i.options.getString('difficulty')??'balanced',baron:i.options.getBoolean('baron')??false};
        if(cfg.script){
          const {lineup,bluffs}=suggestScript(cfg.script,players.length,options.baron);
          return privateChunks(i,[
            '**'+cfg.script.name+' · Lineup awal untuk '+players.length+' pemain**',
            ...['Townsfolk','Outsider','Minion','Demon'].map(type=>'**'+type+'**: '+(lineup.filter(role=>role.type===type).map(role=>role.name).join(', ')||'—')),
            '**Bluffs**: '+(bluffs.map(role=>role.name).join(', ')||'—'),
            'Lineup menggunakan komposisi dasar. Cek jinx, pengubah setup, dan Evil Call sesuai script sebelum membagi role. Opsi difficulty berlaku untuk Trouble Brewing.',
            'Gunakan /firstnight pick untuk membagi role secara privat.',
          ]);
        }
        return formatSuggestion(players,options,recommend(players.length,options));
      }
      if(name==='notes')return storyNotes(i,cfg);
      if(name==='firstnight' || name.startsWith('fn-send:')) return firstNight(i,cfg,name);
      if(name==='status') return 'Town Square: <#'+cfg.square+'>\nNight: <#'+cfg.nightCategory+'>\nPhase: '+cfg.phase+'\nRole peserta: '+(cfg.playerRole?'<@&'+cfg.playerRole+'>':'belum diatur (mode lama)')+'\nCottage tercatat: '+Object.keys(cfg.cottages).length+'\nTimer: '+(timers.has(i.guildId)?'aktif':'tidak aktif');
      if(name==='stoptimer'){cancelTimer(i.guildId);return 'Timer dihentikan.';}
      if(name==='timer'){
        if(cfg.phase!=='day') throw new Error('Timer diskusi hanya tersedia pada fase Day; jalankan /day dulu.');
        cancelTimer(i.guildId);
        const minutes=i.options.getInteger('minutes',true);
        const handle=setTimeout(async()=>{
          timers.delete(i.guildId);
          try {
            const res=await lock(i.guildId,()=>transition(i.guild,store.get(i.guildId),i.user.id,'vote'));
            await i.channel?.send({content:'Diskusi selesai. '+res.summary,allowedMentions:{parse:[]}});
          }catch(err){console.error('Timer failed:',errorLabel(err));await i.channel?.send('Timer selesai tetapi perpindahan gagal. Storyteller dapat mencoba /vote.').catch(()=>{});}
        },minutes*60_000);
        timers.set(i.guildId,{handle});
        return 'Timer diskusi '+minutes+' menit aktif.';
      }
      if(['night','day','vote'].includes(name)){
        if(name==='vote')cancelTimer(i.guildId);
        const r=await transition(i.guild,cfg,i.user.id,name);
        return r.summary+(r.details?'\n'+r.details:'');
      }
      throw new Error('Command tidak dikenal.');
    });
    if(result!==null)await i.editReply({content:result,allowedMentions:{parse:[]}});
  }catch(err){const secret=name==='suggest'||name==='firstnight'||name==='notes'||name.startsWith('fn-send:');const details=secret && err instanceof DiscordAPIError?'Discord API operation failed.':errorLabel(err);console.error('[command]',secret?'firstnight':name,secret?'Failed':details);await i.editReply({content:'Gagal: '+details.slice(0,1600),allowedMentions:{parse:[]}});}
});
client.on(Events.Error,e=>console.error('Gateway:',errorLabel(e)));
client.login(token).catch(e=>{console.error('Login gagal:',errorLabel(e));process.exitCode=1;});
