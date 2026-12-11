import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {partitionMembers,eachSafe,serialByGuild,openStore} from '../src/core.js';
const cfg={square:'square',dayCategory:'day',cottages:{'4':'cottage'}};
function state(id,channelId,parentId,options={}) {
  return {id,channelId,channel:{parentId,type:options.type??2},member:{user:{bot:!!options.bot},st:!!options.st}};
}
const states=[state('1','square','day'),state('2','discussion','day'),state('3','square','day',{st:true}),state('4','cottage','night'),state('5','other','else'),state('6','square','day',{bot:true}),state('7','stage','day',{type:13}),state('8','sq','day'),state('9','othernight','night')];
const ids=mode=>partitionMembers(states,cfg,'8',m=>m.st,mode).map(s=>s.id);
test('night only includes players in configured day voice channels',()=>assert.deepEqual(ids('night'),['1','2']));
test('day returns managed cottage and discussion occupants',()=>assert.deepEqual(ids('day'),['2','4','8']));
test('vote returns day discussions only',()=>assert.deepEqual(ids('vote'),['2','8']));
test('failed member does not stop later moves',async()=>{const r=await eachSafe([1,2,3],async i=>{if(i===2)throw Error('400');});assert.deepEqual(r.ok,[1,3]);assert.equal(r.failed[0].item,2);});
test('guild commands cannot overlap and lock releases',async()=>{const lock=serialByGuild();let finish;const a=lock('g',()=>new Promise(r=>{finish=r;}));await assert.rejects(lock('g',()=>{}));assert.equal(await lock('other',()=>42),42);finish();await a;assert.equal(await lock('g',()=>5),5);});
test('store survives restart and isolates guild config',()=>{const folder=mkdtempSync(join(tmpdir(),'clockkeeper-'));try{const file=join(folder,'town.json');let s=openStore(file);s.set('a',{square:'1'});s.set('b',{square:'2'});s=openStore(file);assert.equal(s.get('a').square,'1');assert.equal(s.get('b').square,'2');}finally{rmSync(folder,{recursive:true,force:true});}});

test('participant role restricts all phases; even a bot or ST holding it is excluded',()=>{
  const withRole=(s,has=true)=>({...s,member:{...s.member,roles:{cache:new Set(has?['player']:[])}}});
  const roster=[withRole(state('1','square','day')),withRole(state('2','discussion','day')),withRole(state('3','discussion','day'),false),withRole(state('4','cottage','night')),withRole(state('5','discussion','day',{st:true})),withRole(state('6','discussion','day',{bot:true})),withRole(state('8','discussion','day'))];
  const c={...cfg,playerRole:'player'};
  const pick=mode=>partitionMembers(roster,c,'8',m=>m.st,mode).map(s=>s.id);
  assert.deepEqual(pick('night'),['1','2']);
  assert.deepEqual(pick('day'),['2','4']);
  assert.deepEqual(pick('vote'),['2']);
});
test('participant selection validates role and uses fresh scoped member data',async()=>{
  const {snapshotVoiceMembers,validatePlayerRole,isParticipant}=await import('../src/core.js');
  assert.throws(()=>validatePlayerRole('guild','guild','st'),/@everyone/);
  assert.throws(()=>validatePlayerRole('st','guild','st'),/Storyteller/);
  assert.doesNotThrow(()=>validatePlayerRole('player','guild','st'));
  const c={...cfg,playerRole:'player'};
  const calls=[];
  const snap=await snapshotVoiceMembers(states,c,'night',async id=>{
    calls.push(id);return {user:{bot:false},st:false,roles:{cache:new Set(id==='2'?['player']:[])}};
  });
  assert.deepEqual(calls.sort(),['1','2','3','6','8']);
  assert.deepEqual(partitionMembers(snap,c,'8',m=>m.st,'night').map(s=>s.id),['2']);
  assert.equal(isParticipant({user:{bot:false},roles:{cache:new Set()}},'22',c,'8',()=>false),false);
  await assert.rejects(snapshotVoiceMembers([states[0]],c,'night',async()=>null),/verifikasi/);
});
