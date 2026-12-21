import test from 'node:test';
import assert from 'node:assert/strict';
import {PermissionFlagsBits as P,PermissionsBitField} from 'discord.js';
import {openLobby,replayGame,resetGame} from '../src/lobby.js';
import {authorizePlayerRole,signupWithRole,clearGrantedRoles} from '../src/player-role.js';
import {reminderSeconds,scheduleTimer,timeLabel} from '../src/timer.js';
import {identity,promptCard,replyCard,noticeCard} from '../src/messages.js';
import {catalogue,catalogEntry,lunaticEntry} from '../src/catalog.js';
import {announcements} from '../src/assistant.js';

test('reminders fire in order, merge coincident milestones and cancel cleanly',async t=>{
  assert.deepEqual(reminderSeconds(1),[6]);
  assert.deepEqual(reminderSeconds(5),[60,30]);
  assert.deepEqual(reminderSeconds(10),[60]);
  assert.deepEqual(reminderSeconds(15),[90,60]);
  assert.equal(timeLabel(90),'1 menit 30 detik');
  t.mock.timers.enable({apis:['setTimeout','Date']});
  const calls=[];
  const start=()=>scheduleTimer(5,s=>calls.push(s),()=>calls.push('end'));
  const timer=start();
  t.mock.timers.tick(240000);
  assert.deepEqual(calls,[60]);
  timer.cancel();
  t.mock.timers.tick(60000);
  assert.deepEqual(calls,[60]);
  start();
  t.mock.timers.tick(240000);
  t.mock.timers.tick(30000);
  t.mock.timers.tick(30000);
  assert.deepEqual(calls,[60,60,30,'end']);
});

test('bot grants only approved roles, keeps ownership over replay and preserves preexisting roles',async()=>{
  const role={id:'player',editable:true,permissions:new PermissionsBitField()};
  const members={a:new Set(),b:new Set(['player'])};
  const guild={ownerId:'host',roles:{fetch:async()=>role},members:{fetch:async({user})=>({roles:{
    cache:members[user],add:id=>members[user].add(id),remove:id=>members[user].delete(id)}})}};
  const i={guild,user:{id:'host'},member:{permissions:new PermissionsBitField(P.ManageRoles)}};
  assert.equal(authorizePlayerRole(i,role),true);
  assert.equal(authorizePlayerRole({...i,member:{permissions:new PermissionsBitField()}},role),false);
  assert.throws(()=>authorizePlayerRole(i,{...role,permissions:new PermissionsBitField(P.Administrator)}));
  let cfg=openLobby({phase:'day',playerRole:'player',autoPlayerRole:true,publicChannel:'public',script:'bmr',fabled:['angel']},'host');
  const sign=(id,join)=>signupWithRole(guild,cfg,cfg.lobby.id,{id},join,false,next=>{cfg=next;});
  await sign('a',true);await sign('a',true);await sign('b',true);
  assert.deepEqual(cfg.lobby.granted,['a']);
  await sign('a',false);
  assert.equal(members.a.size,0);
  await sign('a',true);
  cfg=replayGame({...cfg,firstNight:{entries:{a:{}}},voting:{history:[{}]},dayNumber:2});
  assert.equal(cfg.script,'bmr');
  assert.deepEqual(cfg.fabled,['angel']);
  assert.equal(cfg.dayNumber,0);
  assert.ok(members.a.has('player'));
  await clearGrantedRoles(guild,cfg);
  assert.ok(!members.a.has('player'));
  assert.ok(members.b.has('player'));
  assert.equal(resetGame(cfg).publicChannel,'public');
  role.editable=false;
  await assert.rejects(signupWithRole(guild,openLobby({phase:'day',autoPlayerRole:true,playerRole:'player',lobby:{id:'x',players:[]}},'host'),'x',{id:'a'},true,false,()=>assert.fail()));
});

test('all selectable identities have stories, masked identities look identical and results remain private',()=>{
  for(const role of catalogue.filter(r=>r.selectable)){
    const dm=identity(catalogEntry(role.id),'test');
    assert.doesNotMatch(JSON.stringify(dm),/undefined/);
    assert.equal(dm.allowedMentions.parse.length,0);
    assert.ok(dm.embeds[0].title.includes(role.name));
  }
  assert.deepEqual(identity(lunaticEntry('po'),'info'),identity(catalogEntry('po'),'info'));
  const ft=catalogEntry('fortune-teller');
  assert.match(replyCard({},ft,'YA','yes',{reply:'<@a> dan <@b>'}).embeds[0].description,/terdeteksi/);
  assert.match(promptCard({dayNumber:1},{key:'fortune-teller'},'Pilih 2 pemain').embeds[0].author.name,/Malam 2/);
  for(const key of Object.keys(announcements))assert.ok(noticeCard({},key).embeds[0].title);
});
