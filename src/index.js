import {customReminderLabels,expireCustomReminders,reminderExpiry,setCustomReminder} from './tracked-reminders.js';
import {activeEntry,activeEntries,changeActiveCharacter,setActiveAlignment} from './active-characters.js';
import {activeTableRules,playerRoleGuide,roleGuideLines,recordAbilityUse} from './role-guide.js';
import {createLogger} from './logger.js';
import {reminderChoices,setReminder,expireReminders} from './reminders.js';
import {reminderMenus,reminderForm} from './reminder-ui.js';
import {demoChoices,startDemo,handleDemo} from './test-dm.js';
import {cottageChatPermissions,sendToCottage} from './cottage-chat.js';
import {defaultScript,decodeScriptLink,fetchScriptResources,buildScript,nightGuide,suggestScript} from './custom-script.js';
import {clearCottages} from './cottages.js';
import {card,identity,replyCard,noticeCard,timerCard,deathCard} from './messages.js';
import {authorizePlayerRole,signupWithRole,clearGrantedRoles} from './player-role.js';
import {scheduleTimer,reminderSeconds,timeLabel} from './timer.js';
import {currentStep,makeRequest,playerAnswer,playerForm,promptMessage,responseText,storytellerForm,validateRequest} from './night-actions.js';
import {assistantVersion,nightSteps,roleNightTiming,announcements,remainingPlayers,distribute,markDeath,visit} from './assistant.js';
import {panel,assistantPanel,panelModal} from './panel.js';
import { openLobby, closeLobby, replayGame, resetGame } from './lobby.js';
import { Client, GatewayIntentBits, Events, SlashCommandBuilder, ChannelType,
  PermissionFlagsBits as P, OverwriteType, MessageFlags, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, DiscordAPIError } from 'discord.js';
import { randomUUID } from 'node:crypto';
import { freshNight, editable, assign, drawHidden, buildPlan, messageChunks, deliver } from './first-night.js';
import { detectPlayers, recommend, formatSuggestion, editionSuggestion } from './setup-advisor.js';
import {scripts} from './editions.js';
import { catalogue, scriptChoices, findRole, catalogEntry, autocomplete, travellersFor, choices, travellerEntry, lunaticEntry, byScript, scriptKey, scriptName, scriptPanelKey, roleReferenceLines, roleLookup, firstNightReference } from './catalog.js';
import { effects, noteRecord, setCondition, setTrackedCondition, expireTrackedConditions, conditionLines, addNote, removeNote, playerMarkers } from './story-notes.js';
import { newVotingDay, openBallot, castVote, closeBallot, tally, resultText, ballotText } from './ballot.js';
import { openStore, partitionMembers, isParticipant, validatePlayerRole, snapshotVoiceMembers, eachSafe, serialByGuild } from './core.js';
import {startDashboard} from './web-dashboard.js';

// File ini menghubungkan interaksi Discord dengan modul game dan penyimpanan data tiap server.
const {DISCORD_TOKEN:token, DISCORD_GUILD_ID:guildId}=process.env;
const dataFile=process.env.DATA_FILE||'./data/towns.json';
const log=createLogger();
if(!token||!guildId){
  log.error('BOT','Isi DISCORD_TOKEN dan DISCORD_GUILD_ID di .env');
  process.exit(1);
}
let store;
try{store=openStore(dataFile);}
catch(err){
  log.error('DATA','Data kota gagal dibaca. Periksa DATA_FILE',err);
  process.exit(1);
}
const lock=serialByGuild();
const timers=new Map();
const nightPreviews=new Map();
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildVoiceStates]});
let dashboard;
// Daftar ini mendefinisikan perintah dan opsi yang Discord tampilkan ke pengguna.
const command=(name,description)=>new SlashCommandBuilder().setName(name).setDescription(description);
const commands=[
  command('testdm','Coba DM karakter sendiri tanpa memulai game')
    .addStringOption(o=>o.setName('role').setDescription('Default Fortune Teller').addChoices(...demoChoices)),
  command('setup','Hubungkan Town Square dan buat area cottage privat.')
    .setDefaultMemberPermissions(P.ManageGuild)
    .addChannelOption(o=>o.setName('town-square').setDescription('Voice channel utama dalam kategori Daytime').addChannelTypes(ChannelType.GuildVoice).setRequired(true))
    .addRoleOption(o=>o.setName('storyteller').setDescription('Role Storyteller yang boleh mengontrol bot'))
    .addChannelOption(o=>o.setName('night-category').setDescription('Kategori Night yang sudah ada (opsional)').addChannelTypes(ChannelType.GuildCategory))
    .addRoleOption(o=>o.setName('player-role').setDescription('Role Discord peserta; penonton tanpa role ini diabaikan')),
  command('publicchannel','Pilih channel untuk semua pesan publik game')
    .addChannelOption(o=>o.setName('channel').setDescription('Channel teks yang terlihat oleh semua pemain').addChannelTypes(ChannelType.GuildText).setRequired(true)),
  command('playerrole','Atur role Discord khusus peserta tanpa setup ulang')
    .addRoleOption(o=>o.setName('role').setDescription('Role peserta, bukan Storyteller atau @everyone').setRequired(true)),
  command('lobby','Pendaftaran pemain untuk satu game')
    .addSubcommand(c=>c.setName('open').setDescription('Kirim tombol Join atau kirim ulang lobi aktif'))
    .addSubcommand(c=>c.setName('status').setDescription('Lihat daftar peserta'))
    .addSubcommand(c=>c.setName('close').setDescription('Kunci daftar peserta sampai reset')),
  command('script','Pilih script sebelum membagikan karakter')
    .addSubcommand(c=>c.setName('select').setDescription('Pilih script bawaan')
      .addStringOption(o=>o.setName('name').setDescription('Script').setRequired(true).addChoices(...scriptChoices)))
    .addSubcommand(c=>c.setName('import').setDescription('Impor link dari Script Tool resmi')
      .addStringOption(o=>o.setName('link').setDescription('Link Script Tool').setRequired(true).setMaxLength(6000)))
    .addSubcommand(c=>c.setName('show').setDescription('Lihat script aktif'))
    .addSubcommand(c=>c.setName('trouble-brewing').setDescription('Gunakan kembali Trouble Brewing'))
    .addSubcommand(c=>c.setName('night').setDescription('Lihat urutan malam untuk script yang diimpor')
      .addStringOption(o=>o.setName('phase').setDescription('Pilih malam').setRequired(true)
        .addChoices({name:'First Night',value:'firstNight'},{name:'Other Nights',value:'otherNight'}))),
  command('panel','Buka panel kontrol Storyteller'),
  command('web','Buka dashboard web lokal Storyteller'),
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
  command('firstnight','Persiapkan dan kirim informasi First Night privat')
    .addSubcommand(c=>c.setName('pick').setDescription('Pilih role dari script aktif')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addStringOption(o=>o.setName('role').setDescription('Role dari katalog').setRequired(true).setAutocomplete(true))
      .addStringOption(o=>o.setName('info').setDescription('Tambahan info privat untuk pemain').setMaxLength(1000))
      .addStringOption(o=>o.setName('eligible').setDescription('Override kandidat randomizer (opsional)').addChoices(
        {name:'Neither',value:'neither'},{name:'Drunk',value:'drunk'},{name:'Red Herring',value:'red-herring'},{name:'Both',value:'both'})))
    .addSubcommand(c=>c.setName('traveller').setDescription('Bagikan Traveller dengan tim rahasia')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true))
      .addStringOption(o=>o.setName('role').setDescription('Traveller').setRequired(true).setAutocomplete(true))
      .addStringOption(o=>o.setName('alignment').setDescription('Tim rahasia').setRequired(true)
        .addChoices({name:'Good',value:'good'},{name:'Evil',value:'evil'}))
      .addStringOption(o=>o.setName('info').setDescription('Informasi tambahan privat').setMaxLength(1000)))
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
      .addStringOption(o=>o.setName('drunk-mode').setDescription('Default Outsider. Kondisi permanen khusus house rule Malvidra').addChoices(
        {name:'House rule Malvidra (permanen)',value:'condition'},{name:'Actual Outsider (standard)',value:'outsider'})))
    .addSubcommand(c=>c.setName('inspect').setDescription('Lihat pesan privat untuk satu pemain')
      .addUserOption(o=>o.setName('player').setDescription('Pemain').setRequired(true)))
    .addSubcommand(c=>c.setName('preview').setDescription('Review roster dan konfirmasi pengiriman / retry'))
    .addSubcommand(c=>c.setName('replay').setDescription('Main lagi dengan peserta dan role Discord yang sama')
      .addBooleanOption(o=>o.setName('confirm').setDescription('Hapus karakter, catatan, timer dan voting, pertahankan lobi?').setRequired(true)))
    .addSubcommand(c=>c.setName('reset').setDescription('Akhiri game, hapus data ronde dan cottage buatan bot')
      .addBooleanOption(o=>o.setName('confirm').setDescription('Hapus data game, lobi dan cottage buatan bot?').setRequired(true))),
  command('roles','Referensi karakter, Traveller dan Fabled')
    .addSubcommand(c=>c.setName('list').setDescription('Daftar role berdasarkan tipe')
      .addStringOption(o=>o.setName('script').setDescription('Default script aktif').addChoices(...scriptChoices,{name:'Traveller',value:'traveller'},{name:'Fabled',value:'fabled'})))
    .addSubcommand(c=>c.setName('show').setDescription('Baca ringkasan role dan referensi resmi')
      .addStringOption(o=>o.setName('role').setDescription('Role').setRequired(true).setAutocomplete(true))),
  command('notes','Catatan dan reminder privat Storyteller')
    .addSubcommand(c=>c.setName('token').setDescription('Pasang atau lepas reminder karakter secara privat')
      .addUserOption(o=>o.setName('player').setDescription('Pemain yang ditandai').setRequired(true))
      .addStringOption(o=>o.setName('token').setDescription('Ketik nama karakter atau token').setRequired(true).setAutocomplete(true))
      .addBooleanOption(o=>o.setName('active').setDescription('True untuk pasang, False untuk lepas').setRequired(true)))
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
function isStoryteller(member,cfg) {
  return Boolean(cfg.storytellerRole && member.roles?.cache?.has(cfg.storytellerRole));
}
function cancelTimer(id) {
  if(!timers.has(id))return;
  timers.get(id).cancel();
  timers.delete(id);
  log.info('TIMER','Diskusi dihentikan');
}
function errorLabel(err) {
  if(err instanceof DiscordAPIError) {
    const details=err.rawError?.errors ? JSON.stringify(err.rawError.errors).slice(0,500) : '';
    return 'Discord '+err.status+' / '+err.code+': '+err.message.split('\n')[0]+' '+details;
  }
  return err.message || String(err);
}
// Tutup akses @everyone, lalu beri akses cottage ke pemilik, Storyteller, dan bot.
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
  const autoPlayerRole=authorizePlayerRole(i,playerRole);
  const night=existing ? await guild.channels.fetch(existing.id) : await guild.channels.create({
    name:'Clocktower Observer — Night',type:ChannelType.GuildCategory,
    permissionOverwrites:[
      {id:guild.id,type:OverwriteType.Role,deny:[P.ViewChannel,P.Connect]},
      {id:client.user.id,type:OverwriteType.Member,allow:[P.ViewChannel,P.Connect,P.ManageChannels,P.ManageRoles,P.MoveMembers]},
      ...(role?[{id:role.id,type:OverwriteType.Role,allow:[P.ViewChannel,P.Connect,P.Speak]}]:[])
    ]
  });
  const cfg={square:square.id,dayCategory:square.parentId,nightCategory:night.id,storytellerRole:role?.id??null,playerRole:playerRole?.id??null,autoPlayerRole,cottages:{},phase:'day'};
  store.set(guild.id,cfg);
  log.info('SETUP','Konfigurasi kota disimpan');
  return 'Town siap. Town Square: <#'+square.id+'>. Cottage akan dibuat otomatis saat /night. Gunakan /panel. '+(playerRole?'Filter peserta: <@&'+playerRole.id+'>.':'Opsional: /playerrole untuk mengecualikan penonton.');
}
function lobbySummary(lobby){
  if(!lobby)return 'Belum ada lobi. Gunakan /lobby open.';
  return 'Lobi '+(lobby.closed?'terkunci':'terbuka')+' · '+lobby.players.length+' pemain\n'+lobby.players.map(id=>'<@'+id+'>').join(', ');
}

async function publicDestination(i,cfg){
  if(!cfg.publicChannel){
    if(!i.channel?.isTextBased()||!i.channel.send)throw Error('Pilih channel teks melalui /publicchannel.');
    return i.channel;
  }
  const channel=await i.guild.channels.fetch(cfg.publicChannel).catch(()=>null);
  if(channel?.type!==ChannelType.GuildText||channel.guildId!==i.guildId)
    throw Error('Channel publik tidak tersedia. Pilih ulang lewat /publicchannel.');
  const bot=await i.guild.members.fetchMe();
  if(!channel.permissionsFor(bot)?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks,P.ReadMessageHistory]))
    throw Error('Bot perlu View Channel, Send Messages, Embed Links dan Read Message History di channel publik untuk mengirim dan memperbarui voting.');
  return channel;
}
async function configurePublic(i,cfg,id){
  if(!cfg)throw Error('Jalankan /setup dahulu.');
  if(cfg.voting?.active)throw Error('Selesaikan voting aktif sebelum pindah channel publik.');
  const next={...cfg,publicChannel:id};
  const channel=await publicDestination(i,next);
  if(!channel.permissionsFor(i.member)?.has(P.ViewChannel))throw Error('Pilih channel yang bisa kamu lihat.');
  store.set(i.guildId,next);
  log.info('SETUP','Channel publik diperbarui');
  return 'Pesan publik berikutnya dikirim ke <#'+channel.id+'>. Pastikan semua pemain dapat melihatnya.';
}
async function manageLobby(i,cfg,sub=i.options.getSubcommand()){
  if(sub==='status')return lobbySummary(cfg.lobby);
  if(sub==='close'){
    if(!cfg.lobby)throw Error('Belum ada lobi.');
    const next=closeLobby(cfg);
    store.set(i.guildId,next);
    log.info('LOBI','Pendaftaran dikunci',{peserta:next.lobby.players.length});
    return lobbySummary(next.lobby);
  }
  const next=openLobby(cfg,i.user.id);
  if(next.lobby.closed)throw Error('Lobi terkunci sampai /firstnight reset.');
  const button=(action,label,style)=>new ButtonBuilder().setCustomId('mk:signup:'+next.lobby.id+':'+action).setLabel(label).setStyle(style);
  const channel=await publicDestination(i,cfg);
  await channel.send({
    ...card('🗝️  Gerbang Malvidra terbuka','*Penjaga gerbang membuka buku besar. Satu baris kosong menunggu namamu.*\n\nKlik **Join** untuk bermain, lalu masuk ke Town Square. Pilih **Keluar** sebelum daftar dikunci jika kamu berubah pikiran.'+(cfg.autoPlayerRole?'\nRole <@&'+cfg.playerRole+'> diberikan saat Join.':''),'day','Pendaftaran','Penonton boleh menyaksikan tanpa mendaftar.'),
    components:[new ActionRowBuilder().addComponents(button('join','Join',ButtonStyle.Success),button('leave','Keluar',ButtonStyle.Secondary))]
  });
  store.set(i.guildId,next);
  log.info('LOBI',cfg.lobby?'Undangan dikirim ulang':'Pendaftaran dibuka',{peserta:next.lobby.players.length});
  return 'Tombol dikirim ke <#'+channel.id+'>. Daftar Join menentukan peserta sampai reset.\n'+lobbySummary(next.lobby);
}

async function configurePlayerRole(i,cfg){
  if(!cfg)throw Error('Jalankan /setup dahulu.');
  if(cfg.phase!=='day'||cfg.voting?.active)throw Error('Atur role peserta saat fase Day dan tidak ada voting aktif.');
  if(cfg.lobby)throw Error('Lobi aktif sampai /firstnight reset.');
  const role=i.options.getRole('role',true);
  validatePlayerRole(role.id,i.guildId,cfg.storytellerRole);
  const autoPlayerRole=authorizePlayerRole(i,role);
  store.set(i.guildId,{...cfg,playerRole:role.id,autoPlayerRole});
  log.info('SETUP',autoPlayerRole?'Role peserta otomatis aktif':'Filter peserta aktif tanpa pemberian role');
  if(autoPlayerRole)return 'Role peserta <@&'+role.id+'> akan diberikan saat Join dan dilepas saat Keluar atau reset.';
  return 'Filter peserta aktif. Agar Join memasang role otomatis, jalankan /playerrole dengan izin Manage Roles dan posisi role di atas Player.';
}
async function cottageFor(guild,cfg,state,controller) {
  let c=null;
  if(cfg.cottages[state.id]) {
    if(Object.entries(cfg.cottages).some(([owner,id])=>owner!==state.id&&id===cfg.cottages[state.id]))
      throw Error('Cottage tercatat untuk lebih dari satu pemain.');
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
  if(!cfg.lobby && cfg.playerRole && !await guild.roles.fetch(cfg.playerRole,{force:true}))throw Error('Role peserta sudah tidak tersedia. Atur ulang melalui /playerrole.');
}
// Night memindahkan pemain ke cottage. Day dan Vote mengumpulkan pemain di Town Square.
async function transition(guild,cfg,controller,mode) {
  const {square}=await getTown(guild,cfg);
  if(mode==='night'||mode==='vote')await ensurePlayerRole(guild,cfg);
  if(mode!=='vote' && cfg.voting?.active)throw Error('Tutup atau batalkan voting aktif dahulu.');
  if(mode!=='vote') cancelTimer(guild.id);
  const states=await snapshotVoiceMembers([...guild.voiceStates.cache.values()],cfg,mode,id=>guild.members.fetch({user:id,force:true}));
  if(mode==='night'&&cfg.lobby){
    cfg=closeLobby(cfg);
    store.set(guild.id,cfg);
  }
  const targets=partitionMembers(states,cfg,controller,m=>isStoryteller(m,cfg),mode);
  if(mode==='night' && targets.length>30) throw new Error('Maksimal 30 pemain per transisi.');
  const bot=await guild.members.fetchMe();
  const result=await eachSafe(targets,async s=>{
    // Cek lagi posisi pemain karena ia bisa berpindah setelah daftar target dibuat.
    const latest=guild.voiceStates.cache.get(s.id);
    if(!latest?.channelId || latest.channelId!==s.channelId) throw new Error('Voice state berubah; coba ulang.');
    if(cfg.lobby||cfg.playerRole){
      const current=await guild.members.fetch({user:s.id,force:true});
      if(!isParticipant(current,s.id,cfg,controller,m=>isStoryteller(m,cfg)))throw Error('Role peserta berubah; tidak dipindahkan.');
    }
    if(!s.channel?.permissionsFor(bot)?.has(P.MoveMembers)) throw new Error('Bot tidak memiliki Move Members di channel asal.');
    const target=mode==='night'?await cottageFor(guild,cfg,s,controller):square;
    if(!target.permissionsFor(bot)?.has([P.ViewChannel,P.Connect,P.MoveMembers])) throw new Error('Permission bot tidak cukup di tujuan.');
    await latest.setChannel(target.id,'MALVIDRA Clocktower Observer '+mode);
  });
  if(mode==='night'||mode==='day'){
    // Anggap fajar atau senja terjadi setelah seluruh perpindahan berhasil.
    if(!result.failed.length&&mode!==cfg.phase){
      const boundary=mode==='day'?'dawn':'dusk';
      expireReminders(cfg.firstNight,mode);
      expireCustomReminders(cfg.firstNight,boundary);
      expireTrackedConditions(cfg.firstNight,boundary);
    }
    // Saat kembali ke Day, mulai hari voting baru dan bersihkan progres aksi malam.
    if(mode==='day'&&!result.failed.length&&['night','partial-night','partial-day'].includes(cfg.phase)){
      delete cfg.nightLog;
      delete cfg.nightRequest;
      waitingPanel=null;
      cfg.voting=newVotingDay();
      cfg.dayNumber=(cfg.dayNumber??0)+1;
    }
    cfg.phase=result.failed.length?'partial-'+mode:mode;
    store.set(guild.id,cfg);
  }
  const move=mode==='night'?'Menuju cottage':mode==='day'?'Kembali ke Town Square':'Kumpul untuk voting';
  const area=mode==='night'?'MALAM':mode==='day'?'SIANG':'VOICE';
  const counts={berhasil:result.ok.length,gagal:result.failed.length};
  if(result.failed.length)log.warn(area,move,result.failed[0].error,counts);
  else log.info(area,move,counts);
  return {summary:mode.toUpperCase()+': '+result.ok.length+' berhasil, '+result.failed.length+' gagal. (Pemain target '+targets.length+')',
    details:result.failed.map(f=>f.item.member.displayName+': '+errorLabel(f.error)).join('\n').slice(0,1400)};
}
function canReadRoles(i,cfg){
  if(permitted(i,cfg)||!cfg?.playerRole||cfg.lobby?.players.includes(i.user.id))return true;
  const roles=i.member?.roles;
  return Array.isArray(roles)?roles.includes(cfg.playerRole):roles?.cache?.has(cfg.playerRole);
}
function activeScript(cfg){
  const script=cfg?.script;
  if(scriptKey(script)==='custom')return script;
  return scriptKey(script)==='tb'?defaultScript:{name:scriptName(script),roles:byScript(script)};
}
function roleReference(i,cfg) {
  const current=activeScript(cfg);
  if(i.options.getSubcommand()==='show'){
    const id=i.options.getString('role',true);
    const pool=scriptKey(cfg?.script)==='custom'?current.roles:catalogue;
    const r=findRole(id,pool);
    const hint=r.type==='Fabled'?'Atur melalui Fabled di panel.':r.type==='Traveller'?'Pilih Traveller dan tim di panel.':
      r.id==='drunk'?'Gunakan draw Drunk.':r.id==='lunatic'?'Gunakan tombol Lunatic untuk memilih Demon samaran.':'';
    return ['**'+r.name+' · '+r.type+'**',r.summary,
      ...(r.url?['Referensi resmi: <'+r.url+'>']:[]),...(hint&&permitted(i,cfg)?[hint]:[])].join('\n');
  }
  const script=i.options.getString('script');
  const listing=script?{name:scripts[script]??script,roles:catalogue.filter(r=>
    script==='traveller'?r.type==='Traveller':script==='fabled'?r.type==='Fabled':r.script===script)}:current;
  return privateChunks(i,[...roleReferenceLines(listing),roleLookup]);
}
function assertScriptEditable(cfg){
  if(!cfg)throw Error('Jalankan /setup dahulu.');
  if(cfg.phase!=='day'||cfg.voting?.active||cfg.firstNight?.plan||Object.keys(cfg.firstNight?.entries??{}).length)
    throw Error('Pilih script sebelum assignment, saat Day tanpa voting aktif.');
}
function changeScript(i,cfg,script){
  assertScriptEditable(cfg);
  if(!Object.hasOwn(scripts,script))throw Error('Script tidak dikenal.');
  store.set(i.guildId,{...cfg,script});
  return 'Script aktif: '+scripts[script];
}
async function manageScript(i,cfg){
  if(!cfg)throw Error('Jalankan /setup dahulu.');
  const sub=i.options.getSubcommand();
  const script=activeScript(cfg);
  if(sub==='show')return '**'+script.name+'**'+(script.author?' · '+script.author:'')+' · '+script.roles.length+' karakter.';
  if(sub==='night'){
    if(scriptKey(cfg.script)!=='custom')return 'Lihat urutan script bawaan di Asisten ST saat Night.';
    return privateChunks(i,nightGuide(script,i.options.getString('phase',true),Object.fromEntries(activeEntries(cfg.firstNight))));
  }
  if(sub==='select'||sub==='trouble-brewing')return changeScript(i,cfg,sub==='select'?i.options.getString('name',true):'tb');
  assertScriptEditable(cfg);
  const entries=decodeScriptLink(i.options.getString('link',true));
  const imported=buildScript(entries,await fetchScriptResources());
  store.set(i.guildId,{...cfg,script:imported});
  return '**'+imported.name+'** aktif · '+imported.roles.length+' karakter. Gunakan /suggest, /firstnight pick, dan /script night.';
}
function privateRole(e){
  return (e.actualRole?e.actualRole+' → ':'')+e.role+(e.alignment?' ('+e.alignment+')':'');
}
async function privateChunks(i,lines,components=[]){
  const opts={allowedMentions:{parse:[]}};
  const chunks=messageChunks(lines);
  await i.editReply({content:chunks.shift()||'Tidak ada catatan.',components,...opts});
  for(const content of chunks)await i.followUp({content,flags:MessageFlags.Ephemeral,...opts});
  return null;
}
async function storyNotes(i,cfg){
  const sub=i.isButton()||i.isModalSubmit()?'overview':i.options.getSubcommand();
  if(sub==='effects'){
    const selected=i.options.getString('condition');
    return privateChunks(i,['**Pengingat efek — Storyteller**',...Object.entries(effects).filter(([id])=>!selected||id===selected).map(([,e])=>'**'+e.name+'**: '+e.text),'Drunk (karakter Outsider) berbeda dengan kondisi drunk. Status tidak mengubah role atau dikirim ke pemain.','Referensi: <https://wiki.bloodontheclocktower.com/States>']);
  }
  const night=structuredClone(cfg.firstNight??freshNight());
  if(sub==='overview'){
    return privateChunks(i,['**Storyteller — private roster**',...Object.keys(night.entries).map(id=>{
      const n=noteRecord(night,id);
      const markers=[...playerMarkers(night,id),...Object.keys(n.conditions).map(k=>effects[k]?.name??k)];
      return '<@'+id+'> — '+privateRole(activeEntry(night,id))+(markers.length?' | '+markers.join(', '):'')+' | '+n.notes.length+' catatan';
    }),...(Object.keys(night.entries).length?['Pilih sumber reminder di bawah. Periksa efek khusus dan durasi di Grimoire.']:['Roster kosong. Gunakan /firstnight pick.'])],reminderMenus(cfg));
  }
  const id=i.options.getUser('player',true).id;
  const record=noteRecord(night,id);
  if(sub==='token'){
    setReminder(night,id,i.options.getString('token',true),i.options.getBoolean('active',true));
    store.set(i.guildId,{...cfg,firstNight:night});
    return 'Reminder <@'+id+'> · '+(playerMarkers(night,id).join(' | ')||'kosong');
  }
  if(sub==='player'){
    const e=night.entries[id];const markers=playerMarkers(night,id);
    return privateChunks(i,['**Catatan privat <@'+id+'>**','Role terlihat: '+e.role,'Role aktual awal: '+(night.hidden?.drunk===id&&night.drunkMode!=='condition'?'Drunk':e.actualRole??e.role),
      ...(night.activeCharacters?.[id]?['Karakter aktif: '+privateRole(activeEntry(night,id))]:[]),
      ...(e.roleText?[e.roleText]:[]),...(markers.length?['Marker: '+markers.join(', ')]:[]),
      ...(night.hidden?.drunk===id&&(night.drunkMode==='condition'||!night.activeCharacters?.[id])?[night.drunkMode==='condition'?'Drunk permanen: role asli tetap sama, kemampuan tidak aktif.':'Drunk karakter: perceived Townsfolk tidak memiliki kemampuan tersebut.']:[]),
      ...(night.hidden?.redHerring===id?[effects['red-herring'].text]:[]),
      '**Status**',...conditionLines(record.conditions,true).map(line=>'• '+line),
      '**Catatan**',...record.notes.map((n,k)=>(k+1)+'. '+n)]);
  }
  if(sub==='status'){
    const key=i.options.getString('condition',true);const active=i.options.getBoolean('active',true);
    if(cfg.voting?.active&&['dead','ghost-vote-used'].includes(key))throw Error('Tutup atau batalkan voting aktif sebelum mengubah status hidup/ghost vote.');
    setTrackedCondition(night,id,key,active,i.options.getString('source')?.trim()??'',i.options.getString('until')??'');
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
async function firstNight(i,cfg,name,action) {
  const guild=i.guild;
  // Clone before editing so failed validation does not mutate the stored state.
  const night=structuredClone(cfg.firstNight ?? freshNight());
  const persist=()=>store.set(guild.id,{...cfg,firstNight:night});
  const mentions={parse:[]};
  const currentScript=activeScript(cfg);
  const planForGame=()=>buildPlan(night,firstNightReference(currentScript));
  // Sesi lama bisa belum menyimpan jalur kirim. Kalau sudah ada rencana, baca petunjuknya dari format pesan.
  const previousRoute=night.deliveryRoute??(night.plan?
    (night.plan.some(message=>message.followUps?.length||message.content.includes(roleLookup))?'cottage':'dm'):null);
  const sub=action==='lunatic'?'pick':action??(name==='firstnight'?i.options.getSubcommand():'send');
  const isTraveller=sub==='traveller';
  if(cfg.voting?.active&&['assign','pick','traveller','remove','reset'].includes(sub))throw Error('Tutup atau batalkan voting aktif dahulu.');
  if(sub==='assign'||sub==='pick'||isTraveller){
    editable(night);
    const user=action?i.fields.getSelectedUsers('player',true).first():i.options.getUser('player',true);
    const member=await guild.members.fetch({user:user.id,force:!!cfg.playerRole});
    if(!isParticipant(member,user.id,cfg,i.user.id,m=>isStoryteller(m,cfg))) throw new Error('Pilih pemain yang memenuhi filter peserta, bukan bot atau Storyteller.');
    if(sub==='pick'||isTraveller){
      const demonCount=action==='lunatic'?byScript(cfg.script).filter(r=>r.type==='Demon'&&r.selectable).length:null;
      const id=demonCount!==null&&(demonCount<1||demonCount>25)?i.fields.getTextInputValue('demon-id').trim():
        action?i.fields.getStringSelectValues('role')[0]:i.options.getString('role',true);
      const info=action?i.fields.getTextInputValue('info'):i.options.getString('info')??'';
      const pool=scriptKey(cfg.script)==='custom'?byScript(cfg.script):undefined;
      let entry;
      if(isTraveller){
        const alignment=action?i.fields.getStringSelectValues('alignment')[0]:i.options.getString('alignment',true);
        entry=travellerEntry(id,alignment,info,travellersFor(cfg.script));
      }else{
        const role=findRole(id,pool);
        if((!pool&&role.script!==scriptKey(cfg.script))||role.type==='Traveller')
          throw Error('Pilih karakter dari script aktif. Gunakan /firstnight traveller untuk pelancong.');
        if(action==='lunatic'&&pool&&!pool.some(r=>r.id==='lunatic'&&!r.homebrew))throw Error('Script aktif tidak memiliki Lunatic.');
        entry=action==='lunatic'?lunaticEntry(id,info,pool):catalogEntry(id,info,action?undefined:i.options.getString('eligible'),pool);
      }
      assign(night,user.id,entry);
    }
    else assign(night,user.id,{role:i.options.getString('role',true),team:i.options.getString('team',true),
      info:i.options.getString('info',true),eligible:i.options.getString('eligible')??'neither'});
    cfg=closeLobby(cfg);
    persist();nightPreviews.delete(guild.id);
    const e=night.entries[user.id];return 'Assignment tersimpan untuk <@'+user.id+'> — '+privateRole(e)+' ('+e.team+'). Eligibility: '+e.eligible+'.'+(scriptKey(cfg.script)==='tb'?' Penanda direset. Atur setelah roster final.':'');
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
    editable(night);const id=i.options.getUser('player',true).id;delete night.entries[id];if(night.activeAlignments)delete night.activeAlignments[id];if(night.customReminders)delete night.customReminders[id];if(night.abilityUses)delete night.abilityUses[id];if(night.notes)delete night.notes[id];night.hidden={};delete night.reminders;
    persist();nightPreviews.delete(guild.id);return 'Assignment dihapus. Penanda direset.';
  }
  if(sub==='configure'){
    editable(night);
    night.evilCall=action?i.fields.getStringSelectValues('evil')[0]==='yes':i.options.getBoolean('evil-call',true);
    night.bluffs=action?i.fields.getTextInputValue('bluffs'):i.options.getString('bluffs')??'';
    if(!night.evilCall && night.bluffs)throw new Error('Bluffs otomatis membutuhkan Evil Call aktif. Gunakan info individual untuk pengecualian.');
    persist();nightPreviews.delete(guild.id);return 'Evil Call '+(night.evilCall?'aktif':'nonaktif')+'.';
  }
  if(sub==='draw'){
    const drunk=action&&i.fields.getStringSelectValues('drunk')[0];
    const red=action&&i.fields.getStringSelectValues('red')[0];
    const h=drawHidden(night,action?{
      drunk:drunk!=='no',redHerring:red!=='no',distinct:red==='distinct',drunkMode:drunk==='condition'?'condition':'outsider'
    }:{drunk:i.options.getBoolean('drunk',true),redHerring:i.options.getBoolean('red-herring',true),distinct:i.options.getBoolean('distinct')??false,drunkMode:i.options.getString('drunk-mode')??'outsider'});
    persist();nightPreviews.delete(guild.id);
    return 'Hasil rahasia Storyteller:\nDrunk ('+(night.drunkMode==='condition'?'permanen':'Outsider')+'): '+(h.drunk?'<@'+h.drunk+'>':'—')+'\nRed Herring: '+(h.redHerring?'<@'+h.redHerring+'>':'—')+'\nTidak dimasukkan ke DM pemain.';
  }
  if(sub==='replay'){
    if(action?i.fields.getTextInputValue('confirm').trim()!=='REPLAY':!i.options.getBoolean('confirm',true))return 'Main lagi dibatalkan.';
    const next=replayGame(cfg);
    store.set(guild.id,next);
    waitingPanel=null;
    cancelTimer(guild.id);
    nightPreviews.delete(guild.id);
    log.info('GAME','Main lagi',{peserta:next.lobby.players.length});
    return 'Ronde baru siap. '+next.lobby.players.length+' pemain tetap terdaftar. Gunakan Pilih role atau Asisten ST → Acak karakter. DM lama tetap ada.';
  }
  if(sub==='reset'){
    if(action?i.fields.getTextInputValue('confirm').trim()!=='RESET':!i.options.getBoolean('confirm',true))return 'Reset dibatalkan.';
    if(action&&cfg.phase!=='day')throw Error('Jalankan /day dahulu.');
    const reset=resetGame(cfg);
    const {deleted,skipped}=await clearCottages(guild,cfg);
    await clearGrantedRoles(guild,cfg);
    store.set(guild.id,{...reset,gameId:randomUUID(),dayNumber:0});
    waitingPanel=null;
    cancelTimer(guild.id);
    nightPreviews.delete(guild.id);
    log.info('GAME','Game berakhir',{dihapus:deleted,dilewati:skipped});
    return 'Game berakhir. '+deleted+' cottage dihapus.'+
      (skipped?' '+skipped+' channel yang berubah atau dipindahkan dibiarkan dan tidak lagi dikelola.':'')+
      ' DM lama tidak dapat ditarik kembali.';
  }
  if(sub==='inspect'){
    const id=i.options.getUser('player',true).id;
    const message=planForGame().find(p=>p.id===id);
    if(!message)throw new Error('Pemain belum di-assign.');
    const messages=[message.content,...(message.followUps??[])];
    if(previousRoute!=='dm')return privateChunks(i,messages);
    await i.editReply(identity(night.entries[id],messages[0],currentScript.roles));
    for(const content of messages.slice(1))await i.followUp({content,flags:MessageFlags.Ephemeral,allowedMentions:mentions});
    return null;
  }
  if(sub==='preview'){
    const plan=planForGame();
    const nonce=randomUUID();
    // Tombol konfirmasi berlaku lima menit untuk pembuat preview dan sesi First Night ini.
    nightPreviews.set(guild.id,{nonce,owner:i.user.id,session:night.id,expires:Date.now()+300_000});
    const h=night.hidden;
    const pending=plan.filter(p=>!night.sent[p.id]).length;
    const rows=Object.entries(night.entries).map(([id,e])=>'<@'+id+'> — '+privateRole(e)+' ('+e.team+', '+e.eligible+') '+(night.sent[id]?'✅':'⏳'));
    const heading='**First Night — Storyteller Only**\nPending: '+pending+' / '+plan.length+' | Evil Call: '+(night.evilCall?'ON':'OFF')+
      '\nDrunk ('+(night.drunkMode==='condition'?'permanen':'Outsider')+'): '+(h.drunk?'<@'+h.drunk+'>':'—')+' | Red Herring: '+(h.redHerring?'<@'+h.redHerring+'>':'—')+
      '\nGunakan /firstnight inspect untuk melihat pesan pemain. Konfirmasi hanya saat fase Night; berlaku 5 menit.';
    const routes=previousRoute?[previousRoute]:['cottage','dm'];
    const components=pending?[new ActionRowBuilder().addComponents(routes.map(route=>new ButtonBuilder()
      .setCustomId('mk:fn-send:'+nonce+':'+route)
      .setLabel((previousRoute?'Ulangi via ':'Kirim via ')+(route==='cottage'?'chat cottage':'DM'))
      .setStyle(route==='cottage'?ButtonStyle.Primary:ButtonStyle.Secondary)))]:[];
    await i.editReply({content:heading,components,allowedMentions:mentions});
    let chunk='';
    for(const row of rows){
      if(chunk.length+row.length+1>1800){await i.followUp({content:chunk,flags:MessageFlags.Ephemeral,allowedMentions:mentions});chunk='';}
      chunk+=row+'\n';
    }
    if(chunk)await i.followUp({content:chunk,flags:MessageFlags.Ephemeral,allowedMentions:mentions});
    return null;
  }
  if(sub==='send'){
    const preview=nightPreviews.get(guild.id);
    const [,nonce,route]=name.split(':');
    if(!['cottage','dm'].includes(route)||previousRoute&&previousRoute!==route)throw Error('Buka ulang preview untuk memilih jalur pengiriman.');
    if(!preview || preview.nonce!==nonce || preview.owner!==i.user.id || preview.session!==night.id || Date.now()>preview.expires)
      throw new Error('Konfirmasi sudah kedaluwarsa atau bukan milikmu. Jalankan /firstnight preview lagi.');
    if(cfg.phase!=='night')throw new Error('Jalankan /night dan pastikan perpindahan sukses sebelum mengirim pesan privat.');
    if(cfg.lobby||cfg.playerRole){
      for(const id of Object.keys(night.entries)){
        const member=await guild.members.fetch({user:id,force:true});
        if(!isParticipant(member,id,cfg,i.user.id,m=>isStoryteller(m,cfg)))throw Error('Roster First Night memuat non-peserta; periksa roster sebelum mengirim DM.');
      }
    }
    nightPreviews.delete(guild.id);
    const bot=route==='cottage'?await guild.members.fetchMe():null;
    const failures=new Map();
    // Simpan rencana dan jalur kirim sebelum pesan pertama agar retry memakai rencana yang sama.
    night.plan=planForGame();
    night.deliveryRoute=route;
    persist();
    const result=await deliver(night,async(id,content,step)=>{
      try{
        const member=await guild.members.fetch({user:id,force:!!cfg.playerRole});
        if(!isParticipant(member,id,cfg,i.user.id,m=>isStoryteller(m,cfg)))throw Error('Bukan pemain.');
        if(route==='cottage')await sendToCottage(guild,cfg,member,bot,i.user.id,content);
        else await member.send(step===0?identity(night.entries[id],content,currentScript.roles):{content,allowedMentions:mentions});
      }catch(err){
        failures.set(id,err instanceof DiscordAPIError?'Discord '+err.status+' / '+err.code:errorLabel(err));
        throw err;
      }
    },persist);
    const destination=route==='cottage'?'chat cottage':'DM';
    const counts={terkirim:result.ok.length,sebelumnya:result.skipped.length,gagal:result.failed.length};
    if(result.failed.length)log.warn('PRIVAT','Pengiriman First Night belum lengkap',null,counts);
    else log.info('PRIVAT','Pengiriman First Night selesai',counts);
    const heading='Via '+destination+' · Terkirim '+counts.terkirim+' · Sebelumnya '+counts.sebelumnya+' · Gagal '+counts.gagal;
    if(!result.failed.length)return heading;
    return privateChunks(i,[heading,...result.failed.map(id=>'<@'+id+'> — '+failures.get(id)),
      'Periksa akses '+destination+' lalu buka /firstnight preview untuk mencoba lagi.']);

  }
  throw new Error('Subcommand First Night tidak dikenal.');
}
// Queue voting and signup interactions so rapid simultaneous clicks are processed in order.
const interactionQueues=new Map();
function queueInteraction(id,task){
  const prev=interactionQueues.get(id)??Promise.resolve();
  const next=prev.catch(()=>{}).then(task);
  interactionQueues.set(id,next);
  return next.finally(()=>{if(interactionQueues.get(id)===next)interactionQueues.delete(id);});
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
  await message.edit({...card('⚖️  Sidang warga',ballotText(b,day,status),'day','Alun-alun'),components:status==='active'?ballotComponents(b):[],allowedMentions:{parse:[]}});
}
// Keep only the private dashboard interaction in memory. Never publish a player's answer.
let waitingPanel;
const nightActions=['ask','request','triple','cancelask','yes','no','ack','clue','zero','answer','number'];
// Storyteller mengirim permintaan privat, lalu memakai panel yang sama untuk mengirim respons.
async function runNightAction(i,cfg,action,participant){
  if(cfg.phase!=='night')throw Error('Gunakan saat Night.');
  const r=cfg.nightRequest;
  if(action==='cancelask'){
    if(!r)throw Error('Tidak ada permintaan aktif.');
    store.set(i.guildId,{...cfg,nightRequest:undefined});
    waitingPanel=null;
    return 'Permintaan dibatalkan. Tombol DM lama tidak berlaku.';
  }
  if(['request','ask','triple'].includes(action)){
    const request=makeRequest(cfg,action,i.fields);
    const member=await participant(request.recipient);
    const message=promptMessage(cfg,request);
    if(request.targets){
      const targets=await Promise.all(request.targets.map(id=>i.guild.members.fetch(id).catch(()=>null)));
      request.labels=targets.map((m,k)=>((k+1)+'. '+(m?m.displayName+' (@'+m.user.username+')':request.targets[k])).slice(0,95));
      if(targets.length>25)message.embeds[0].description+='\n'+request.targets.map((id,k)=>(k+1)+'. <@'+id+'>').join('\n');
    }
    try{await member.send(message);}
    catch(err){throw Error('DM tidak terkirim. Periksa izin DM atau gunakan cottage.',{cause:err});}
    store.set(i.guildId,{...cfg,nightRequest:request});
    waitingPanel=i.web?null:{nonce:request.nonce,i};
    log.info('MALAM','Permintaan aksi terkirim');
    return null;
  }
  if(r&&!r.reply)throw Error('Tunggu jawaban atau batalkan permintaan.');
  const id=r?.recipient??currentStep(cfg)?.id;
  if(!id)throw Error('Tidak ada penerima.');
  const member=await participant(id);
  const content=responseText(cfg,action,i.fields);
  try{await member.send(replyCard(cfg,activeEntry(cfg.firstNight,id),content,action,r));}
  catch(err){throw Error('Balasan gagal dikirim. Periksa izin DM dan coba lagi.',{cause:err});}
  store.set(i.guildId,{...cfg,nightRequest:undefined});
  waitingPanel=null;
  log.info('MALAM','Respons ST terkirim');
  return 'DM terkirim ke <@'+id+'>. Klik Selesai bila langkah ini sudah selesai.';
}
// Jawaban dari DM masuk ke permintaan aktif dan bisa menyegarkan panel privat Storyteller.
async function handleNightDM(i){
  const [,,nonce,action]=i.customId.split(':');
  if(action==='open'){
    try{return await i.showModal(playerForm(validateRequest(store.get(guildId),i.user.id,nonce)));}
    catch{return i.reply({content:'Permintaan sudah ditutup atau tidak tersedia.',flags:MessageFlags.Ephemeral});}
  }
  await i.deferUpdate();
  let reply;
  try{
    reply=await queueInteraction(guildId,()=>lock(guildId,()=>{
      const cfg=store.get(guildId);
      const r=validateRequest(cfg,i.user.id,nonce);
      const answer=playerAnswer(r,action,i.fields);
      store.set(guildId,{...cfg,nightRequest:{...r,reply:answer}});
      log.info('MALAM','Jawaban pemain diterima');
      return answer;
    }));
  }catch(err){
    log.warn('MALAM','Jawaban tidak diterima',err);
    return i.followUp({content:'Jawaban belum diterima. Periksa pilihan atau hubungi ST.',flags:MessageFlags.Ephemeral});
  }
  const panel=waitingPanel;
  if(panel?.nonce===nonce){
    waitingPanel=null;
    const cfg=store.get(guildId);
    if(cfg.nightRequest?.nonce===nonce)
      await panel.i.editReply(assistantPanel(cfg,panel.i.channelId)).catch(err=>log.warn('PANEL','Pembaruan otomatis gagal. Gunakan Perbarui',err));
  }
  await i.editReply({...card('📜  Jawaban terkirim',reply,'night','Surat untuk Storyteller','Tunggu pesan berikutnya dari menara.'),components:[]}).catch(err=>log.warn('DM','Konfirmasi jawaban gagal',err));
}
const assistantActions=new Set([...nightActions,'tools','public','role-guide','table-rules','character','effects','reminder','deal','visit','done','skip','back','manual','square','dm','announce','death']);
async function runAssistant(i,cfg,action){
  if(cfg.voting?.active)throw Error('Tutup voting dahulu.');
  if(action==='tools')return null;
  if(i.customId.split(':')[6]!==assistantVersion(cfg))throw Error('Data game berubah. Periksa kembali sebelum melanjutkan.');
  const player=()=>i.fields.getSelectedUsers('player',true).first().id;
  const choice=key=>i.fields.getStringSelectValues(key)[0];
  if(action==='role-guide'){
    const id=player();
    const role=playerRoleGuide(cfg,id);
    const operation=choice('operation');
    if(!['show','used','clear'].includes(operation))throw Error('Tindakan tidak tersedia.');
    if(operation!=='show'){
      const firstNight=structuredClone(cfg.firstNight);
      recordAbilityUse(firstNight,id,role,operation==='used');
      cfg={...cfg,firstNight};
      store.set(i.guildId,cfg);
    }
    return privateChunks(i,roleGuideLines(cfg,id,roleNightTiming(cfg,role.id)));
  }
  if(action==='reminder'){
    const id=i.fields.getSelectedUsers('player')?.first()?.id??null;
    const firstNight=structuredClone(cfg.firstNight??freshNight());
    const record=id?noteRecord(firstNight,id):null;
    const operation=choice('operation');
    if(!['show','apply','clear'].includes(operation))throw Error('Pilih tindakan yang valid.');
    if(operation!=='show'){
      setCustomReminder(firstNight,id,{
        label:i.fields.getTextInputValue('label'),source:i.fields.getTextInputValue('source'),
        expiry:reminderExpiry(choice('expiry')),active:operation==='apply',
      });
      store.set(i.guildId,{...cfg,firstNight});
    }
    const lines=id?[...playerMarkers(firstNight,id),...conditionLines(record.conditions)]:customReminderLabels(firstNight,null);
    const title=id?'**Reminder privat · <@'+id+'>**':'**Reminder meja · Storyteller**';
    return privateChunks(i,[title,...(lines.length?lines:['Belum ada reminder.'])]);
  }
  if(action==='effects'){
    const id=player();
    const effect=choice('effect');
    const operation=choice('operation');
    if(!['apply','clear'].includes(operation))throw Error('Pilih tindakan yang valid.');
    const firstNight=structuredClone(cfg.firstNight??freshNight());
    noteRecord(firstNight,id);
    const apply=operation==='apply';
    const expiry=apply?reminderExpiry(choice('expiry')):'';
    if(['good','evil'].includes(effect)){
      if(expiry)throw Error('Tim hanya bisa dipulihkan secara manual.');
      setActiveAlignment(firstNight,id,apply?effect:null);
    }else{
      if(!['poisoned','drunk','protected','dead','ability-used','ghost-vote-used'].includes(effect))throw Error('Efek tidak tersedia.');
      setTrackedCondition(firstNight,id,effect,apply,i.fields.getTextInputValue('source').trim(),'',expiry);
    }
    store.set(i.guildId,{...cfg,firstNight});
    return 'Catatan efek <@'+id+'> '+(apply?'diterapkan.':'dipulihkan.');
  }
  if(action==='character'){
    const id=player();
    const next=changeActiveCharacter(cfg,id,i.fields.getTextInputValue('role'));
    const role=activeEntry(next.firstNight,id);
    store.set(i.guildId,next);
    return '<@'+id+'> sekarang **'+role.role+'**. Beri tahu pemain secara privat dan perbarui Grimoire.';
  }
  if(action==='table-rules'){
    return privateChunks(i,['**Aturan meja aktif · Storyteller**',...activeTableRules(cfg).map(role=>
      '**'+role.name+' · '+role.type+'**\n'+role.summary),'Terapkan aturan ini di meja dan Grimoire.']);
  }
  if(action==='public')return configurePublic(i,cfg,i.fields.getSelectedChannels('channel',true).first().id);
  const publish=async payload=>(await publicDestination(i,cfg)).send(payload);
  const participant=async id=>{
    const member=await i.guild.members.fetch({user:id,force:true});
    if(!isParticipant(member,id,cfg,i.user.id,m=>isStoryteller(m,cfg)))throw Error('Pemain tidak memenuhi filter peserta.');
    return member;
  };
  if(nightActions.includes(action))return runNightAction(i,cfg,action,participant);
  if(action==='deal'){
    const next=distribute(cfg,i.fields.getStringSelectValues('roles'));
    await Promise.all(remainingPlayers(cfg).map(participant));
    store.set(i.guildId,next);
    nightPreviews.delete(i.guildId);
    log.info('GAME','Pembagian karakter selesai',{peserta:Object.keys(next.firstNight.entries).length});
    return ['**Hasil acak privat · belum dikirim**',...remainingPlayers(cfg).map(id=>'<@'+id+'> — '+next.firstNight.entries[id].role),
      'Salin ke Grimoire. Tambahkan petunjuk dengan /firstnight info dan periksa Preview DM.'].join('\n');
  }
  if(action==='dm'){
    const id=player();
    if(!cfg.firstNight?.entries[id])throw Error('Pilih penerima dari roster game ini.');
    const content=i.fields.getTextInputValue('text').trim();
    if(!content)throw Error('Pesan kosong.');
    const member=await participant(id);
    try{await member.send(card('✉️  Surat dari menara',content,'st','Pesan pribadi'));}
    catch(err){throw Error('DM gagal. Periksa apakah pemain mengizinkan DM dari server.',{cause:err});}
    log.info('DM','Pesan privat terkirim');
    return 'DM terkirim ke <@'+id+'>.';
  }
  if(action==='announce'){
    const key=choice('message');
    if(!Object.hasOwn(announcements,key))throw Error('Pengumuman tidak dikenal.');
    await publish(noticeCard(cfg,key));
    log.info('PUBLIK','Pengumuman terkirim');
    return 'Pengumuman terkirim. Fase dan data game tetap sama.';
  }
  if(action==='death'){
    const id=player();
    if(choice('cause')==='survived'){
      if(!cfg.firstNight?.entries[id]||cfg.firstNight.notes?.[id]?.conditions?.dead)throw Error('Pilih pemain hidup dari roster.');
      await publish(deathCard(id,'survived'));
      log.info('PUBLIK','Hasil eksekusi terkirim');
      return 'Hasil eksekusi diumumkan. Status hidup tetap sama.';
    }
    const next=markDeath(cfg,id);
    store.set(i.guildId,next);
    try{await publish(deathCard(id,choice('cause')));}
    catch{throw Error('Status mati sudah tersimpan, tetapi pengumuman gagal. Umumkan secara manual.');}
    log.info('PUBLIK','Pengumuman kematian terkirim');
    return 'Kematian diumumkan. '+(next.firstNight.notes[id].conditions['ghost-vote-used']?'Ghost vote sudah digunakan.':'Ghost vote tersedia.');
  }
  if(cfg.phase!=='night')throw Error('Jalankan Night dahulu.');
  const current=nightSteps(cfg).find(s=>!s.status);
  if(['visit','manual','square'].includes(action)){
    const id=action==='square'?null:action==='manual'?player():current?.id;
    if(action!=='square'&&!id)throw Error('Langkah ini tidak memiliki cottage.');
    await visit(i,cfg,id);
    return id?'Kamu berada di cottage <@'+id+'>.':'Kamu kembali ke Town Square.';
  }
  if(cfg.nightRequest)throw Error('Balas atau batalkan permintaan dahulu.');
  // Progres disimpan per langkah agar tombol Mundur bisa membuka kembali langkah terakhir.
  const nightLog={...cfg.nightLog};
  if(action==='back')delete nightLog[Object.keys(nightLog).at(-1)];
  else{
    if(!current)throw Error('Urutan malam selesai.');
    nightLog[current.key]=action;
  }
  store.set(i.guildId,{...cfg,nightLog});
  return null;
}
function renderPanel(i){
  return panel(store.get(i.guildId),timers.get(i.guildId),i.channelId);
}
// ID tombol membawa identitas game, voting, dan script untuk mendeteksi panel lama.
function checkPanel(i,cfg){
  const [,,,game,ballot,script]=i.customId.split(':');
  if(script!==scriptPanelKey(cfg.script)||game!==(cfg.gameId??'initial')||ballot!==(cfg.voting?.active?.id??'none'))
    throw Error('Game atau voting sudah berubah. Perbarui panel.');
}
async function panelReply(i,content){
  const cfg=store.get(i.guildId);
  const tools=assistantActions.has(i.customId.split(':')[2])&&!cfg.voting?.active;
  await i.editReply(tools?assistantPanel(cfg,i.channelId):renderPanel(i));
  if(content)await i.followUp({content,flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});
}
// Tombol publik, panel, dan slash command berbagi alur voting yang sama.
async function handleBallot(i,action){
  const button=!action&&i.isButton(), parts=button?i.customId.split(':'):[];
  if(action)await i.deferUpdate();
  else await i.deferReply({flags:MessageFlags.Ephemeral});
  try {
    const response=await queueInteraction(i.guildId,()=>lock(i.guildId,async()=>{
      const cfg=store.get(i.guildId);
      if(!cfg)throw Error('Town belum dikonfigurasi.');
      if(action)checkPanel(i,cfg);
      const sub=action??(button?parts[3]:i.options.getSubcommand());
      const playerAction=button&&['yes','pass'].includes(sub);
      if(!playerAction&&!permitted(i,cfg))throw Error('Hanya Storyteller yang boleh melakukan ini.');
      if(playerAction){
        const member=cfg.playerRole?await i.guild.members.fetch({user:i.user.id,force:true}):i.member;
        if(!isParticipant(member,i.user.id,cfg,null,m=>isStoryteller(m,cfg)))throw Error('Hanya pemain yang memiliki hak suara.');
      }
      if(cfg.phase!=='day')throw Error('Voting hanya tersedia pada fase Day.');
      const day=structuredClone(cfg.voting??newVotingDay());
      const night=structuredClone(cfg.firstNight??freshNight());
      // Saat voting ditutup, hasil nominasi dan pemakaian ghost vote disimpan bersama.
      const persist=()=>store.set(i.guildId,{...cfg,voting:day,firstNight:night});
      if(button&&(!day.active||parts[2]!==day.active.id||i.message.id!==day.active.messageId))throw Error('Voting ini sudah tidak aktif.');
      if(sub==='nominate'){
        if(cfg.lobby||cfg.playerRole){
          const invalid=[];
          for(const id of Object.keys(night.entries)){
            const m=await i.guild.members.fetch({user:id,force:true});
            if(!isParticipant(m,id,cfg,i.user.id,x=>isStoryteller(x,cfg)))invalid.push(id);
          }
          if(invalid.length)throw Error('Roster First Night memuat non-peserta. Periksa roster sebelum voting: '+invalid.map(id=>'<@'+id+'>').join(', '));
        }
        const selected=id=>action?i.fields.getSelectedUsers(id,true).first().id:i.options.getUser(id,true).id;
        const b=openBallot(day,night,selected('nominator'),selected('nominee'));
        if(b.eligible.includes(i.user.id)||b.nominator===i.user.id||b.nominee===i.user.id)throw Error('Storyteller tidak boleh ikut roster pemain.');
        const channel=await publicDestination(i,cfg);
        const message=await channel.send({...card('⚖️  Sidang warga',ballotText(b,day),'day','Alun-alun'),components:ballotComponents(b),allowedMentions:{parse:[]}});
        b.channelId=channel.id;b.messageId=message.id;day.active=b;
        try{persist();}catch(err){await message.edit({content:'Voting gagal dibuat.',components:[]}).catch(()=>{});throw err;}
        log.info('VOTING','Nominasi dibuka',{ambang:b.threshold});
        return 'Voting dibuka. Pemain dapat memilih pada pesan publik.';
      }
      if(sub==='result')return '**Hasil nominasi hari ini**\n'+(day.history.map(b=>'<@'+b.nominee+'>: '+b.total+' / '+b.threshold+' suara').join('\n')||'Belum ada voting selesai.')+'\n'+resultText(day)+(day.active?'\nMasih ada voting aktif.':'');
      if(sub==='end'){
        if(day.active)throw Error('Tutup voting aktif dahulu.');
        if(day.ended)throw Error('Nominasi hari ini sudah ditutup.');
        const channel=await publicDestination(i,cfg);
        day.ended=true;
        await channel.send(card('📜  Keputusan sidang','**Nominasi hari ini ditutup.**\n'+resultText(day)+'\nStoryteller akan mengonfirmasi eksekusi; tidak ada perubahan status mati otomatis.','day','Alun-alun'));
        persist();
        log.info('VOTING','Nominasi hari ini ditutup',{jumlah:day.history.length});
        return 'Nominasi ditutup. Konfirmasi hasil eksekusi secara manual.';
      }
      const b=day.active;if(!b)throw Error('Tidak ada voting aktif.');
      let status='active', reply='Tampilan diperbarui.';
      if(sub==='yes'||sub==='pass'){
        castVote(b,i.user.id,sub);persist();reply='Suara kamu: '+sub.toUpperCase()+'.';
      }else if(sub==='adjust'){
        castVote(b,i.options.getUser('player',true).id,i.options.getString('choice',true));persist();reply='Suara dikoreksi.';
      }else if(sub==='close'){
        const result=closeBallot(day,night);
        persist();
        log.info('VOTING','Hasil dikunci',{ya:result.total,ambang:result.threshold});
        status='closed';reply='Voting dikunci. '+resultText(day);
      }else if(sub==='cancel'){
        day.active=null;persist();log.info('VOTING','Voting dibatalkan');status='cancelled';reply='Voting dibatalkan.';
      }else if(sub!=='refresh')throw Error('Aksi voting tidak dikenal.');
      try{await updateBallotMessage(i,b,day,status);}catch(err){
        log.error('VOTING','Pesan publik gagal diperbarui',err);
        reply+=' Pesan publik gagal diperbarui. '+(status==='active'?'Gunakan /ballot refresh.':'Voting tetap sudah ditutup; cek /ballot result.');
      }
      return reply;
    }));
    if(action)return panelReply(i,response);
    await i.editReply({content:response,allowedMentions:{parse:[]}});
  }catch(err){
    log.warn('VOTING','Aksi voting gagal',err);
    if(action)return panelReply(i,'Gagal: '+errorLabel(err).slice(0,1200));
    await i.editReply({content:'Gagal: '+errorLabel(err).slice(0,1200),allowedMentions:{parse:[]}});
  }
}
client.once(Events.ClientReady,async c=>{
  try {
    const guild=await c.guilds.fetch(guildId);
    // Dedicated bot: replace only this application's commands in the configured guild.
    await guild.commands.set(commands);
    log.info('BOT','Terhubung ke Discord',{perintah:commands.length});
    try {
      dashboard=await startDashboard({
        guild,
        getConfig:()=>store.get(guildId),
        getTimer:()=>timers.get(guildId),
        canManage:member=>member.permissions.has(P.ManageGuild)||
          Boolean(store.get(guildId)&&isStoryteller(member,store.get(guildId))),
        handleInteraction,log,
      });
      log.info('WEB','Dashboard lokal aktif di '+dashboard.origin+' · buka dengan /web');
    }catch(err){log.warn('WEB','Dashboard lokal gagal dimulai',err);}
  } catch(err){log.error('BOT','Pendaftaran perintah gagal',err);client.destroy();process.exitCode=1;}
});
// Arahkan interaksi dari DM, autocomplete, tombol, dan slash command ke handler masing-masing.
async function handleInteraction(i){
  if(!i.inGuild()&&(i.isButton()||i.isModalSubmit())&&i.customId.startsWith('mk:demo:')){
    try{return await handleDemo(i);}
    catch{if(!i.replied&&!i.deferred)await i.reply({content:'Simulasi gagal. Jalankan /testdm lagi.',flags:MessageFlags.Ephemeral});return;}
  }
  if(!i.inGuild()&&(i.isButton()||i.isModalSubmit())&&i.customId.startsWith('mk:act:'))return handleNightDM(i);
  if(i.isAutocomplete()){
    if(!i.inGuild()||i.guildId!==guildId)return;
    const cfg=store.get(i.guildId);
    if(i.commandName==='notes')return i.respond(permitted(i,cfg)?reminderChoices(i.options.getFocused()):[]);
    const reference=i.commandName==='roles';
    if(i.commandName==='firstnight'&&i.options.getSubcommand()==='traveller'){
      const query=i.options.getFocused().trim().toLowerCase();
      return i.respond(permitted(i,cfg)?choices(travellersFor(cfg?.script).filter(r=>
        r.name.toLowerCase().includes(query)||r.id.includes(query))).slice(0,25):[]);
    }
    return i.respond((reference?canReadRoles(i,cfg):i.commandName==='firstnight'&&permitted(i,cfg))?autocomplete(cfg?.script??'tb',i.options.getFocused(),reference):[]);
  }
  if(i.inGuild()&&i.guildId===guildId&&((i.isStringSelectMenu?.()&&i.customId.startsWith('mk:tokens:'))||
    (i.isModalSubmit()&&i.customId.startsWith('mk:marker:')))){
    const [,,session,source]=i.customId.split(':');
    const cfg=store.get(i.guildId);
    if(!permitted(i,cfg)||cfg?.firstNight?.id!==session)
      return i.reply({content:'Buka ulang Grimoire sebagai Storyteller.',flags:MessageFlags.Ephemeral});
    if(!i.isModalSubmit())return i.showModal(reminderForm(i.values[0],session));
    await i.deferUpdate();
    try{
      await lock(i.guildId,async()=>{
        const current=store.get(i.guildId);
        if(current.firstNight?.id!==session)throw Error('Ronde berubah. Buka ulang Grimoire.');
        const firstNight=structuredClone(current.firstNight);
        const player=i.fields.getSelectedUsers('player',true).first().id;
        setReminder(firstNight,player,source+'|'+i.fields.getStringSelectValues('token')[0],
          i.fields.getStringSelectValues('operation')[0]==='add');
        const next={...current,firstNight};
        store.set(i.guildId,next);
        await storyNotes(i,next);
      });
    }catch(err){await i.followUp({content:err instanceof DiscordAPIError?'Periksa ulang /notes overview.':errorLabel(err),flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});}
    return;
  }
  const desk=(i.isButton()||i.isModalSubmit())&&i.customId.startsWith('mk:desk:')?i.customId.split(':')[2]:null;
  if(!i.inGuild() || i.guildId!==guildId || (!desk && !i.isChatInputCommand() && !(i.isButton()&&i.customId.startsWith('mk:'))))return;
  if((i.isButton()&&i.customId.startsWith('mk:ballot:'))||(i.isChatInputCommand()&&i.commandName==='ballot'))return handleBallot(i);
  const name=desk??(i.isButton()?i.customId.slice(3):i.commandName);
  const cfg=store.get(i.guildId);
  if(i.isButton()&&name.startsWith('signup:')){
    await i.deferReply({flags:MessageFlags.Ephemeral});
    const [,id,action]=name.split(':');
    try{
      const message=await queueInteraction(i.guildId,()=>lock(i.guildId,async()=>{
        const town=store.get(i.guildId);
        const join=action==='join';
        const next=await signupWithRole(i.guild,town,id,i.user,join,town&&isStoryteller(i.member,town),value=>store.set(i.guildId,value));
        if(next.lobby.players.length!==town.lobby.players.length)
          log.info('LOBI',join?'Pemain bergabung':'Pemain keluar',{peserta:next.lobby.players.length});
        return (join?'Kamu terdaftar.':'Kamu tidak terdaftar.')+' Total peserta: '+next.lobby.players.length;
      }));
      await i.editReply(message);
    }catch(err){log.warn('LOBI','Pendaftaran gagal',err);await i.editReply('Gagal: '+errorLabel(err));}
    return;
  }
  if(name==='setup'?!i.memberPermissions?.has(P.ManageGuild):name==='roles'?!canReadRoles(i,cfg):!permitted(i,cfg)){
    const content=name==='roles'?'Referensi role tersedia untuk peserta dan Storyteller.':
      'Hanya Storyteller atau pengelola server yang dapat menjalankan ini.';
    await i.reply({content,flags:MessageFlags.Ephemeral});return;
  }
  if(desk&&i.isButton()){
    try{checkPanel(i,cfg);}
    catch(err){return i.reply({content:err.message,flags:MessageFlags.Ephemeral});}
    if(desk==='traveller'&&travellersFor(cfg.script).length>25)
      return i.reply({content:'Gunakan /firstnight traveller untuk mencari Traveller.',flags:MessageFlags.Ephemeral});
    if(['pick','deal'].includes(desk)&&(!byScript(cfg.script).some(r=>r.selectable)||byScript(cfg.script).filter(r=>r.selectable).length>25))
      return i.reply({content:'Gunakan /firstnight pick untuk membagi karakter script ini.',flags:MessageFlags.Ephemeral});
    const modal=storytellerForm(cfg,desk,i.customId)??panelModal(desk,i.customId,cfg);
    if(modal)return i.showModal(modal);
  }
  if(desk&&['nominate','lockvote','cancelvote','result','end'].includes(desk))
    return handleBallot(i,({lockvote:'close',cancelvote:'cancel'})[desk]??desk);
  // Aksi panel biasanya memperbarui pesan yang sama. Aksi seperti preview dan Grimoire membuka balasan privat sendiri.
  const update=desk&&!['notes','preview','players','settings','suggest','role-guide','table-rules','reminder'].includes(desk);
  if(update)await i.deferUpdate();
  else await i.deferReply({flags:MessageFlags.Ephemeral});
  try {
    if(name==='testdm'){
      const key=i.options.getString('role')??'fortune-teller';
      try{await startDemo(i.user,key);}
      catch(err){
        if(err.code!==50007)throw err;
        log.warn('DM','DM simulasi gagal',err);
        return i.editReply('DM tertutup. Izinkan DM dari anggota server lalu coba /testdm lagi.');
      }
      log.info('DM','Simulasi terkirim');
      return i.editReply('Simulasi '+findRole(key).name+' terkirim ke DM kamu saja. Tombol berlaku 15 menit atau sampai tes berikutnya.');
    }
    if(name==='panel'||desk==='refresh'){
      if(!cfg)throw new Error('Jalankan /setup dahulu.');
      await i.editReply(renderPanel(i));return;
    }
    if(name==='web'){
      if(!cfg)throw Error('Jalankan /setup dahulu.');
      if(!dashboard)throw Error('Dashboard lokal belum aktif. Periksa log bot.');
      return i.editReply('Buka tautan ini di browser pada komputer yang menjalankan bot. Tautan berlaku 5 menit dan hanya bisa dipakai sekali.\n<'+dashboard.link(i.user.id)+
        '>\nJika klik tautan bermasalah, buka <'+dashboard.origin+'/> lalu tempel tautan lengkap dari baris di atas.');
    }
    // Ambil data terbaru setelah mendapatkan lock agar perubahan memakai kondisi server saat ini.
    const result=await lock(i.guildId,async()=>{
      const cfg=store.get(i.guildId);
      if(desk){
        checkPanel(i,cfg);
        if(assistantActions.has(desk))return runAssistant(i,cfg,desk);
        if(['open','close'].includes(desk))return manageLobby(i,cfg,desk);
        if(desk==='script')return changeScript(i,cfg,i.fields.getStringSelectValues('script')[0]);
        if(desk==='fabled'){
          const values=i.fields.getStringSelectValues('fabled');
          if(values.includes('none')&&values.length>1)throw Error('Pilih Nonaktif saja untuk menghapus Fabled.');
          const fabled=values.filter(id=>id!=='none');
          if(fabled.some(id=>findRole(id).type!=='Fabled'))throw Error('Fabled tidak dikenal.');
          store.set(i.guildId,{...cfg,fabled});
          return fabled.map(id=>findRole(id).name+' — '+findRole(id).summary).join('\n')||'Semua Fabled dinonaktifkan.';
        }
        if(['pick','traveller','lunatic','configure','draw','preview','replay','reset'].includes(desk))return firstNight(i,cfg,'firstnight',desk);
        if(desk==='players'){
          const ids=Object.keys(cfg.firstNight?.entries??{});
          return [lobbySummary(cfg.lobby),'Roster ('+ids.length+'): '+ids.map(id=>'<@'+id+'>').join(', ')].join('\n');
        }
        if(desk==='settings')return 'Channel publik: '+(cfg.publicChannel?'<#'+cfg.publicChannel+'>':'mengikuti channel perintah')+' · /publicchannel\nTown Square <#'+cfg.square+'> · Night <#'+cfg.nightCategory+'>\nStoryteller '+(cfg.storytellerRole?'<@&'+cfg.storytellerRole+'>':'Manage Server')+
          '\nRole peserta '+(cfg.playerRole?'<@&'+cfg.playerRole+'>':'belum diatur')+' · /playerrole\nPengaturan First Night: /firstnight configure dan /firstnight draw.';
        if(desk==='status'){
          if(cfg.voting?.active)throw Error('Tutup voting dahulu.');
          const id=i.fields.getSelectedUsers('player',true).first().id;
          const dead=i.fields.getStringSelectValues('life')[0]==='dead';
          const night=structuredClone(cfg.firstNight??freshNight());
          setCondition(night,id,'dead',dead);
          store.set(i.guildId,{...cfg,firstNight:night});
          return '<@'+id+'> ditandai '+(dead?'mati':'hidup')+'.';
        }
      }
      if(name==='setup')return setup(i);
      if(name==='roles')return roleReference(i,cfg);
      if(name==='script')return manageScript(i,cfg);
      if(name==='publicchannel')return configurePublic(i,cfg,i.options.getChannel('channel',true).id);
      if(name==='playerrole')return configurePlayerRole(i,cfg);
      await getTown(i.guild,cfg);
      if(name==='lobby')return manageLobby(i,cfg);
      if(name==='suggest'){
        await ensurePlayerRole(i.guild,cfg);
        const players=await detectPlayers([...i.guild.voiceStates.cache.values()],cfg,i.user.id,m=>isStoryteller(m,cfg),id=>i.guild.members.fetch({user:id,force:true}));
        if(players.length<5||players.length>15)return 'Pemain Daytime terdeteksi: '+players.length+' (sesuai filter peserta). Advisor mendukung 5–15 pemain. '+players.slice(0,20).map(id=>'<@'+id+'>').join(', ')+(players.length>20?' …':'');
        const options=desk?{difficulty:'balanced',baron:false}:{difficulty:i.options.getString('difficulty')??'balanced',baron:i.options.getBoolean('baron')??false};
        if(scriptKey(cfg.script)==='custom'){
          const {lineup,bluffs}=suggestScript(cfg.script,players.length,options.baron);
          return privateChunks(i,[
            '**'+cfg.script.name+' · Lineup awal untuk '+players.length+' pemain**',
            ...['Townsfolk','Outsider','Minion','Demon'].map(type=>'**'+type+'**: '+(lineup.filter(r=>r.type===type).map(r=>r.name).join(', ')||'—')),
            '**Bluffs**: '+(bluffs.map(r=>r.name).join(', ')||'—'),
            'Periksa jinx, pengubah setup dan Evil Call sebelum membagi role. Opsi difficulty berlaku untuk Trouble Brewing.',
          ]);
        }
        if(scriptKey(cfg.script)!=='tb'){
          if(options.baron||options.difficulty!=='balanced')throw Error('Baron dan tingkat kesulitan khusus Trouble Brewing.');
          return editionSuggestion(players,cfg.script);
        }
        return formatSuggestion(players,options,recommend(players.length,options));
      }
      if(name==='notes')return storyNotes(i,cfg);
      if(name==='firstnight' || name.startsWith('fn-send:')) return firstNight(i,cfg,name);
      if(name==='status') return 'Channel publik: '+(cfg.publicChannel?'<#'+cfg.publicChannel+'>':'mengikuti channel perintah')+'\nScript: '+scriptName(cfg.script)+'\nTown Square: <#'+cfg.square+'>\nNight: <#'+cfg.nightCategory+'>\nPhase: '+cfg.phase+'\nPeserta: '+(cfg.lobby?lobbySummary(cfg.lobby):cfg.playerRole?'<@&'+cfg.playerRole+'>':'belum diatur (mode lama)')+'\nRole otomatis saat Join: '+(cfg.autoPlayerRole?'aktif':'nonaktif')+'\nCottage tercatat: '+Object.keys(cfg.cottages).length+'\nTimer: '+(timers.has(i.guildId)?'aktif':'tidak aktif');
      if(name==='stoptimer'){cancelTimer(i.guildId);return 'Timer dihentikan.';}
      if(name==='timer'){
        if(cfg.phase!=='day') throw new Error('Timer diskusi hanya tersedia pada fase Day; jalankan /day dulu.');
        const minutes=desk?Number(i.fields.getTextInputValue('minutes')):i.options.getInteger('minutes',true);
        if(!Number.isInteger(minutes)||minutes<1||minutes>30)throw Error('Masukkan 1–30 menit.');
        cancelTimer(i.guildId);
        const timer=scheduleTimer(minutes,async(seconds,active)=>{
          try{
            const channel=await publicDestination(i,store.get(i.guildId));
            if(active()){
              await channel.send(timerCard(timeLabel(seconds)));
              log.info('TIMER','Pengingat terkirim',{sisaDetik:seconds});
            }
          }catch(err){log.error('TIMER','Pengingat gagal dikirim',err);}
        },async()=>{
          timers.delete(i.guildId);
          log.info('TIMER','Waktu diskusi habis');
          let content;
          try {
            const res=await lock(i.guildId,()=>transition(i.guild,store.get(i.guildId),i.user.id,'vote'));
            content='Diskusi selesai. '+res.summary;
          }catch(err){
            log.error('TIMER','Gagal mengumpulkan pemain',err);
            content='Timer selesai tetapi perpindahan gagal. Storyteller dapat mencoba /vote.';
          }
          try{
            const channel=await publicDestination(i,store.get(i.guildId));
            await channel.send(card('🔔  Kembali ke Town Square',content,'day','Akhir diskusi'));
          }catch(err){log.error('TIMER','Pengumuman akhir diskusi gagal',err);}
        });
        timers.set(i.guildId,timer);
        log.info('TIMER','Diskusi dimulai',{menit:minutes});
        return 'Timer diskusi '+minutes+' menit aktif. Pengingat saat tersisa '+reminderSeconds(minutes).map(timeLabel).join(' dan ')+'.';
      }
      if(['night','day','vote'].includes(name)){
        if(name==='vote')cancelTimer(i.guildId);
        const r=await transition(i.guild,cfg,i.user.id,name);
        return r.summary+(r.details?'\n'+r.details:'');
      }
      throw new Error('Command tidak dikenal.');
    });
    if(update)return panelReply(i,result);
    if(result!==null)await i.editReply({content:result,allowedMentions:{parse:[]}});
  }catch(err){
    const secret=['suggest','firstnight','notes'].includes(name)||name.startsWith('fn-send:');
    const area=secret?'PRIVAT':update?'PANEL':'PERINTAH';
    if(err instanceof TypeError||err instanceof ReferenceError||err?.status>=500)
      log.error(area,'Kesalahan saat memproses interaksi',err);
    else log.warn(area,'Aksi gagal. Periksa respons privat di Discord',err);
    const details=(secret||update)&&err instanceof DiscordAPIError?'Permintaan Discord gagal.':errorLabel(err);
    if(update)return panelReply(i,'Gagal: '+details.slice(0,1200));
    await i.editReply({content:'Gagal: '+details.slice(0,1600),allowedMentions:{parse:[]}});
  }
}
client.on(Events.InteractionCreate,i=>handleInteraction(i).catch(err=>{
  log.error('DISCORD','Interaksi gagal diproses',err);
}));
client.on(Events.ShardDisconnect,event=>log.warn('GATEWAY','Koneksi terputus',event));
client.on(Events.ShardReconnecting,()=>log.info('GATEWAY','Menyambung ulang'));
client.on(Events.ShardResume,()=>log.info('GATEWAY','Koneksi pulih'));
client.on(Events.Error,err=>log.error('GATEWAY','Kesalahan koneksi',err));
log.banner();
log.info('BOT','Menghubungkan ke Discord…');
client.login(token).catch(err=>{log.error('BOT','Login gagal',err);process.exitCode=1;});
