import test from 'node:test';
import assert from 'node:assert/strict';
import {demoChoices,startDemo,handleDemo} from '../src/test-dm.js';

test('each demo delivers a single private simulated message without real mentions',async()=>{
  for(const choice of demoChoices){
    const sent=[];
    await startDemo({id:'st',send:async msg=>sent.push(msg)},choice.value);
    assert.equal(sent.length,1);
    assert.ok(sent[0].embeds.every(e=>e.author.name.startsWith('SIMULASI')));
    assert.doesNotMatch(JSON.stringify(sent),/<@|mk:act:/);
    assert.equal(sent[0].embeds.length,2);
    if(choice.value==='washerwoman')assert.match(sent[0].embeds[1].description,/Andi dan Budi/);
  }
});
test('only the issuer can play both sides of a simulated Fortune Teller interaction',async()=>{
  let msg,form,rejected=0;
  const user={id:'author',send:async m=>{msg=m;}};
  await startDemo(user);
  const i={user,customId:msg.components[0].toJSON().components[0].custom_id,
    reply:async()=>rejected++,showModal:async m=>{form=m.toJSON();},update:async m=>{msg=m;}};
  await handleDemo({...i,user:{id:'other'}});
  assert.equal(rejected,1);
  await handleDemo(i);
  assert.match(form.custom_id,/^mk:demo:/);
  await handleDemo({...i,customId:form.custom_id,fields:{getStringSelectValues:()=>['a','b']}});
  assert.match(msg.embeds[0].description,/Andi dan Budi/);
  await handleDemo({...i,customId:msg.components[0].toJSON().components[0].custom_id});
  assert.match(msg.embeds[0].description,/YA/);
  await handleDemo(i);
  assert.equal(rejected,2);
});
