import {activeEntry,changeActiveCharacter,setActiveAlignment} from '../src/active-characters.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {nightSteps,distribute,markDeath,visit,assistantVersion,roleNightTiming} from '../src/assistant.js';
import {catalogue,catalogEntry,lunaticEntry,travellerEntry} from '../src/catalog.js';
import {assistantPanel,panelModal} from '../src/panel.js';
import {freshNight} from '../src/first-night.js';
import {openBallot,newVotingDay} from '../src/ballot.js';
import {activeTableRules,playerRoleGuide,recordAbilityUse,roleGuideLines} from '../src/role-guide.js';
import {resetGame,replayGame} from '../src/lobby.js';

const cfg={phase:'day',lobby:{players:['a','b','c','d','e','f']},
  firstNight:{...freshNight(),entries:{f:travellerEntry('judge','evil')}}};
const roles=['imp','monk','poisoner','empath','chef'];
const game=distribute(cfg,roles,()=>0);
test('shuffle preserves manual roles and validates before committing',()=>{
  assert.deepEqual(game.firstNight.entries.f,cfg.firstNight.entries.f);
  assert.equal(game.firstNight.plan,null);
  assert.equal(game.lobby.closed,true);
  assert.equal(Object.keys(cfg.firstNight.entries).length,1);
  for(const bad of [roles.slice(1),['mayor',...roles.slice(1)],['imp','imp',...roles.slice(2)],['po',...roles.slice(1)]])
    assert.throws(()=>distribute(cfg,bad));
  assert.throws(()=>distribute({...cfg,firstNight:{...cfg.firstNight,plan:[]}},roles));
});

test('night order tracks conditional roles, reminders and progress',()=>{
  const first={...game,phase:'night'};
  assert.deepEqual(nightSteps(first).map(s=>s.id),[undefined,undefined,'c','e','d']);
  const later={...first,dayNumber:1,nightLog:{'poisoner-c':'skip'}};
  assert.deepEqual(nightSteps(later).map(s=>s.id),['c','b','a','d']);
  assert.equal(nightSteps(later)[0].status,'skip');
  assert.notEqual(assistantVersion(later),assistantVersion({...later,nightLog:{}}));
  assert.equal(resetGame({...later,phase:'day'}).nightLog,undefined);
  const steps=entries=>nightSteps({phase:'night',dayNumber:2,firstNight:{entries}}).map(s=>s.name);
  assert.deepEqual(steps({a:catalogEntry('po'),b:lunaticEntry('po'),c:catalogEntry('exorcist')}),['Lunatic','Exorcist','Po']);
  assert.deepEqual(steps({a:catalogEntry('vortox'),b:catalogEntry('witch'),c:catalogEntry('dreamer')}),['Witch','Vortox','Dreamer']);
});

test('death enables one ghost vote and never restores a spent one',()=>{
  const dead=markDeath(game,'a');
  assert.throws(()=>markDeath(dead,'a'));
  assert.throws(()=>markDeath({...game,voting:{active:{}}},'a'));
  assert.deepEqual(openBallot(newVotingDay(),dead.firstNight,'b','c').ghosts,['a']);
  const spent=structuredClone(game);
  spent.firstNight.notes={a:{conditions:{'ghost-vote-used':{}},notes:[]}};
  assert.deepEqual(openBallot(newVotingDay(),markDeath(spent,'a').firstNight,'b','c').ghosts,[]);
});

test('visit moves only the operator to the correct occupied private room',async()=>{
  const moves=[];
  const target={id:'room',type:2,parentId:'night',members:new Map()};
  const voice=new Map([['st',{channelId:'town',setChannel:async id=>moves.push(id)}],['a',{channelId:'room'}]]);
  const i={user:{id:'st'},guild:{channels:{fetch:async()=>target},voiceStates:{cache:voice}}};
  const town={...game,phase:'night',nightCategory:'night',cottages:{a:'room'}};
  await visit(i,town,'a');
  target.members.set('outsider',{id:'outsider',user:{},roles:{cache:new Map()}});
  await assert.rejects(visit(i,town,'a'),/orang lain/);
  voice.delete('a');
  await assert.rejects(visit(i,town,'a'),/tidak ada/);
  assert.deepEqual(moves,['room']);
});

test('assistant controls serialize within Discord limits on every script',()=>{
  for(const script of ['tb','bmr','snv'])for(const phase of ['day','night']){
    const view=assistantPanel({...game,script,phase,gameId:'x'.repeat(36)},'chat');
    for(const row of view.components)for(const b of row.toJSON().components){
      assert.ok(b.custom_id.length<=100);
      panelModal(b.custom_id.split(':')[2],b.custom_id)?.toJSON();
    }
  }
});


test('every built-in character has a private guide or active table rule',()=>{
  for(const role of catalogue){
    if(role.type==='Fabled'){
      assert.equal(activeTableRules({fabled:[role.id]})[0],role);
      continue;
    }
    const town={phase:'day',script:role.script,firstNight:{entries:{a:{roleKey:role.id,role:role.name}}}};
    const guide=roleGuideLines(town,'a',roleNightTiming(town,role.id)).join(' ');
    assert.ok(guide.includes(role.summary),role.id);
    assert.match(guide,/Waktu:/);
  }
});

test('usage notes support corrections and reset on replay, including roles from imported scripts',()=>{
  const source={id:'slayer',name:'Slayer',type:'Townsfolk',summary:'Test reference'};
  const town={...structuredClone(game),script:{name:'Imported',roles:[source,
    {id:'table-rule',name:'Table rule',type:'Loric',summary:'Test table reference'}],firstNight:[],otherNight:[]}};
  town.firstNight.entries.a={roleKey:source.id,role:source.name};
  const guide=playerRoleGuide(town,'a');
  assert.equal(guide.once,true);
  recordAbilityUse(town.firstNight,'a',guide,true);
  assert.equal(playerRoleGuide(town,'a').used,true);
  assert.equal(playerRoleGuide(JSON.parse(JSON.stringify(town)),'a').used,true);
  assert.equal(replayGame(town).firstNight,undefined);
  recordAbilityUse(town.firstNight,'a',guide,false);
  assert.equal(playerRoleGuide(town,'a').used,false);
  assert.equal(activeTableRules(town).at(-1).type,'Loric');
  assert.throws(()=>recordAbilityUse(town.firstNight,'f',playerRoleGuide({...town,
    firstNight:{entries:{f:{roleKey:'soldier',role:'Soldier'}}}},'f'),true));
});


test('changing the active character preserves First Night and refreshes the current round checklist',()=>{
  const town={...structuredClone(game),phase:'night',dayNumber:1,nightLog:{'poisoner-c':'done'}};
  town.firstNight.sent.c=true;
  town.firstNight.plan=[{id:'c',content:'Poisoner letter'}];
  town.firstNight.notes={c:{conditions:{dead:{},'ghost-vote-used':{}},notes:[]}};
  const next=changeActiveCharacter(town,'c','Spy');
  assert.equal(activeEntry(next.firstNight,'c').roleKey,'spy');
  assert.equal(activeEntry(next.firstNight,'c').alignment,'evil');
  assert.equal(next.firstNight.entries.c.roleKey,'poisoner');
  assert.deepEqual(next.firstNight.plan,town.firstNight.plan);
  assert.deepEqual(next.firstNight.notes,town.firstNight.notes);
  assert.equal(nightSteps(next).some(step=>step.key==='poisoner-c'),false);
  assert.match(nightSteps(next).find(step=>step.id==='c').key,/^spy-c@1$/);
  assert.notEqual(assistantVersion(next),assistantVersion(town));
  const restored=changeActiveCharacter(next,'c','poisoner');
  assert.equal(nightSteps(restored).find(step=>step.id==='c').status,undefined);
  assert.throws(()=>changeActiveCharacter({...town,nightRequest:{nonce:'waiting'}},'c','spy'));
  assert.throws(()=>changeActiveCharacter(town,'c','no-dashii'));
  assert.throws(()=>changeActiveCharacter(town,'b','spy'));
  setActiveAlignment(restored.firstNight,'c','good');
  assert.equal(activeEntry(restored.firstNight,'c').alignment,'good');
  setActiveAlignment(restored.firstNight,'c',null);
  assert.equal(activeEntry(restored.firstNight,'c').alignment,'evil');
  assert.equal(replayGame({...restored,phase:'day'}).firstNight,undefined);
});
