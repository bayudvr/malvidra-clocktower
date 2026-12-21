import {activeEntry} from './active-characters.js';
import {randomUUID} from 'node:crypto';
import {setCondition} from './story-notes.js';

export function newVotingDay(){return {history:[],active:null,ended:false};}
const has=(obj,id)=>Object.hasOwn(obj,id);
const dead=(night,id)=>Boolean(night.notes?.[id]?.conditions?.dead);
const ghostUsed=(night,id)=>Boolean(night.notes?.[id]?.conditions?.['ghost-vote-used']);
export function openBallot(day,night,nominator,nominee){
  if(day.ended)throw Error('Nominasi hari ini sudah ditutup.');
  if(day.active)throw Error('Masih ada voting aktif.');
  const ids=Object.keys(night?.entries??{});
  if(activeEntry(night,nominee)?.roleType==='Traveller')throw Error('Traveller menggunakan exile manual, bukan nominasi eksekusi.');
  if(ids.filter(id=>activeEntry(night,id).roleType!=='Traveller').length<5)throw Error('Siapkan roster First Night minimal 5 pemain dahulu.');
  if(!ids.includes(nominator)||!ids.includes(nominee))throw Error('Nominator dan nominee harus ada di roster First Night.');
  if(dead(night,nominator))throw Error('Pemain mati tidak dapat menominasikan.');
  if(day.history.some(x=>x.nominator===nominator))throw Error('Pemain ini sudah menominasikan hari ini.');
  if(day.history.some(x=>x.nominee===nominee))throw Error('Pemain ini sudah dinominasikan hari ini.');
  // Simpan ambang dan hak suara saat nominasi dibuka agar keduanya konsisten sampai ditutup.
  const alive=ids.filter(id=>!dead(night,id));
  if(!alive.length)throw Error('Tidak ada pemain hidup.');
  const ghosts=ids.filter(id=>dead(night,id)&&!ghostUsed(night,id));
  return {id:randomUUID(),nominator,nominee,threshold:Math.ceil(alive.length/2),alive:alive.length,eligible:[...alive,...ghosts],ghosts,votes:{},channelId:null,messageId:null};
}
export function castVote(ballot,id,choice){
  if(!ballot.eligible.includes(id))throw Error('Kamu tidak memiliki hak suara pada voting ini.');
  if(!['yes','pass','clear'].includes(choice))throw Error('Pilihan tidak valid.');
  if(choice==='clear')delete ballot.votes[id];else ballot.votes[id]=choice;
}
export function tally(ballot){
  const yes=ballot.eligible.filter(id=>ballot.votes[id]==='yes');
  const pass=ballot.eligible.filter(id=>ballot.votes[id]==='pass');
  const pending=ballot.eligible.filter(id=>!has(ballot.votes,id));
  return {yes,pass,pending};
}
export function closeBallot(day,night){
  if(!day.active)throw Error('Tidak ada voting aktif.');
  const b=day.active;
  const {yes}=tally(b);
  // Ghost vote baru terpakai saat pilihan YES dikunci. Pemain masih bisa mengubah pilihan sebelum itu.
  for(const id of yes.filter(id=>b.ghosts.includes(id)))setCondition(night,id,'ghost-vote-used',true,'Voting');
  const result={...b,total:yes.length};
  day.history.push(result);day.active=null;
  return result;
}
// Kandidat eksekusi harus mencapai ambang dan menjadi satu-satunya pemilik suara tertinggi.
export function dailyResult(day){
  const qualified=day.history.filter(x=>x.total>=x.threshold);
  const high=qualified.length?Math.max(...qualified.map(x=>x.total)):0;
  const leaders=qualified.filter(x=>x.total===high).map(x=>x.nominee);
  return {high,leaders,nominee:leaders.length===1?leaders[0]:null};
}
const mentions=ids=>ids.map(id=>'<@'+id+'>').join(', ')||'—';
export function resultText(day){
  const r=dailyResult(day);
  return r.nominee?'Kandidat eksekusi: <@'+r.nominee+'> ('+r.high+' suara).'
    :r.leaders.length?'Tie '+r.high+' suara: '+mentions(r.leaders)+'. Tidak ada kandidat eksekusi.'
    :'Belum ada kandidat yang mencapai ambang suara.';
}
export function ballotText(b,day,status='active'){
  const t=tally(b);
  return [
    '**NOMINATION — Malvidra**',
    '<@'+b.nominator+'> menominasikan <@'+b.nominee+'>.',
    'Pemain hidup: '+b.alive+' | Ambang: **'+b.threshold+'** suara',
    '**YES ('+t.yes.length+')**: '+mentions(t.yes),
    '**PASS ('+t.pass.length+')**: '+mentions(t.pass),
    '**Belum memilih ('+t.pending.length+')**: '+mentions(t.pending),
    status==='active'?'Pilih YES/PASS; suara dapat diubah sebelum ST menutup. Ghost vote hanya terpakai saat YES dikunci.':
      status==='cancelled'?'Voting dibatalkan; tidak ada ghost vote terpakai.':
      '**Voting selesai: '+t.yes.length+' suara.** '+resultText(day),
  ].join('\n');
}
