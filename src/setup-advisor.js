import {activeEntry} from './active-characters.js';
import {byScript} from './catalog.js';
import {scripts} from './editions.js';
import {randomInt} from 'node:crypto';
import {roles,findRole} from './catalog.js';
import {partitionMembers,snapshotVoiceMembers} from './core.js';

const start=new Set(['washerwoman','librarian','investigator','chef']);
const recurring=new Set(['empath','fortune-teller','undertaker']);
const interactions=new Set(['monk','ravenkeeper','virgin','slayer','soldier','mayor']);
const type=t=>roles.filter(r=>r.type===t).map(r=>r.id);
const combinations=(items,n)=>{
  if(n===0)return [[]];
  if(n<0||n>items.length)return [];
  return items.flatMap((id,i)=>combinations(items.slice(i+1),n-1).map(rest=>[id,...rest]));
};
const difficulties=['easy','balanced','hard'];
export function composition(players,baron=false){
  if(!Number.isInteger(players)||players<5||players>15)throw Error('Setup Advisor mendukung 5–15 pemain non-Traveller.');
  const minion=players<10?1:players<13?2:3;
  const outsider=players<=6?players-5:(players-7)%3;
  return {townsfolk:players-minion-1-outsider-(baron?2:0),outsider:outsider+(baron?2:0),minion,demon:1};
}
export async function detectPlayers(states,cfg,controller,isStoryteller,fetchMember){
  const snapshot=await snapshotVoiceMembers(states,cfg,'night',fetchMember);
  return partitionMembers(snapshot,cfg,controller,isStoryteller,'night').filter(s=>activeEntry(cfg.firstNight,s.id)?.roleType!=='Traveller').map(s=>s.id);
}
// Acak beberapa kombinasi dengan skor tertinggi supaya rekomendasi yang setara bisa bervariasi.
function rankedPick(items,score,pick,spread=4){
  const ranked=items.map(x=>({x,score:score(x)})).sort((a,b)=>b.score-a.score);
  if(!ranked.length)throw Error('Tidak ada kombinasi yang sesuai.');
  const finalists=ranked.filter(x=>x.score>=ranked[0].score-1).slice(0,spread);
  return finalists[pick(finalists.length)].x;
}
export function recommend(players,{difficulty='balanced',baron=false}={},pick=randomInt){
  if(!difficulties.includes(difficulty))throw Error('Difficulty tidak dikenal.');
  const counts=composition(players,baron);
  const outsiderPool=type('Outsider');
  const possibleMinions=type('Minion').filter(id=>id!=='baron');
  const minionWeights=players<=6
    ? {easy:{'scarlet-woman':8,poisoner:1,spy:0},balanced:{'scarlet-woman':6,poisoner:4,spy:0},hard:{spy:9,poisoner:5,'scarlet-woman':0}}[difficulty]
    : {easy:{'scarlet-woman':8,poisoner:4,spy:1},balanced:{poisoner:8,'scarlet-woman':6,spy:3},hard:{spy:9,poisoner:7,'scarlet-woman':1}}[difficulty];
  const minions=rankedPick(combinations(possibleMinions,counts.minion-(baron?1:0)),xs=>xs.reduce((s,x)=>s+minionWeights[x],0),pick,3);
  if(baron)minions.push('baron');
  const outsiderWeights={easy:{butler:7,recluse:3,saint:1},balanced:{recluse:7,butler:5,saint:3},hard:{saint:7,recluse:6,butler:2}}[difficulty];
  const outsiders=rankedPick(combinations(outsiderPool,counts.outsider),xs=>xs.reduce((s,x)=>s+(outsiderWeights[x]??4),0),pick,3);
  const town=rankedPick(combinations(type('Townsfolk'),counts.townsfolk),xs=>{
    const a=xs.filter(x=>start.has(x)).length,b=xs.filter(x=>recurring.has(x)).length,c=xs.filter(x=>interactions.has(x)).length;
    const targetStart=Math.min(3,Math.max(1,Math.floor(counts.townsfolk/3)));
    const targetRecurring=Math.min(3,Math.max(1,Math.floor(counts.townsfolk/3)));
    let score=20-3*Math.abs(a-targetStart)-3*Math.abs(b-targetRecurring)-2*Math.abs(c-(counts.townsfolk-targetStart-targetRecurring));
    if(a===0)score-=8;
    if(counts.townsfolk>=2&&b===0)score-=9;
    if(counts.townsfolk>=3&&c===0)score-=6;
    if(xs.includes('librarian')&&!outsiders.length)score-=3;
    if(xs.includes('washerwoman')&&xs.includes('virgin'))score+=2;
    if(xs.includes('undertaker')&&xs.includes('virgin'))score+=1;
    if(xs.includes('fortune-teller')&&outsiders.includes('recluse'))score+=difficulty==='easy'?-2:2;
    if(difficulty==='easy'&&players<=6&&xs.includes('slayer'))score-=3;
    if(difficulty==='hard'&&xs.includes('fortune-teller'))score+=2;
    if(difficulty==='hard'&&xs.includes('slayer'))score+=1;
    if(xs.includes('empath'))score+=1;
    return score;
  },pick);
  const all=[...town,...outsiders,...minions,'imp'];
  // Jika ada Drunk, pilih samaran Townsfolk yang belum dibagikan sebelum mengambil bluff Demon.
  const mask=outsiders.includes('drunk')?type('Townsfolk').find(id=>!town.includes(id)):null;
  if(mask)all.push(mask);
  const bluffs=players>=7?rankedPick(combinations(type('Townsfolk').concat(outsiderPool).filter(id=>!all.includes(id)),3),xs=>{
    const categories=new Set(xs.map(id=>start.has(id)?'starting':recurring.has(id)?'recurring':interactions.has(id)?'interaction':'outsider'));
    return categories.size*3+xs.filter(x=>['soldier','monk','ravenkeeper','chef','mayor'].includes(x)).length;
  },pick):[];
  const warnings=[];
  if(players<=6&&minions.includes('spy'))warnings.push('Spy dapat mengetahui Demon lewat Grimoire meskipun Evil Call nonaktif.');
  if(players<=6&&minions.includes('scarlet-woman'))warnings.push('Scarlet Woman memiliki jendela kemampuan sangat terbatas pada 5–6 pemain.');
  return {counts,town,outsiders,minions,demon:['imp'],bluffs,evilCall:players>=7,mask,
    redHerringCandidates:all.includes('fortune-teller')?[...town,...outsiders]:[],warnings};
}
const roleNames=ids=>ids.map(id=>findRole(id).name).join(', ')||'—';
export function formatSuggestion(ids,config,result){
  const c=result.counts;
  return [
    '**Setup Advisor — Malvidra (hanya Storyteller)**',
    'Pemain terdeteksi: **'+ids.length+'** | '+config.difficulty+(config.baron?' | Baron':''),
    ids.map(id=>'<@'+id+'>').join(', '),
    '**Townsfolk ('+c.townsfolk+')**: '+roleNames(result.town),
    '**Outsider ('+c.outsider+')**: '+roleNames(result.outsiders),
    '**Minion ('+c.minion+')**: '+roleNames(result.minions),
    '**Demon (1)**: Imp',
    '**Komposisi info**: '+result.town.filter(id=>start.has(id)).length+' info awal, '+result.town.filter(id=>recurring.has(id)).length+' info berulang, '+result.town.filter(id=>interactions.has(id)).length+' role interaksi/proteksi.',
    ...(result.mask?['**Drunk (Outsider)**: bagikan '+roleNames([result.mask])+' sebagai samaran, lalu tandai pemain tersebut dengan Is The Drunk.']:[]),
    ...(result.redHerringCandidates.length?['**Fortune Teller**: tandai satu pemain Good sebagai Red Herring.']:[]),
    '**Evil Call**: '+(result.evilCall?'ON':'OFF (5–6 pemain)'),
    '**Demon bluffs**: '+roleNames(result.bluffs),
    ...result.warnings.map(w=>'⚠️ '+w),
    'Rekomendasi saja; belum assign atau DM. Periksa komposisi lalu pasang reminder di Grimoire.'
  ].join('\n');
}

// Random legal base distribution for BMR/S&V. Ability interactions remain manual.
export function editionSetup(players,script,pick=randomInt){
  const counts=composition(players);
  const pool=byScript(script);
  if(!['bmr','snv'].includes(script))throw Error('Script tidak tersedia.');
  const take=(ids,n)=>{
    const left=[...ids];
    return Array.from({length:n},()=>left.splice(pick(left.length),1)[0]);
  };
  const select=(type,n,allow=()=>true)=>take(pool.filter(r=>r.type===type&&allow(r)).map(r=>r.id),n);
  const minions=select('Minion',counts.minion);
  const demon=select('Demon',1,r=>r.id!=='vigormortis'||counts.outsider>0);
  const delta=minions.includes('godfather')?(counts.outsider&&pick(2)?-1:1):
    demon[0]==='fang-gu'?1:demon[0]==='vigormortis'?-1:0;
  counts.townsfolk-=delta;
  counts.outsider+=delta;
  const town=select('Townsfolk',counts.townsfolk);
  const outsiders=select('Outsider',counts.outsider);
  const bluffs=take(pool.filter(r=>r.team==='good'&&![...town,...outsiders].includes(r.id)).map(r=>r.id),3);
  return {counts,town,outsiders,minions,demon,bluffs,delta,evilCall:players>=7};
}
export function editionSuggestion(ids,script){
  const r=editionSetup(ids.length,script);
  return ['**'+scripts[script]+' · Usulan acak untuk '+ids.length+' pemain reguler**',
    ids.map(id=>'<@'+id+'>').join(', '),
    ...[['Townsfolk',r.town],['Outsider',r.outsiders],['Minion',r.minions],['Demon',r.demon],['Bluff',r.bluffs]]
      .map(([label,list])=>label+' ('+list.length+'): '+roleNames(list)),
    'Perubahan Outsider: '+(r.delta>0?'+':'')+r.delta+' · Evil Call: '+(r.evilCall?'ON':'OFF'),
    'Periksa interaksi kemampuan dan Fabled secara manual. Belum ada role yang dibagikan.'].join('\n');
}
