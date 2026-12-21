import test from 'node:test';
import assert from 'node:assert/strict';
import {openLobby, changeSignup, closeLobby, resetGame} from '../src/lobby.js';
import {partitionMembers, isParticipant} from '../src/core.js';

const town={phase:'day',playerRole:'role',dayCategory:'rooms',square:'square'};
const lobby=openLobby(town,'host');
const signup=(cfg,id,join=true)=>changeSignup(cfg,cfg.lobby.id,{id},join,false);
const joined=signup(lobby,'alice');

test('signup is idempotent, survives repost and allows leaving',()=>{
  assert.deepEqual(signup(openLobby(joined,'host'),'alice'),joined);
  assert.deepEqual(signup(joined,'alice',false),lobby);
  assert.throws(()=>signup(lobby,'host'));
  assert.throws(()=>changeSignup(lobby,lobby.lobby.id,{id:'st'},true,true));
  assert.throws(()=>changeSignup(lobby,lobby.lobby.id,{id:'bot',bot:true},true,false));
});

test('locked lobby rejects changes and cannot replace an assigned roster',()=>{
  assert.throws(()=>closeLobby(lobby));
  assert.throws(()=>signup(closeLobby(joined),'bob'));
  assert.throws(()=>signup(closeLobby(joined),'alice',false));
  assert.throws(()=>openLobby({...town,firstNight:{entries:{alice:{}}}},'host'));
});

test('Join overrides role for all voice actions and participant checks until reset',()=>{
  const states=['alice','spectator'].map(id=>({id,channelId:'discussion',channel:{parentId:'rooms',type:2},
    member:{user:{id},roles:{cache:new Set(id==='alice'?[]:['role'])}}}));
  const st=()=>false;
  for(const mode of ['night','day','vote']){
    const select=cfg=>partitionMembers(states,cfg,'host',st,mode).map(s=>s.id);
    assert.deepEqual(select(joined),['alice']);
    assert.deepEqual(select(lobby),[]);
    assert.deepEqual(select(resetGame(joined)),['spectator']);
  }
  assert.equal(isParticipant(states[1].member,'spectator',joined,'host',st),false);
});

test('reset preserves town and invalidates old buttons even after reopening',()=>{
  assert.throws(()=>resetGame({...joined,phase:'night'}));
  const reset=resetGame({...joined,firstNight:{entries:{}},voting:{}});
  assert.deepEqual(reset,{...town,cottages:{}});
  for(const cfg of [reset,openLobby(reset,'host')])
    assert.throws(()=>changeSignup(cfg,joined.lobby.id,{id:'bob'},true,false));
});
