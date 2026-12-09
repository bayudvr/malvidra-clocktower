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
  const markers=[];
  if(night.hidden?.drunk===id)markers.push(night.drunkMode==='condition'?'Drunk permanen (Malvidra, rahasia)':'Drunk (karakter asli, rahasia)');
  if(night.hidden?.redHerring===id)markers.push('Red Herring (hasil draw)');
  return markers;
}
