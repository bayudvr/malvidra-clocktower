import {createHash} from 'node:crypto';
import {editions,travellers,fabled,scripts} from './editions.js';
// Unofficial, original Indonesian quick-reference notes. No official ability text or art.
const wiki='https://wiki.bloodontheclocktower.com/';
const rows=[
  ['Washerwoman','Townsfolk','Pada awal game, kamu mendapat sebuah identitas Townsfolk dan dua kemungkinan pemiliknya.'],
  ['Librarian','Townsfolk','Petunjuk awalmu tentang seorang Outsider diberikan bersama dua kandidat pemain. Jika tidak ada Outsider, kamu dapat diberi informasi nol.'],
  ['Investigator','Townsfolk','Petunjuk awal menyebut sebuah Minion dan dua pemain; salah satunya terdeteksi sebagai Minion itu.'],
  ['Chef','Townsfolk','Di awal permainan kamu mendapat jumlah pasangan bertetangga yang terdeteksi Evil pada lingkaran kursi.'],
  ['Empath','Townsfolk','Setiap malam kamu memperoleh angka 0–2 berdasarkan berapa dari dua tetangga hidup terdekatmu terdeteksi Evil.'],
  ['Fortune Teller','Townsfolk','Setiap malam pilih dua pemain, hidup atau mati. Jawaban ya/tidak menunjukkan apakah pilihanmu terdeteksi sebagai Demon. Ada satu pemain Good yang dapat memberi hasil positif palsu.'],
  ['Undertaker','Townsfolk','Mulai malam kedua, kamu mendapat identitas karakter pemain yang mati akibat eksekusi hari sebelumnya, jika ada.'],
  ['Monk','Townsfolk','Mulai malam kedua, pilih orang lain untuk dilindungi dari serangan Demon selama malam itu.'],
  ['Ravenkeeper','Townsfolk','Jika mati pada malam hari, kamu mendapat kesempatan memilih seorang pemain untuk mengetahui karakter mereka.'],
  ['Virgin','Townsfolk','Saat kamu pertama kali dinominasikan, kemampuanmu dapat langsung menyebabkan eksekusi nominator apabila mereka terdeteksi sebagai Townsfolk.'],
  ['Slayer','Townsfolk','Sekali dalam permainan kamu boleh menembakkan kemampuan di depan publik pada siang hari. Target yang terdeteksi sebagai Demon akan mati jika kemampuan bekerja.'],
  ['Soldier','Townsfolk','Kemampuan pasifmu melindungimu dari kemampuan Demon.'],
  ['Mayor','Townsfolk','Jika tersisa tiga pemain hidup dan hari berakhir tanpa eksekusi, tim Good dapat menang. Kematianmu pada malam hari dapat dialihkan oleh Storyteller.'],
  ['Butler','Outsider','Tiap malam pilih selain dirimu sebagai master. Saat voting hari berikutnya, kamu hanya boleh ikut memilih jika master juga memilih.'],
  ['Drunk','Outsider','Karakter rahasia: pemiliknya mengira dirinya Townsfolk, tetapi tidak memiliki kemampuan Townsfolk itu. Jangan tampilkan identitas asli ini kepada pemain.'],
  ['Recluse','Outsider','Walaupun kamu Good, Storyteller dapat memperlakukanmu sebagai Evil, Minion, atau Demon untuk kemampuan yang membaca identitas; termasuk ketika mati.'],
  ['Saint','Outsider','Eksekusi yang menyebabkan kematianmu mengakhiri permainan dengan kekalahan timmu, bila kemampuanmu bekerja.'],
  ['Poisoner','Minion','Tiap malam pilih satu pemain untuk terkena racun selama malam tersebut dan siang berikutnya.'],
  ['Spy','Minion','Tiap malam kamu dapat memeriksa grimoire. Storyteller juga dapat membuat identitasmu terbaca sebagai Good, Townsfolk, atau Outsider, termasuk setelah mati.'],
  ['Baron','Minion','Keberadaanmu mengubah komposisi awal: dua slot tambahan menjadi Outsider, menggantikan slot Townsfolk.'],
  ['Scarlet Woman','Minion','Jika Demon mati ketika sebelum kematian itu masih ada minimal lima pemain hidup, kamu dapat mengambil alih sebagai Demon. Traveller tidak ikut dihitung.'],
  ['Imp','Demon','Mulai malam kedua, tentukan target kematian. Jika memilih diri sendiri dan berhasil mati dengan kemampuan itu, seorang Minion hidup mengambil alih sebagai Imp.']
];
function character(script,name,type,summary){
  return {script,name,type,summary,id:name.toLowerCase().replaceAll(' ','-').replaceAll("'",''),
    team:type==='Minion'?'minion':type==='Demon'?'demon':type==='Traveller'?'other':'good',
    url:wiki+name.replaceAll(' ','_'),selectable:!['Drunk','Lunatic'].includes(name)&&type!=='Fabled'};
}
const group=(script,type,entries)=>Object.entries(entries).map(([name,text])=>character(script,name,type,text));
export const roles=rows.map(row=>character('tb',...row));
export const catalogue=[...roles,
  ...Object.entries(editions).flatMap(([script,types])=>Object.entries(types).flatMap(([type,entries])=>group(script,type,entries))),
  ...Object.entries(travellers).flatMap(([script,entries])=>group(script,'Traveller',entries)),
  ...group('all','Fabled',fabled)];
export const scriptChoices=Object.entries(scripts).map(([value,name])=>({value,name}));
export function findRole(id,pool=catalogue){
  const r=pool.find(r=>r.id===id);
  if(!r)throw Error('Role tidak ditemukan. Gunakan pilihan dari daftar.');
  return r;
}
export const scriptKey=script=>typeof script==='object'&&script?.roles?'custom':script??'tb';
export function scriptPanelKey(script){
  const key=scriptKey(script);
  return key==='custom'?createHash('sha256').update(JSON.stringify(script)).digest('hex').slice(0,10):key;
}
export const scriptName=script=>scriptKey(script)==='custom'?script.name:scripts[scriptKey(script)];
export const byScript=(script='tb')=>(scriptKey(script)==='custom'?script.roles:catalogue.filter(r=>r.script===script))
  .filter(r=>!['Traveller','Fabled','Loric'].includes(r.type));
export const choices=list=>list.map(r=>({name:r.name+' · '+r.type,value:r.id}));
export const roleChoices=(includeHidden=false,script='tb')=>choices(byScript(script).filter(r=>includeHidden||r.selectable));
export function autocomplete(script,query,reference){
  if(scriptKey(script)==='custom'){
    const q=query.trim().toLowerCase();
    return choices((reference?script.roles:byScript(script).filter(r=>r.selectable))
      .filter(r=>r.name.toLowerCase().includes(q)||r.id.includes(q))).slice(0,25);
  }
  const q=query.toLowerCase().replace(/[^a-z]/g,'');
  return choices((reference?catalogue:byScript(script).filter(r=>r.selectable))
    .filter(r=>r.id.replace(/-/g,'').includes(q))).slice(0,25);
}
export function travellersFor(script){
  const roles=[...catalogue,...(script?.roles??[])].filter(role=>role.type==='Traveller');
  return [...new Map(roles.map(role=>[role.id,role])).values()];
}
export function travellerEntry(id,alignment,info='',pool){
  const r=findRole(id,pool);
  if(r.type!=='Traveller'||!['good','evil'].includes(alignment))throw Error('Pilih Traveller dan timnya.');
  return {...catalogEntry(id,info,undefined,pool),alignment,roleText:'Tim: '+(alignment==='evil'?'Evil':'Good')+'\n'+r.summary+(r.url?'\nReferensi: <'+r.url+'>':'')};
}
export function lunaticEntry(id,info='',pool){
  const r=findRole(id,pool);
  if((!pool&&r.script!=='bmr')||r.type!=='Demon')throw Error('Pilih Demon dari script yang memiliki Lunatic.');
  return {...catalogEntry(id,info,undefined,pool),team:'good',actualRole:'Lunatic'};
}
export function catalogEntry(id,info='',eligible,pool) {
  const r=findRole(id,pool);
  if(r.type==='Fabled'||r.name==='Lunatic')throw Error('Gunakan pengaturan khusus '+r.name+' di panel.');
  if(!r.selectable)throw Error('Drunk harus diberi perceived Townsfolk melalui randomizer, bukan dipilih sebagai role DM.');
  const defaultEligibility=!pool&&r.script!=='tb'?'neither':r.type==='Townsfolk'?'both':r.type==='Outsider'?'red-herring':'neither';
  const e=eligible??defaultEligibility;
  if(r.type!=='Townsfolk' && ['drunk','both'].includes(e))throw Error('Kandidat Drunk harus perceived Townsfolk.');
  if(r.team!=='good' && e!=='neither')throw Error('Kandidat harus Good.');
  return {role:r.name,roleKey:r.id,roleType:r.type,team:r.team,eligible:e,roleText:r.summary+(r.url?'\nReferensi: <'+r.url+'>':''),info};
}

export function roleReferenceLines(script) {
  const lines = ['**'+script.name+' · Daftar role script**'];
  const groups = Map.groupBy(script.roles, role => role.type);
  for (const [type, group] of groups) {
    const label = '**'+type+'** ';
    let line = label;
    for (const role of group) {
      const name=script.roles.some(other=>other!==role&&other.name.toLowerCase()===role.name.toLowerCase())?
        role.name+' (`'+role.id+'`)':role.name;
      const next = line === label ? name : ', '+name;
      if (line.length + next.length > 450) {
        lines.push(line);
        line = label+name;
      } else {
        line += next;
      }
    }
    lines.push(line);
  }
  return lines;
}

export const roleLookup = 'Pakai `/roles show` dan pilih nama role untuk baca kemampuannya. Responsnya hanya terlihat olehmu.';

export function firstNightReference(script) {
  return [
    'Saat ngobrol, kamu boleh bluff dengan mengaku sebagai role lain di script ini atau merahasiakan role-mu. Ini berlaku buat Good dan Evil.',
    roleLookup+' Pakai `/roles list` untuk membuka lagi daftar role.',
    ...roleReferenceLines(script),
  ];
}
