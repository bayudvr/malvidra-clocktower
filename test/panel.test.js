import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {Client,Events,ChannelType,MessageFlags,PermissionsBitField} from 'discord.js';
import {panel,panelModal} from '../src/panel.js';

const buttons=view=>view.components.flatMap(row=>row.toJSON().components);
test('panel respects component limits and phase controls',()=>{
  const config={gameId:'x'.repeat(36),lobby:{players:['a']},phase:'day'};
  for(const cfg of [config,{...config,phase:'night'},{...config,voting:{active:{id:'b'.repeat(36)}}}]){
    const view=panel(cfg,null,'chat');
    assert.ok(view.components.length<=5);
    for(const b of buttons(view)){
      assert.ok(b.custom_id.length<=100);
      panelModal(b.custom_id.split(':')[2],b.custom_id)?.toJSON();
    }
    const actions=buttons(view).map(b=>b.custom_id.split(':')[2]);
    assert.equal(actions.includes('timer'),cfg.phase==='day'&&!cfg.voting);
    assert.equal(actions.includes('lockvote'),!!cfg.voting);
  }
});

test('offline panel interactions, public voting and reset protection',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'clocktower-'));
  const file=join(dir,'town.json');
  const town={square:'square',dayCategory:'rooms',nightCategory:'cottages',phase:'day',cottages:{}};
  writeFileSync(file,JSON.stringify({guild:town}));
  const read=()=>JSON.parse(readFileSync(file)).guild;
  const old={...process.env};
  Object.assign(process.env,{DISCORD_GUILD_ID:'guild',DISCORD_TOKEN:'offline',DATA_FILE:file});
  let bot,view,modal,feedback;
  t.mock.method(Client.prototype,'login',async function(){bot=this;});
  t.after(()=>{for(const key of ['DISCORD_GUILD_ID','DISCORD_TOKEN','DATA_FILE']){
    if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];
  }rmSync(dir,{recursive:true});});
  await import('../src/index.js');
  const dispatch=bot.listeners(Events.InteractionCreate)[0];
  const posts=[],dms=[],controlPosts=[],cottagePosts=[];
  let canSend=true;
  const publicChat={id:'public',guildId:'guild',type:ChannelType.GuildText,
    permissionsFor:()=>({has:()=>canSend}),send:async msg=>{posts.push(msg);return {id:'post'};},
    messages:{fetch:async()=>({edit:async()=>{}})}};
  const channel={id:'chat',isTextBased:()=>true,send:async msg=>{controlPosts.push(msg);return {id:'post'};},
    messages:{fetch:async()=>({edit:async()=>{}})}};
  const guild={id:'guild',channels:{fetch:async id=>id==='public'?publicChat:id==='chat'?channel:id==='square'?
    {id,parentId:'rooms',type:ChannelType.GuildVoice}:{type:ChannelType.GuildCategory}},
    members:{fetch:async({user})=>({id:user,user:{id:user},send:async msg=>dms.push({user,msg})}),fetchMe:async()=>({id:'bot'})},voiceStates:{cache:new Map()}};
  const base={guildId:'guild',guild,channel,channelId:'chat',user:{id:'host'},memberPermissions:{has:()=>true},
    isAutocomplete:()=>false,inGuild:()=>true,isButton:()=>false,isModalSubmit:()=>false,isChatInputCommand:()=>true,
    deferReply:async opts=>assert.equal(opts.flags,MessageFlags.Ephemeral),deferUpdate:async()=>{},
    editReply:async msg=>{view=msg;},showModal:async form=>{modal=form.toJSON();},
    followUp:async msg=>{assert.equal(msg.flags,MessageFlags.Ephemeral);feedback=msg.content;}};
  const click=async(action,values)=>{
    const id=buttons(view).find(b=>b.custom_id.split(':')[2]===action&&!b.disabled)?.custom_id;
    assert.ok(id,action);
    const event={...base,customId:id,isChatInputCommand:()=>false,isButton:()=>true};
    await dispatch(event);
    if(!values)return;
    assert.equal(modal.custom_id,id);
    const submit={...event,isButton:()=>false,isModalSubmit:()=>true,fields:{
      getSelectedChannels:key=>({first:()=>({id:values[key]})}),
      getSelectedUsers:key=>({first:()=>values[key]?{id:values[key]}:undefined}),getStringSelectValues:key=>[values[key]].flat(),getTextInputValue:key=>values[key]??''}};
    await dispatch(submit);
    return submit;
  };
  await dispatch({...base,commandName:'panel'});
  assert.match(view.content,/<#chat>/);
  await click('tools');
  await click('public',{channel:'public'});
  assert.match(view.content,/<#public>/);
  canSend=false;
  await click('announce',{message:'morning'});
  assert.match(feedback,/Send Messages/);
  assert.equal(controlPosts.length,0);
  canSend=true;
  await click('refresh');
  await click('script',{script:'bmr'});
  await click('fabled',{fabled:'angel'});
  assert.match(view.content,/Bad Moon Rising · Fabled: Angel/);
  await click('lunatic',{player:'a',role:'po'});
  assert.equal(read().firstNight.entries.a.actualRole,'Lunatic');
  await click('traveller',{player:'b',role:'judge',alignment:'evil'});
  assert.equal(read().firstNight.entries.b.alignment,'evil');
  await click('reset',{confirm:'RESET'});
  assert.match(view.content,/Trouble Brewing · Fabled: —/);
  const scriptData=t.mock.method(globalThis,'fetch',async url=>({ok:true,json:async()=>url.endsWith('roles.json')?
    [{id:'fortuneteller',name:'Fortune Teller',team:'townsfolk',ability:'Test ability.',firstNight:1}]:
    {firstNight:['fortuneteller'],otherNight:[]}}));
  const link='https://script.bloodontheclocktower.com/?script='+encodeURIComponent(gzipSync(JSON.stringify([
    {id:'_meta',name:'Test Script'},'fortuneteller',
  ])).toString('base64'));
  await dispatch({...base,commandName:'script',options:{getSubcommand:()=> 'import',getString:()=>link}});
  scriptData.mock.restore();
  assert.equal(read().script.name,'Test Script');
  await dispatch({...base,commandName:'roles',memberPermissions:{has:()=>false},
    options:{getSubcommand:()=> 'list',getString:()=>null}});
  assert.match(view.content,/Test Script[\s\S]*Fortune Teller/);
  await dispatch({...base,commandName:'firstnight',options:{
    getSubcommand:()=> 'pick',getUser:()=>({id:'a'}),getString:key=>key==='role'?'fortune-teller':null,
  }});
  assert.equal(read().firstNight.entries.a.roleKey,'fortune-teller');
  await dispatch({...base,commandName:'script',options:{getSubcommand:()=> 'night',getString:()=> 'firstNight'}});
  assert.match(view.content,/Fortune Teller.*<@a>/);
  await dispatch({...base,commandName:'panel'});
  await click('reset',{confirm:'RESET'});
  assert.equal(read().script.name,'Test Script');
  await dispatch({...base,commandName:'script',options:{getSubcommand:()=> 'trouble-brewing'}});
  await dispatch({...base,commandName:'panel'});
  await click('open');
  const signup=posts[0].components[0].toJSON().components[0].custom_id;
  for(const id of ['a','b','c','d','e'])await dispatch({...base,user:{id},customId:signup,isButton:()=>true,
    isChatInputCommand:()=>false,editReply:async()=>{},memberPermissions:{has:()=>false}});
  await click('refresh');
  await click('close');
  await click('tools');
  await click('deal',{roles:['imp','poisoner','chef','monk','empath']});
  assert.equal(dms.length,0);
  await click('dm',{player:'a',text:'private clue'});
  assert.equal(dms[0].user,'a');
  assert.equal(dms[0].msg.embeds[0].description,'private clue');
  await click('refresh');
  assert.match(view.content,/Hidup 5/);
  await click('tools');
  await click('role-guide',{player:'a',operation:'show'});
  assert.match(view.content,/Waktu:/);
  await dispatch({...base,commandName:'panel'});
  const dashboard=view;
  await click('notes');
  const menu=view.components[0].toJSON().components[0];
  assert.ok(menu.options.some(o=>o.value==='washerwoman'));
  const tokenEvent={...base,isChatInputCommand:()=>false,isStringSelectMenu:()=>true,customId:menu.custom_id,values:['washerwoman']};
  await dispatch(tokenEvent);
  const marker={...base,isChatInputCommand:()=>false,isModalSubmit:()=>true,customId:modal.custom_id,
    fields:{getSelectedUsers:()=>({first:()=>({id:'b'})}),getStringSelectValues:key=>[key==='token'?'Wrong':'add']}};
  await dispatch(marker);
  assert.match(view.content,/Washerwoman · Wrong/);
  assert.deepEqual(read().firstNight.reminders['washerwoman|Wrong'],['b']);
  assert.equal(dms.length,1);
  await dispatch({...marker,fields:{...marker.fields,getStringSelectValues:key=>[key==='token'?'Wrong':'remove']}});
  assert.doesNotMatch(view.content,/Washerwoman · Wrong/);
  view=dashboard;
  Object.defineProperty(bot,'user',{value:{id:'bot'}});
  const square={id:'square',type:ChannelType.GuildVoice,parentId:'rooms',permissionsFor:()=>({has:()=>true})};
  const rooms=new Map([['square',square]]);
  const fetchChannel=guild.channels.fetch;
  guild.channels.cache=rooms;
  guild.channels.fetch=async id=>rooms.get(id)??fetchChannel(id);
  guild.channels.create=async options=>{
    const id='voice-'+rooms.size;
    const permissionOverwrites={cache:new Map(),set:async overwrites=>{
      permissionOverwrites.cache=new Map(overwrites.map(o=>[o.id,{...o,
        allow:new PermissionsBitField(o.allow??[]),deny:new PermissionsBitField(o.deny??[])}]));
    }};
    await permissionOverwrites.set(options.permissionOverwrites);
    const cottage={...square,id,parentId:options.parent,members:new Map(),permissionOverwrites,
      send:async msg=>cottagePosts.push({id,msg}),
      delete:async()=>rooms.delete(id)};
    rooms.set(id,cottage);
    return cottage;
  };
  for(const id of read().lobby.players){
    guild.voiceStates.cache.set(id,{id,channelId:square.id,channel:square,member:{user:{id}},
      async setChannel(target){this.channelId=target;this.channel=rooms.get(target);}});
  }
  await click('night');
  const created=read().cottages;
  assert.equal(Object.keys(created).length,5);
  assert.equal(rooms.size,6);
  for(const [id,state] of guild.voiceStates.cache)assert.equal(state.channelId,created[id]);
  assert.match(view.content,/Night 1/);
  const confirmFirstNight=async route=>{
    await click('preview');
    const id=buttons(view).find(b=>b.custom_id.endsWith(':'+route))?.custom_id;
    assert.ok(id);
    await dispatch({...base,isChatInputCommand:()=>false,isButton:()=>true,customId:id});
    assert.equal(read().firstNight.deliveryRoute,route);
    assert.equal(Object.keys(read().firstNight.sent).length,5);
    await dispatch({...base,commandName:'panel'});
  };
  await confirmFirstNight('cottage');
  assert.equal(cottagePosts.length,5);
  for(const [id,entry] of Object.entries(read().firstNight.entries)){
    const message=cottagePosts.find(post=>post.id===created[id]).msg;
    assert.ok(message.content.includes('Role: '+entry.role));
    assert.match(message.content,/Good dan Evil/);
    assert.deepEqual(message.allowedMentions,{parse:[]});
  }
  assert.equal(dms.length,1);
  await click('tools');
  await click('skip');
  await click('done');
  await click('back');
  assert.deepEqual(read().nightLog,{minioninfo:'skip'});
  await click('done');
  await click('request');
  const request=read().nightRequest;
  assert.equal(request.key,'poisoner');
  assert.equal(dms.at(-1).user,request.recipient);
  let dmForm,confirmed;
  const dmEvent={inGuild:()=>false,isButton:()=>true,isModalSubmit:()=>false,isAutocomplete:()=>false,
    user:{id:request.recipient},customId:dms.at(-1).msg.components[0].toJSON().components[0].custom_id,
    showModal:async form=>{dmForm=form.toJSON();}};
  await dispatch(dmEvent);
  await dispatch({...dmEvent,isButton:()=>false,isModalSubmit:()=>true,customId:dmForm.custom_id,
    fields:{getStringSelectValues:()=>['c']},deferUpdate:async()=>{},editReply:async v=>{confirmed=v;}});
  assert.match(confirmed.embeds[0].title,/terkirim/);
  assert.match(view.content,/Jawaban .*<@c>/);
  await click('ack');
  assert.equal(dms.at(-1).user,request.recipient);
  assert.equal(read().nightRequest,undefined);
  await click('done');
  await click('number',{number:'2'});
  assert.equal(dms.at(-1).msg.embeds[0].description,'Jumlah pasangan: **2**');
  await click('refresh');
  await click('day');
  assert.equal(read().nightLog,undefined);
  for(const state of guild.voiceStates.cache.values())assert.equal(state.channelId,'square');
  assert.match(view.content,/Day 1/);
  await click('timer',{minutes:'3'});
  await click('stoptimer');
  await click('nominate',{nominator:'a',nominee:'b'});
  assert.equal(read().voting.active.nominee,'b');
  assert.equal(read().voting.active.channelId,'public');
  assert.doesNotMatch(posts[1].embeds[0].description,/Chef/);
  await click('lockvote');
  await click('end');
  assert.match(posts.at(-1).embeds[0].description,/Nominasi hari ini ditutup/);
  let expire;
  const timeout=t.mock.method(globalThis,'setTimeout',fn=>{expire=fn;return 1;});
  await click('timer',{minutes:'1'});
  timeout.mock.restore();
  await expire();
  assert.match(posts.at(-1).embeds[0].description,/Diskusi selesai/);
  await click('tools');
  await click('announce',{message:'morning'});
  await click('death',{player:'c',cause:'survived'});
  assert.match(posts.at(-1).embeds[0].description,/<@c> dieksekusi tetapi selamat/);
  assert.ok(!read().firstNight.notes?.c?.conditions?.dead);
  await click('death',{player:'b',cause:'executed'});
  assert.match(posts.at(-1).embeds[0].description,/<@b> dieksekusi dan mati/);
  assert.doesNotMatch(JSON.stringify(posts),/private clue|Poisoner|Chef/);
  await click('refresh');
  assert.match(view.content,/Mati 1/);
  const oldLobby=read().lobby;
  await click('replay',{confirm:'REPLAY'});
  assert.deepEqual(read().lobby.players,oldLobby.players);
  assert.deepEqual(read().cottages,created);

  assert.notEqual(read().lobby.id,oldLobby.id);
  assert.equal(read().firstNight,undefined);
  assert.equal(read().voting,undefined);
  await click('tools');
  await click('deal',{roles:['imp','poisoner','chef','monk','empath']});
  assert.equal(Object.keys(read().firstNight.entries).length,5);
  await click('refresh');
  await click('night');
  assert.equal(rooms.size,6);
  assert.deepEqual(read().cottages,created);
  const dmCount=dms.length;
  await confirmFirstNight('dm');
  assert.equal(dms.length,dmCount+5);
  assert.equal(cottagePosts.length,5);
  await click('tools');
  const [id,original]=Object.entries(read().firstNight.entries).find(([,entry])=>entry.roleKey==='poisoner');
  const initialPlan=read().firstNight.plan;
  await click('character',{player:id,role:'Spy'});
  assert.match(feedback,/sekarang \*\*Spy\*\*/);
  assert.equal(read().firstNight.activeCharacters[id].roleKey,'spy');
  assert.deepEqual(read().firstNight.entries[id],original);
  assert.deepEqual(read().firstNight.plan,initialPlan);
  await click('effects',{player:id,effect:'poisoned',operation:'apply',source:'Testing',expiry:'dawn'});
  await click('effects',{player:id,effect:'poisoned',operation:'apply',source:'Second source',expiry:'manual'});
  assert.equal(read().firstNight.notes[id].conditions.poisoned.sources.length,2);
  const assistantView=view;
  await click('reminder',{player:id,operation:'apply',label:'Resolve choice',source:'Testing',expiry:'dawn'});
  assert.match(view.content,/Resolve choice · Testing · fajar berikutnya/);
  view=assistantView;
  await click('tools');
  await click('reminder',{operation:'apply',label:'Review win condition',source:'Testing',expiry:'manual'});
  assert.match(view.content,/Reminder meja/);
  view=assistantView;
  await click('tools');
  assert.equal(dms.length,dmCount+5);
  await click('refresh');
  await click('day');
  assert.equal(read().firstNight.notes[id].conditions.poisoned.source,'Second source');
  assert.equal(read().firstNight.customReminders[id],undefined);
  assert.equal(read().firstNight.customReminders.table[0].label,'Review win condition');
  await click('reset',{confirm:'NO'});
  assert.equal(rooms.size,6);
  guild.voiceStates.cache.set('host',{channelId:created.a});
  await click('reset',{confirm:'RESET'});
  assert.match(feedback,/Kosongkan cottage/);
  assert.equal(rooms.size,6);
  guild.voiceStates.cache.delete('host');
  assert.ok(read().lobby);
  const stale=await click('reset',{confirm:'RESET'});
  assert.equal(read().lobby,undefined);
  assert.deepEqual(read().cottages,{});
  assert.deepEqual([...rooms.keys()],['square']);
  await click('open');
  await dispatch(stale);
  assert.match(feedback,/berubah/);
  assert.ok(read().lobby);
  assert.equal(read().publicChannel,'public');
  assert.deepEqual(controlPosts,[]);
});
