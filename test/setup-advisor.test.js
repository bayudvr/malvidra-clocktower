import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composition,recommend,formatSuggestion,detectPlayers} from '../src/setup-advisor.js';
import {findRole,catalogEntry} from '../src/catalog.js';
import {freshNight,assign,drawHidden,buildPlan} from '../src/first-night.js';
import {playerMarkers} from '../src/story-notes.js';

test('all supported sizes and difficulties yield unique roles with expected counts',()=>{
  const expected=[[3,0,1],[3,1,1],[5,0,1],[5,1,1],[5,2,1],[7,0,2],[7,1,2],[7,2,2],[9,0,3],[9,1,3],[9,2,3]];
  for(let n=5;n<=15;n++){
    const [townsfolk,outsider,minion]=expected[n-5];
    assert.deepEqual(composition(n),{townsfolk,outsider,minion,demon:1});
    for(const difficulty of ['easy','balanced','hard']){
      const r=recommend(n,{difficulty},()=>0);
      const all=[...r.town,...r.outsiders,...r.minions,...r.demon];
      assert.equal(new Set(all).size,n);
      assert.equal(all.length,n);
      assert.equal(Boolean(r.mask),all.includes('drunk'));
      for(const [group,type,count] of [[r.town,'Townsfolk',townsfolk],[r.outsiders,'Outsider',outsider],[r.minions,'Minion',minion],[r.demon,'Demon',1]]){
        assert.equal(group.length,count);
        assert.ok(group.every(id=>findRole(id).type===type));
      }
      if(r.mask)assert.ok(!all.includes(r.mask)&&!r.bluffs.includes(r.mask)&&findRole(r.mask).type==='Townsfolk');
      assert.deepEqual(r.redHerringCandidates,[...r.town,r.mask].includes('fortune-teller')?[...r.town,...r.outsiders]:[]);
      assert.equal(r.evilCall,n>=7);
      assert.equal(r.bluffs.length,n>=7?3:0);
      assert.equal(new Set(r.bluffs).size,r.bluffs.length);
      assert.ok(r.bluffs.every(id=>!all.includes(id)&&findRole(id).team==='good'));
      assert.ok(formatSuggestion(Array.from({length:n},(_,i)=>String(1000000000000000000n+BigInt(i))),{difficulty},r).length<=2000);
    }
  }
  assert.throws(()=>composition(4));assert.throws(()=>composition(16));
});

test('Baron shifts two slots and supports all four official Outsiders',()=>{
  for(let n=5;n<=15;n++){

    const r=recommend(n,{baron:true},()=>0);
    assert.equal(r.town.length,composition(n).townsfolk-2);
    assert.equal(r.outsiders.length,composition(n).outsider+2);
    assert.ok(r.minions.includes('baron'));
    if(r.counts.outsider===4)assert.ok(r.mask);
  }
});

test('voice detection excludes bots, ST, controller, stage, and other categories',async()=>{
  const voice=(id,opts={})=>({id,channelId:'voice',channel:{type:opts.type??2,parentId:opts.parent??'day'},member:opts.missing?null:{user:{bot:opts.bot??false},st:opts.st??false}});
  const states=[voice('1'),voice('2',{bot:true}),voice('3',{st:true}),voice('4'),voice('5',{parent:'night'}),voice('6',{type:13}),voice('7',{missing:true}),voice('7'),voice('8',{missing:true})];
  const got=await detectPlayers(states,{dayCategory:'day'},'4',m=>m.st,async id=>({user:{bot:id==='8'}}));
  assert.deepEqual(got,['1','7']);
  await assert.rejects(detectPlayers([voice('9',{missing:true})],{dayCategory:'day'},'4',()=>false,async()=>null),/verifikasi/);
});

test('permanent drunk keeps original role and marker private, without leaking to DM',()=>{
  const n=freshNight();
  assign(n,'1',catalogEntry('washerwoman'));
  assign(n,'2',catalogEntry('imp'));
  drawHidden(n,{drunk:true,redHerring:false,drunkMode:'condition'},()=>0);
  assert.equal(n.entries['1'].role,'Washerwoman');
  assert.equal(n.drunkMode,'condition');
  assert.match(playerMarkers(n,'1')[0],/permanen/);
  assert.doesNotMatch(buildPlan(n)[0].content,/Drunk|Red Herring/);
});

test('advisor ignores spectators and uses current participant role instead of stale cache',async()=>{
  const member=has=>({user:{bot:false},roles:{cache:new Set(has?['player']:[])}});
  const states=['1','2','3','4'].map(id=>({id,channelId:'sq',channel:{type:2,parentId:'day'},member:member(true)}));
  const got=await detectPlayers(states,{dayCategory:'day',playerRole:'player'},'4',()=>false,async id=>member(id==='2'||id==='4'));
  assert.deepEqual(got,['2']);
});
