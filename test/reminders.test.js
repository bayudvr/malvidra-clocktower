import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogEntry,travellerEntry} from '../src/catalog.js';
import {assign,buildPlan,drawHidden,freshNight} from '../src/first-night.js';
import {playerMarkers,setCondition} from '../src/story-notes.js';
import {inventory,clueSuggestion,expireReminders,setReminder,reminderChoices} from '../src/reminders.js';
import {reminderMenus,reminderForm} from '../src/reminder-ui.js';
import {storytellerForm,responseText} from '../src/night-actions.js';

const a='123456789012345678',b='123456789012345679',c='123456789012345670';
function roster(...keys){
  const n=freshNight();
  keys.forEach((k,i)=>assign(n,[a,b,c][i],catalogEntry(k)));
  return n;
}

test('official pair reminders stay distinct, editable and private',()=>{
  for(const [source,type,role] of [['washerwoman','Townsfolk','monk'],['librarian','Outsider','saint'],['investigator','Minion','poisoner']]){
    const n=roster(source,role,'chef');
    const key=source+'|'+type;
    setReminder(n,b,key,true);
    assert.throws(()=>setReminder(n,b,source+'|Wrong',true));
    setReminder(n,c,source+'|Wrong',true);
    assert.throws(()=>setReminder(n,a,key,true));
    assert.deepEqual(clueSuggestion(n,source),{ids:[c,b],role});
    const cfg={phase:'night',nightLog:{minioninfo:'done',['poisoner-'+b]:'done'},firstNight:n};
    const form=storytellerForm(cfg,'clue','test').toJSON();
    assert.deepEqual(form.components[0].component.default_values.map(x=>x.id),[c,b]);
    assert.deepEqual(form.components[1].component.options.filter(o=>o.default).map(o=>o.value),[role]);
    const dm=responseText(cfg,'clue',{getSelectedUsers:()=>new Map([[b,{}],[c,{}]]),getStringSelectValues:()=>[role]});
    assert.doesNotMatch(dm,/Wrong|TRUE/);
    assert.ok(dm.indexOf(c)<dm.indexOf(b));
    assert.doesNotMatch(JSON.stringify(buildPlan(n)),/Wrong/);
    setReminder(n,c,source+'|Wrong',false);
    assert.equal(clueSuggestion(n,source),undefined);
  }
});
test('registration exceptions do not prefill a secret true role',()=>{
  const n=roster('washerwoman','spy','chef');
  setReminder(n,b,'washerwoman|Townsfolk',true);
  setReminder(n,c,'washerwoman|Wrong',true);
  assert.equal(clueSuggestion(n,'washerwoman').role,undefined);
  setReminder(n,b,'librarian|Wrong',true);
  assert.equal(playerMarkers(n,b).length,2);
});
test('Drunk character, drunk state, Red Herring and Good Travellers are independent',()=>{
  const n=roster('fortune-teller','chef','imp');
  setCondition(n,a,'drunk',true);
  assert.equal(n.hidden.drunk,undefined);
  setReminder(n,a,'fortune-teller|Red Herring',true);
  setReminder(n,b,'drunk|Is The Drunk',true);
  assert.equal(n.drunkMode,'outsider');
  assert.equal(n.hidden.redHerring,a);
  assert.equal(n.hidden.drunk,b);
  assert.equal(n.entries[b].role,'Chef');
  assert.doesNotMatch(buildPlan(n).find(p=>p.id===b).content,/Drunk/);
  setReminder(n,a,'fortune-teller|Red Herring',false);
  assert.throws(()=>setReminder(n,c,'fortune-teller|Red Herring',true));
  n.entries.d=travellerEntry('judge','good');
  setReminder(n,'d','fortune-teller|Red Herring',true);
  const other=roster('chef','saint','imp');
  assert.throws(()=>setReminder(other,b,'drunk|Is The Drunk',true));
  assert.throws(()=>drawHidden(other,{redHerring:true}),/Fortune Teller/);
});
test('reminder menus, limits and expiry follow source, never consume ghost votes',()=>{
  for(const source of Object.keys(inventory))reminderForm(source,'session').toJSON();
  const n=roster('monk','poisoner','chef');
  for(const script of ['tb','bmr','snv'])for(const row of reminderMenus({script,firstNight:n}))row.toJSON();
  assert.ok(reminderChoices('wrong').some(o=>o.value==='investigator|Wrong'));
  assert.throws(()=>setReminder(n,a,'monk|Safe',true));
  for(const key of ['monk|Safe','innkeeper|Safe','poisoner|Poisoned','imp|Dead'])setReminder(n,c,key,true);
  setReminder(n,b,'innkeeper|Safe',true);
  assert.throws(()=>setReminder(n,a,'innkeeper|Safe',true));
  expireReminders(n,'day');
  assert.deepEqual(Object.keys(n.reminders),['poisoner|Poisoned','imp|Dead']);
  expireReminders(n,'night');
  assert.deepEqual(Object.keys(n.reminders),['imp|Dead']);
  assert.ok(!n.notes?.[c]?.conditions?.dead);
});

test('custom reminders keep players, the table and overlapping sources separate',async()=>{
  const {customReminderLabels,expireCustomReminders,setCustomReminder}=await import('../src/tracked-reminders.js');
  const night={entries:{a:{},b:{}}};
  const add=(id,label,source,expiry='')=>setCustomReminder(night,id,{label,source,expiry,active:true});
  add('a','Check choice','First source','dusk');
  add('a','Check choice','Second source','dawn');
  add('b','Check choice','First source','');
  add(null,'Check nominations','Table rule','dusk');
  assert.throws(()=>setCustomReminder(night,'a',{label:'check choice',active:false}),/beberapa sumber/);
  expireCustomReminders(night,'dawn');
  assert.deepEqual(customReminderLabels(night,'a'),['Check choice · First source · senja berikutnya']);
  assert.equal(customReminderLabels(night,'b').length,1);
  assert.equal(customReminderLabels(night,null).length,1);
  expireCustomReminders(night,'dusk');
  assert.deepEqual(customReminderLabels(night,'a'),[]);
  assert.deepEqual(customReminderLabels(night,null),[]);
  assert.equal(customReminderLabels(night,'b').length,1);
});

test('tracked effects expire independently and revival leaves the ghost vote used',async()=>{
  const {setTrackedCondition,expireTrackedConditions,setCondition,conditionLines}=await import('../src/story-notes.js');
  const night={entries:{a:{}}};
  setTrackedCondition(night,'a','drunk',true,'A','','dawn');
  setTrackedCondition(night,'a','drunk',true,'B','','dusk');
  assert.throws(()=>setTrackedCondition(night,'a','drunk',false),/beberapa sumber/);
  assert.equal(conditionLines(night.notes.a.conditions).length,2);
  expireTrackedConditions(night,'dawn');
  assert.equal(night.notes.a.conditions.drunk.source,'B');
  setCondition(night,'a','dead',true);
  setCondition(night,'a','ghost-vote-used',true);
  setTrackedCondition(night,'a','dead',false);
  assert.equal(night.notes.a.conditions.dead,undefined);
  assert.ok(night.notes.a.conditions['ghost-vote-used']);
  expireTrackedConditions(night,'dusk');
  assert.equal(night.notes.a.conditions.drunk,undefined);
});
