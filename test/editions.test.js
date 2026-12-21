import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogue,byScript,roleChoices,findRole,autocomplete,travellerEntry,lunaticEntry,catalogEntry} from '../src/catalog.js';
import {editionSetup,detectPlayers,composition} from '../src/setup-advisor.js';
import {openBallot,newVotingDay} from '../src/ballot.js';
import {panel,panelModal} from '../src/panel.js';
import {assign,freshNight,buildPlan} from '../src/first-night.js';

test('all scripts, Traveller and Fabled are searchable within Discord limits',()=>{
  assert.equal(new Set(catalogue.map(r=>r.id)).size,104);
  assert.equal(catalogue.filter(r=>r.type==='Fabled').length,14);
  assert.equal(catalogue.filter(r=>r.type==='Traveller').length,18);
  for(const r of catalogue){
    assert.ok(r.summary&&autocomplete('tb',r.name,true).some(c=>c.value===r.id),r.name);
  }
  for(const [script,total,picks] of [['tb',22,21],['bmr',25,24],['snv',25,25]]){
    assert.equal(byScript(script).length,total);
    assert.equal(roleChoices(false,script).length,picks);
    assert.equal(catalogue.filter(r=>r.script===script&&r.type==='Traveller').length,5);
    const view=panel({script,phase:'day',lobby:{players:[]}},null,'chat');
    assert.ok(view.components.length<=5);
    for(const row of view.components){
      assert.ok(row.components.length<=5);
      for(const b of row.toJSON().components){
        const form=panelModal(b.custom_id.split(':')[2],b.custom_id)?.toJSON();
        if(b.custom_id.includes(':pick:'))assert.equal(form.components[1].component.options.length,picks);
      }
    }
  }
  assert.throws(()=>catalogEntry('angel'));
  assert.throws(()=>catalogEntry('lunatic'));
});

test('edition recommendations keep demon bluffs distinct and count setup modifiers',()=>{
  for(const script of ['bmr','snv'])for(let n=5;n<=15;n++)for(const pick of [()=>0,k=>k-1,k=>Math.min(1,k-1)]){
    const r=editionSetup(n,script,pick);
    const ids=[...r.town,...r.outsiders,...r.minions,...r.demon,...r.bluffs];
    assert.equal(new Set(ids).size,n+3);
    assert.ok(ids.every(id=>findRole(id).script===script));
    assert.equal(r.outsiders.length,composition(n).outsider+r.delta);
    if(r.minions.includes('godfather'))assert.equal(Math.abs(r.delta),1);
    if(r.demon.includes('fang-gu'))assert.equal(r.delta,1);
    if(r.demon.includes('vigormortis'))assert.equal(r.delta,-1);
  }
});

test('Lunatic receives disguise, Traveller alignment stays out of Evil Call and setup count',async()=>{
  const night=freshNight();
  night.evilCall=true;
  for(const [id,entry] of Object.entries({a:lunaticEntry('po'),b:catalogEntry('pukka'),c:catalogEntry('assassin'),
    d:travellerEntry('judge','evil'),e:catalogEntry('fool'),f:catalogEntry('gossip')}))assign(night,id,entry);
  const dm=Object.fromEntries(buildPlan(night).map(x=>[x.id,x.content]));
  assert.match(dm.a,/Role: Po/);
  assert.doesNotMatch(dm.a,/Lunatic|Evil Call/);
  assert.match(dm.d,/Tim: Evil/);
  assert.doesNotMatch(dm.b,/<@d>|<@a>/);
  assert.match(dm.c,/Demon: <@b>/);
  assert.throws(()=>openBallot(newVotingDay(),night,'e','d'),/exile/);
  const states=['a','d'].map(id=>({id,channelId:'v',channel:{parentId:'rooms',type:2},member:{user:{id}}}));
  assert.deepEqual(await detectPlayers(states,{firstNight:night,dayCategory:'rooms'},'host',()=>false),['a']);
});
