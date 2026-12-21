import {customReminderLabels,expiryLabel} from './tracked-reminders.js';
import {reminderLabels} from './reminders.js';
// Private bookkeeping only. Never use these records to generate a player's DM.
export const effects={
  poisoned:{name:'Poisoned',text:'Kemampuan pemain tidak bekerja. Tetap jalankan interaksi seolah normal; info bisa benar atau salah. Catat sumber serta kapan racun selesai.'},
  drunk:{name:'Drunk (condition)',text:'Efek pada kemampuan sama seperti Poisoned. Tidak berarti karakter asli pemain adalah Drunk; jangan beri tahu pemain.'},
  protected:{name:'Protected',text:'Catat jenis perlindungan, sumber dan waktunya. Tidak otomatis melindungi dari setiap jenis kematian.'},
  dead:{name:'Dead',text:'Biasanya kemampuan hilang setelah mati, kecuali ada aturan karakter yang berlaku setelah kematian. Catat ghost vote terpisah.'},
  'ability-used':{name:'Ability Used',text:'Penanda untuk kemampuan sekali pakai. Jika kemampuan sekali pakai digunakan saat mabuk atau diracun, kesempatan itu tetap habis.'},
  'ghost-vote-used':{name:'Ghost Vote Used',text:'Catat apakah pemain mati telah menggunakan hak suara terakhirnya.'},
  'red-herring':{name:'Red Herring',text:'Pemain Good yang memberi hasil Demon kepada Fortune Teller; bukan berarti pemain ini menjadi Evil atau Demon.'}
};
export function noteRecord(night,id) {
  if(!night.entries[id])throw Error('Pemain belum ada di roster First Night.');
  return night.notes?.[id]??{conditions:{},notes:[]};
}
function save(night,id,record){night.notes??={};night.notes[id]=record;}
export function setCondition(night,id,condition,active,source='',until=''){
  if(!Object.hasOwn(effects,condition))throw Error('Status tidak dikenal.');
  const n=structuredClone(noteRecord(night,id));
  if(active)n.conditions[condition]={source,until};
  else delete n.conditions[condition];
  save(night,id,n);return n;
}
const trackedConditions=new Set(['poisoned','drunk','protected']);
// Data lama menyimpan satu sumber langsung. Efek yang bertumpuk bisa punya daftar sumber.
function effectsFrom(record){
  return record.sources??[record];
}
function writeSources(conditions,key,sources){
  if(!sources.length){delete conditions[key];return;}
  const last=sources.at(-1);
  conditions[key]=sources.length===1?last:{...last,sources};
}
export function setTrackedCondition(night,id,key,active,source='',until='',expiry=''){
  if(!trackedConditions.has(key)){
    if(expiry)throw Error('Status ini harus diubah secara manual.');
    return setCondition(night,id,key,active,source,until);
  }
  const n=structuredClone(noteRecord(night,id));
  const existing=n.conditions[key];
  const sources=existing?effectsFrom(existing):[];
  const normalized=source.toLowerCase();
  const bySource=record=>(record.source??'').toLowerCase()===normalized;
  if(!active&&!source&&sources.length>1)throw Error('Ada beberapa sumber aktif. Isi sumber yang ingin dilepas.');
  if(!active&&source&&!sources.some(bySource))throw Error('Efek dari sumber itu belum terpasang.');
  const next=!active&&!source?[]:sources.filter(record=>!bySource(record));
  if(active){
    if(next.length>=15)throw Error('Maksimal 15 sumber untuk satu efek.');
    next.push({source,until,...(expiry?{expiry}:{})});
  }
  writeSources(n.conditions,key,next);
  save(night,id,n);
  return n;
}
// Buang hanya sumber yang habis pada fase ini. Efek tetap aktif jika masih ada sumber lain.
export function expireTrackedConditions(night,boundary){
  for(const {conditions} of Object.values(night?.notes??{})){
    for(const key of trackedConditions){
      if(conditions[key])writeSources(conditions,key,effectsFrom(conditions[key]).filter(record=>record.expiry!==boundary));
    }
  }
}
export function conditionLines(conditions,withDescription=false){
  return Object.entries(conditions).flatMap(([key,record])=>effectsFrom(record).map(({source,until,expiry})=>
    (effects[key]?.name??key)+(source?' · sumber '+source:'')+
    (expiry||until?' · sampai '+(expiryLabel(expiry)||until):'')+(withDescription?' — '+(effects[key]?.text??''):'')));
}
export function addNote(night,id,text){
  if(!text.trim())throw Error('Catatan tidak boleh kosong.');
  const n=structuredClone(noteRecord(night,id));
  if(n.notes.length>=20)throw Error('Maksimal 20 catatan per pemain. Hapus catatan lama dahulu.');
  n.notes.push(text);save(night,id,n);return n.notes.length;
}
export function removeNote(night,id,index){
  const n=structuredClone(noteRecord(night,id));
  if(!Number.isInteger(index)||index<1||index>n.notes.length)throw Error('Nomor catatan tidak ditemukan.');
  n.notes.splice(index-1,1);save(night,id,n);
}
export function playerMarkers(night,id){
  const markers=[...reminderLabels(night,id),...customReminderLabels(night,id)];
  if(night.hidden?.drunk===id&&(night.drunkMode==='condition'||!night.activeCharacters?.[id]))markers.push(night.drunkMode==='condition'?'Drunk permanen (Malvidra, rahasia)':'Drunk · Is The Drunk (Outsider)');
  if(night.hidden?.redHerring===id)markers.push('Fortune Teller · Red Herring');
  return markers;
}
