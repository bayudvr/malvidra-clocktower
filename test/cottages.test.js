import test from 'node:test';
import assert from 'node:assert/strict';
import {ChannelType} from 'discord.js';
import {clearCottages} from '../src/cottages.js';
import {replayGame,resetGame} from '../src/lobby.js';

const cfg={phase:'day',lobby:{players:['a']},nightCategory:'night',square:'square',
  cottages:{a:'owned',b:'moved',c:'text',d:'gone',e:'square'}};
function fixture(){
  const removed=[];
  const guild={voiceStates:{cache:new Map()},channels:{fetch:async id=>{
    if(id==='gone')throw Object.assign(Error('unknown channel'),{code:10003});
    return {id,type:id==='text'?ChannelType.GuildText:ChannelType.GuildVoice,
      parentId:id==='moved'?'other':'night',delete:async()=>removed.push(id)};
  }}};
  return {guild,removed};
}
test('end game removes only tracked Night cottages and replay keeps IDs',async()=>{
  const {guild,removed}=fixture();
  assert.deepEqual(await clearCottages(guild,cfg),{deleted:1,skipped:3});
  assert.deepEqual(removed,['owned']);
  assert.deepEqual(resetGame(cfg).cottages,{});
  assert.deepEqual(replayGame(cfg).cottages,cfg.cottages);
  assert.throws(()=>resetGame({...cfg,lobby:null,phase:'night'}));
});
test('occupants and Discord permission errors prevent a silent reset',async()=>{
  const {guild,removed}=fixture();
  guild.voiceStates.cache.set('host',{channelId:'owned'});
  await assert.rejects(clearCottages(guild,cfg),/Kosongkan/);
  guild.voiceStates.cache.clear();
  guild.channels.fetch=async()=>{throw Object.assign(Error('forbidden'),{code:50013});};
  await assert.rejects(clearCottages(guild,cfg),/Manage Channels/);
  assert.deepEqual(removed,[]);
});
