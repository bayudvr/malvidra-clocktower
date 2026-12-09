import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshNight,assign} from '../src/first-night.js';
import {setCondition} from '../src/story-notes.js';
import {newVotingDay,openBallot,castVote,tally,closeBallot,dailyResult,ballotText} from '../src/ballot.js';
const setup=()=>{const n=freshNight();for(const id of ['1','2','3','4','5'])assign(n,id,{role:'SECRET ROLE',info:'SECRET INFO',team:'good',eligible:'both'});return n;};
const open=(day,night,a,b)=>day.active=openBallot(day,night,a,b);
test('threshold rounds up and voting allows revisions without duplicate votes',()=>{
  const n=setup(),d=newVotingDay(),b=open(d,n,'1','2');
  assert.equal(b.threshold,3);
  castVote(b,'1','yes');castVote(b,'1','yes');castVote(b,'2','yes');castVote(b,'2','pass');
  assert.deepEqual(tally(b),{yes:['1'],pass:['2'],pending:['3','4','5']});
  assert.throws(()=>castVote(b,'999','yes'),/hak suara/);
  castVote(b,'3','yes');castVote(b,'4','yes');
  assert.doesNotMatch(ballotText(b,d),/SECRET/);
  closeBallot(d,n);assert.equal(dailyResult(d).nominee,'2');
});
test('ghost vote consumes only a final yes and remains used across days',()=>{
  const n=setup(),d=newVotingDay();
  setCondition(n,'4','dead',true);setCondition(n,'5','dead',true);
  assert.throws(()=>openBallot(d,n,'4','2'),/mati/);
  const b=open(d,n,'1','2');assert.equal(b.threshold,2);
  castVote(b,'4','yes');castVote(b,'4','pass');castVote(b,'5','yes');closeBallot(d,n);
  assert.ok(n.notes['5'].conditions['ghost-vote-used']);
  assert.ok(!n.notes['4'].conditions['ghost-vote-used']);
  const next=openBallot(newVotingDay(),n,'1','2');
  assert.ok(next.eligible.includes('4'));assert.ok(!next.eligible.includes('5'));
});
test('repeated nominators and nominees blocked, ties and higher votes handled',()=>{
  const n=setup(),d=newVotingDay();
  const vote=(a,b,count)=>{const ballot=open(d,n,a,b);for(const id of ballot.eligible.slice(0,count))castVote(ballot,id,'yes');closeBallot(d,n);};
  vote('1','2',2);assert.equal(dailyResult(d).nominee,null);
  assert.throws(()=>openBallot(d,n,'1','3'),/menominasikan/);
  assert.throws(()=>openBallot(d,n,'3','2'),/dinominasikan/);
  vote('2','3',3);vote('3','4',3);assert.equal(dailyResult(d).nominee,null);
  assert.deepEqual(dailyResult(d).leaders,['3','4']);
  vote('4','5',4);assert.equal(dailyResult(d).nominee,'5');
  d.ended=true;assert.throws(()=>openBallot(d,n,'5','1'),/ditutup/);
});
test('cancelled nomination does not spend ghost vote or nomination',()=>{
  const n=setup(),d=newVotingDay();setCondition(n,'5','dead',true);
  let b=open(d,n,'1','2');castVote(b,'5','yes');d.active=null;
  assert.ok(!n.notes['5'].conditions['ghost-vote-used']);b=open(d,n,'1','2');
  assert.ok(b.eligible.includes('5'));
});
