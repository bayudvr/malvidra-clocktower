import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roles,roleChoices,catalogEntry} from '../src/catalog.js';
import {freshNight,assign,drawHidden,buildPlan} from '../src/first-night.js';
import {noteRecord,setCondition,addNote,removeNote,playerMarkers} from '../src/story-notes.js';

test('Trouble Brewing catalogue includes 22 reference roles and 21 DM choices',()=>{
  assert.equal(roles.length,22);
  assert.equal(roleChoices().length,21);
  assert.equal(roleChoices(true).length,22);
  assert.deepEqual(Object.fromEntries(['Townsfolk','Outsider','Minion','Demon'].map(t=>[t,roles.filter(r=>r.type===t).length])),{Townsfolk:13,Outsider:4,Minion:4,Demon:1});
  assert.ok(roles.every(r=>r.summary && r.url.startsWith('https://wiki.bloodontheclocktower.com/')));
  assert.throws(()=>catalogEntry('drunk'),/perceived/);
});
test('catalog role defaults match eligibility and team',()=>{
  assert.equal(catalogEntry('chef').eligible,'both');
  assert.equal(catalogEntry('saint').eligible,'red-herring');
  assert.equal(catalogEntry('imp').team,'demon');
  assert.equal(catalogEntry('poisoner').eligible,'neither');
  assert.throws(()=>catalogEntry('saint','','drunk'));
  assert.throws(()=>catalogEntry('imp','','both'));
});
test('pick can omit optional extra info and retain reference when editing clue',()=>{
  const n=freshNight();assign(n,'a',catalogEntry('chef'));
  assert.match(buildPlan(n)[0].content,/Chef/);
  assert.match(buildPlan(n)[0].content,/wiki.bloodontheclocktower.com\/Chef/);
  n.entries.a.info='1 pasangan';
  assert.match(buildPlan(n)[0].content,/1 pasangan/);
  assert.match(buildPlan(n)[0].content,/jumlah pasangan/);
});
test('hidden markers, private notes and conditions never appear in DM',()=>{
  const n=freshNight();assign(n,'1',catalogEntry('fortune-teller'));assign(n,'2',catalogEntry('saint'));
  drawHidden(n,{drunk:true,redHerring:true,distinct:true},()=>0);
  setCondition(n,'1','poisoned',true,'secret-source','dusk');
  addNote(n,'1','secret-note');
  assert.equal(noteRecord(n,'1').conditions.poisoned.source,'secret-source');
  assert.match(playerMarkers(n,'1').join(' '),/Drunk/);
  assert.match(playerMarkers(n,'2').join(' '),/Red Herring/);
  assert.ok(buildPlan(n).every(p=>!p.content.includes('secret-')&&!p.content.includes('Drunk (karakter asli')));
});
test('notes remain editable after DM plan freezes and round-trip through JSON',()=>{
  let n=freshNight();assign(n,'1',catalogEntry('imp'));n.plan=buildPlan(n);
  setCondition(n,'1','poisoned',true,'Poisoner','next dusk');
  addNote(n,'1','target');n=JSON.parse(JSON.stringify(n));
  assert.equal(noteRecord(n,'1').notes[0],'target');
  setCondition(n,'1','poisoned',false);removeNote(n,'1',1);
  assert.deepEqual(noteRecord(n,'1'),{conditions:{},notes:[]});
  assert.throws(()=>noteRecord(n,'missing'));
  assert.throws(()=>removeNote(n,'1',1));
});
