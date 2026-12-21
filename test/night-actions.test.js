import test from 'node:test';
import assert from 'node:assert/strict';
import {byScript,catalogEntry,lunaticEntry,travellerEntry} from '../src/catalog.js';
import {actionSpec,makeRequest,playerAnswer,playerForm,promptMessage,responseText,storytellerForm,validateRequest} from '../src/night-actions.js';
import {resetGame} from '../src/lobby.js';

function town(key,script='tb',dayNumber=0){
  return {script,phase:'night',dayNumber,nightLog:{minioninfo:'done',demoninfo:'done'},firstNight:{entries:{a:catalogEntry(key),b:{},c:{},d:{}}}};
}
const fields=values=>({getTextInputValue:id=>values[id],getStringSelectValues:id=>values[id],getSelectedUsers:id=>new Map(values[id].map(x=>[x,{}]))});
test('Washerwoman, Librarian and Investigator are ST-only clues',()=>{
  for(const [key,role] of [['washerwoman','chef'],['librarian','saint'],['investigator','spy']]){
    const cfg=town(key);
    assert.equal(storytellerForm(cfg,'clue','id').toJSON().components.length,2);
    assert.throws(()=>makeRequest(cfg,'request'));
    assert.match(responseText(cfg,'clue',fields({pair:['b','c'],character:[role]})),/<@b> dan <@c>/);
    assert.throws(()=>responseText(cfg,'clue',fields({pair:['b','outside'],character:[role]})));
    assert.throws(()=>responseText(cfg,'clue',fields({pair:['b','c'],character:['imp']})));
  }
  assert.match(responseText(town('librarian'),'zero'),/Tidak ada Outsider/);
  for(const key of ['empath','chef','clockmaker','mathematician'])assert.deepEqual(actionSpec(town(key)),{});
});
test('Fortune Teller picks exactly two different roster members, including self if desired',()=>{
  const cfg=town('fortune-teller');
  const r=makeRequest(cfg,'request');
  r.labels=r.targets;
  assert.equal(playerForm(r).toJSON().components[0].component.min_values,2);
  assert.equal(playerAnswer(r,'submit',fields({targets:['a','b']})),'<@a> dan <@b>');
  for(const targets of [['b'],['a','a'],['a','e']])assert.throws(()=>playerAnswer(r,'submit',fields({targets})));
  const active={...cfg,nightRequest:r};
  assert.equal(validateRequest(active,'a',r.nonce),r);
  assert.throws(()=>validateRequest(active,'b',r.nonce));
  assert.throws(()=>validateRequest({...active,phase:'day'},'a',r.nonce));
  assert.throws(()=>validateRequest({...active,nightRequest:{...r,reply:'done'}},'a',r.nonce));
  assert.equal(resetGame(active).nightRequest,undefined);
});
test('mixed role and player picks, optional actions, living and Traveller exclusions',()=>{
  for(const [key,script,day,character] of [['gambler','bmr',1,'po'],['cerenovus','snv',0,'sage'],['pit-hag','snv',1,'witch']]){
    const r=makeRequest(town(key,script,day),'request');
    r.labels=r.targets;
    assert.equal(playerForm(r).toJSON().components.length,2);
    assert.match(playerAnswer(r,'submit',fields({targets:['c'],character:[character]})),/<@c>/);
    if(key==='cerenovus')assert.throws(()=>playerAnswer(r,'submit',fields({targets:['b'],character:['witch']})));
  }
  const dream=town('dreamer','snv');
  dream.firstNight.entries.b=travellerEntry('butcher','good');
  assert.deepEqual(makeRequest(dream,'request').targets,['c','d']);
  const chamber=town('chambermaid','bmr');
  chamber.firstNight.notes={b:{conditions:{dead:{}}}};
  assert.deepEqual(makeRequest(chamber,'request').targets,['c','d']);
  const po=town('po','bmr',1);
  assert.equal(makeRequest(po,'triple').count,3);
  assert.equal(makeRequest(po,'request').optional,true);
  po.firstNight.entries.a=lunaticEntry('po');
  assert.doesNotMatch(JSON.stringify(promptMessage(po,makeRequest(po,'request'))),/Lunatic/);
});


test('imported script keeps official forms when character choices exceed a Discord menu',()=>{
  const script={name:'Mixed script',roles:[...byScript('tb'),...byScript('bmr')],firstNight:['empath'],otherNight:['gambler']};
  const cfg={...town('gambler','bmr',1),script};
  const request=makeRequest(cfg,'request');
  assert.ok(request.characters.length>25);
  request.labels=request.targets;
  const form=playerForm(request).toJSON();
  assert.equal(form.components.at(-1).component.custom_id,'character-name');
  assert.equal(playerAnswer(request,'submit',fields({targets:['b'],'character-name':'Fortune Teller'})),'<@b> · Fortune Teller');
  assert.throws(()=>playerAnswer(request,'submit',fields({targets:['b'],'character-name':'outside-script'})));
  const first={...town('empath'),script};
  assert.equal(responseText(first,'number',fields({number:'2'})),'2');
  for(const invalid of ['3','-1','1.5',''])assert.throws(()=>responseText(first,'number',fields({number:invalid})));
});
