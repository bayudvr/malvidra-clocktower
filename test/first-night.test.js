import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshNight,assign,drawHidden,buildPlan,deliver} from '../src/first-night.js';
const make = () => {
  const n=freshNight();
  for(const [id,team,eligible] of [['1','good','both'],['2','good','drunk'],['3','good','red-herring'],['4','demon','neither'],['5','minion','neither'],['6','minion','neither']]){
    assign(n,id,{role:id==='3'?'Fortune Teller':'Role '+id,info:'Private info '+id,team,eligible});
  }
  return n;
};
test('hidden draw uses only eligible good candidates and can require distinct players',()=>{
  const n=make();
  for(let i=0;i<3;i++){
    const h=drawHidden(n,{drunk:true,redHerring:true,distinct:true},len=>{assert.equal(len,3);return i;});
    assert.ok(['1','2'].includes(h.drunk));assert.ok(['1','3'].includes(h.redHerring));assert.notEqual(h.drunk,h.redHerring);
  }
  assert.deepEqual(drawHidden(n,{drunk:true,redHerring:true},()=>0),{drunk:'1',redHerring:'1'});
});
test('draw failure leaves prior state unchanged; roster changes clear hidden state',()=>{
  const n=freshNight();
  assign(n,'1',{role:'R',info:'I',team:'good',eligible:'both'});
  drawHidden(n,{drunk:true,redHerring:false},()=>0);
  assert.throws(()=>drawHidden(n,{drunk:true,redHerring:true,distinct:true}));
  assert.equal(n.hidden.drunk,'1');
  assign(n,'2',{role:'R',info:'I',team:'good',eligible:'neither'});
  assert.deepEqual(n.hidden,{});
  assert.throws(()=>assign(n,'3',{role:'X',info:'I',team:'demon',eligible:'drunk'}));
});
test('role and Evil Call messages are isolated; hidden markers never enter payload',()=>{
  const n=make();n.evilCall=true;n.bluffs='Fake A, Fake B, Fake C';
  drawHidden(n,{drunk:true,redHerring:true},()=>0);
  const p=Object.fromEntries(buildPlan(n).map(x=>[x.id,x.content]));
  assert.match(p['1'],/Role 1/);assert.match(p['1'],/Private info 1/);
  assert.doesNotMatch(p['1'],/Evil Call|Drunk|Red Herring|<@/);
  assert.match(p['4'],/<@5>, <@6>/);assert.match(p['4'],/Fake A/);
  assert.match(p['5'],/Demon: <@4>/);assert.match(p['5'],/Other Minions: <@6>/);
  assert.doesNotMatch(p['5'],/Fake A|Role 4|Private info 4/);
  assert.doesNotMatch(p['6'],/<@6>/);
  n.evilCall=false;assert.ok(buildPlan(n).every(x=>!x.content.includes('Evil Call')));
});
test('invalid automatic Evil Call fails closed',()=>{
  const n=make();n.evilCall=true;delete n.entries['4'];
  assert.throws(()=>buildPlan(n),/1 Demon/);
});
test('failed DM does not stop others; retry skips delivered and freezes plan',async()=>{
  const n=make();n.plan=buildPlan(n);const calls=[];
  const a=await deliver(n,async id=>{calls.push(id);if(id==='2')throw Error('DM closed');},()=>{});
  assert.deepEqual(a.failed,['2']);assert.equal(a.ok.length,5);
  const b=await deliver(n,async id=>calls.push(id),()=>{});
  assert.deepEqual(b.ok,['2']);assert.equal(b.skipped.length,5);
  assert.deepEqual(calls,['1','2','3','4','5','6','2']);
  assert.throws(()=>assign(n,'7',{role:'X',info:'I',team:'good',eligible:'neither'}));
});
test('delivery aborts on persistence failure',async()=>{
  const n=make();n.plan=buildPlan(n);const calls=[];
  await assert.rejects(deliver(n,async id=>calls.push(id),()=>{throw Error('disk full');}));
  assert.deepEqual(calls,['1']);
});

test('retry resumes the script reference without resending a delivered role',async()=>{
  const night=freshNight();
  assign(night,'1',{role:'Dreamer',info:'x'.repeat(1700),team:'good',eligible:'neither'});
  const reference=['Script roles','Townsfolk '+('example role, '.repeat(30))];
  night.plan=buildPlan(night,reference);
  assert.equal(night.plan[0].followUps.length,1);
  const sent=[];
  const first=await deliver(night,async(id,content)=>{
    if(content.startsWith('Script roles'))throw Error('Cottage temporarily unavailable');
    sent.push(content);
  },()=>{});
  assert.deepEqual(first.failed,['1']);
  assert.equal(night.sentParts['1'],1);
  const restored=JSON.parse(JSON.stringify(night));
  const retry=await deliver(restored,async(id,content)=>sent.push(content),()=>{});
  assert.deepEqual(retry.ok,['1']);
  assert.equal(sent.length,2);
  assert.match(sent[0],/Role: Dreamer/);
  assert.equal(sent[1],reference.join('\n'));
  assert.equal(restored.sentParts['1'],undefined);
});
