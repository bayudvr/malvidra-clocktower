import { Client, GatewayIntentBits, Events, SlashCommandBuilder, ChannelType,
  PermissionFlagsBits as P, OverwriteType, MessageFlags, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, DiscordAPIError } from 'discord.js';
import { openStore, partitionMembers, eachSafe, serialByGuild } from './core.js';

const {DISCORD_TOKEN:token, DISCORD_GUILD_ID:guildId}=process.env;
if (!token || !guildId) throw new Error('Isi DISCORD_TOKEN dan DISCORD_GUILD_ID di .env.');
const store=openStore(process.env.DATA_FILE || './data/towns.json');
const lock=serialByGuild();
const timers=new Map();
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildVoiceStates]});
const command=(name,description)=>new SlashCommandBuilder().setName(name).setDescription(description);
const commands=[
  command('setup','Hubungkan Town Square dan buat area cottage privat.')
    .setDefaultMemberPermissions(P.ManageGuild)
    .addChannelOption(o=>o.setName('town-square').setDescription('Voice channel utama dalam kategori Daytime').addChannelTypes(ChannelType.GuildVoice).setRequired(true))
    .addRoleOption(o=>o.setName('storyteller').setDescription('Role Storyteller yang boleh mengontrol bot'))
    .addChannelOption(o=>o.setName('night-category').setDescription('Kategori Night yang sudah ada (opsional)').addChannelTypes(ChannelType.GuildCategory)),
  command('panel','Buka panel kontrol Storyteller'),
  command('night','Pisahkan pemain ke cottage privat'),
  command('day','Kembalikan pemain ke Town Square'),
  command('vote','Kumpulkan pemain dari ruang diskusi'),
  command('timer','Mulai timer diskusi dan kumpulkan pemain setelah selesai')
    .addIntegerOption(o=>o.setName('minutes').setDescription('Durasi menit').setRequired(true).setMinValue(1).setMaxValue(30)),
  command('stoptimer','Batalkan timer diskusi'),
  command('status','Cek konfigurasi, voice channel, dan timer')
].map(x=>x.toJSON());

function permitted(i,cfg) {
  return i.memberPermissions?.has(P.ManageGuild) || (cfg?.storytellerRole && i.member?.roles?.cache?.has(cfg.storytellerRole));
}
function isStoryteller(member,cfg) {
  return Boolean(cfg.storytellerRole && member.roles.cache.has(cfg.storytellerRole));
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
    new ButtonBuilder().setCustomId('mk:vote').setLabel('Vote').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('mk:stoptimer').setLabel('Stop timer').setStyle(ButtonStyle.Danger)
  )];
}
function privateOverwrites(guild,cfg,userId,controllerId) {
  const allow=[P.ViewChannel,P.Connect,P.Speak];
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
  const existing=i.options.getChannel('night-category');
  if(existing?.id===square.parentId) throw new Error('Kategori Night dan Day harus berbeda.');
  const me=await guild.members.fetchMe();
  for(const permission of [P.ManageChannels,P.ManageRoles,P.MoveMembers,P.ViewChannel,P.Connect]) {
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
  const cfg={square:square.id,dayCategory:square.parentId,nightCategory:night.id,storytellerRole:role?.id??null,cottages:{},phase:'day'};
  store.set(guild.id,cfg);
  return 'Town siap. Town Square: <#'+square.id+'>. Cottage akan dibuat otomatis saat /night. Gunakan /panel.';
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
async function transition(guild,cfg,controller,mode) {
  const {square}=await getTown(guild,cfg);
  if(mode!=='vote') cancelTimer(guild.id);
  const states=[...guild.voiceStates.cache.values()];
  const targets=partitionMembers(states,cfg,controller,m=>isStoryteller(m,cfg),mode);
  if(mode==='night' && targets.length>30) throw new Error('Maksimal 30 pemain per transisi.');
  const bot=await guild.members.fetchMe();
  const result=await eachSafe(targets,async s=>{
    const latest=guild.voiceStates.cache.get(s.id);
    if(!latest?.channelId || latest.channelId!==s.channelId) throw new Error('Voice state berubah; coba ulang.');
    if(!s.channel?.permissionsFor(bot)?.has(P.MoveMembers)) throw new Error('Bot tidak memiliki Move Members di channel asal.');
    const target=mode==='night'?await cottageFor(guild,cfg,s,controller):square;
    if(!target.permissionsFor(bot)?.has([P.ViewChannel,P.Connect,P.MoveMembers])) throw new Error('Permission bot tidak cukup di tujuan.');
    await latest.setChannel(target.id,'MALVIDRA Clocktower Observer '+mode);
  });
  if(mode==='night' || mode==='day') {cfg.phase=result.failed.length?'partial-'+mode:mode;store.set(guild.id,cfg);}
  for(const f of result.failed) console.error('[move]',mode,f.item.id,errorLabel(f.error));
  return {summary:mode.toUpperCase()+': '+result.ok.length+' berhasil, '+result.failed.length+' gagal. (Pemain target '+targets.length+')',
    details:result.failed.map(f=>f.item.member.displayName+': '+errorLabel(f.error)).join('\n').slice(0,1400)};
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
  if(!i.inGuild() || i.guildId!==guildId || (!i.isChatInputCommand() && !(i.isButton()&&i.customId.startsWith('mk:'))))return;
  const name=i.isButton()?i.customId.slice(3):i.commandName;
  const cfg=store.get(i.guildId);
  if(name==='setup'?!i.memberPermissions?.has(P.ManageGuild):!permitted(i,cfg)){
    await i.reply({content:'Hanya Storyteller atau pengelola server yang dapat menjalankan ini.',flags:MessageFlags.Ephemeral});return;
  }
  await i.deferReply({flags:MessageFlags.Ephemeral});
  try {
    if(name==='panel') {if(!cfg)throw new Error('Jalankan /setup dahulu.');await i.editReply({content:'Clocktower Observer — Storyteller controls',components:panel()});return;}
    const result=await lock(i.guildId,async()=>{
      const cfg=store.get(i.guildId);
      if(name==='setup')return setup(i);
      await getTown(i.guild,cfg);
      if(name==='status') return 'Town Square: <#'+cfg.square+'>\nNight: <#'+cfg.nightCategory+'>\nPhase: '+cfg.phase+'\nCottage tercatat: '+Object.keys(cfg.cottages).length+'\nTimer: '+(timers.has(i.guildId)?'aktif':'tidak aktif');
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
    await i.editReply({content:result,allowedMentions:{parse:[]}});
  }catch(err){console.error('[command]',name,errorLabel(err));await i.editReply({content:'Gagal: '+errorLabel(err).slice(0,1600),allowedMentions:{parse:[]}});}
});
client.on(Events.Error,e=>console.error('Gateway:',errorLabel(e)));
client.login(token).catch(e=>{console.error('Login gagal:',errorLabel(e));process.exitCode=1;});
