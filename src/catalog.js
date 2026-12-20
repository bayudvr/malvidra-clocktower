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
export const roles=rows.map(([name,type,summary])=>({
  id:name.toLowerCase().replace(/ /g,'-'), name,type,summary,
  team: type==='Minion'?'minion':type==='Demon'?'demon':'good',
  url:wiki+name.replace(/ /g,'_'), selectable:name!=='Drunk'
}));
export const roleChoices=(includeHidden=false)=>roles.filter(r=>includeHidden||r.selectable).map(r=>({name:r.name+' · '+r.type,value:r.id}));
export function findRole(id,pool=roles){const r=pool.find(r=>r.id===id);if(!r)throw Error('Role tidak ditemukan.');return r;}
export function catalogEntry(id,info='',eligible,pool=roles) {
  const r=findRole(id,pool);
  if(!r.selectable)throw Error(r.id==='drunk'?'Drunk harus diberi perceived Townsfolk melalui randomizer, bukan dipilih sebagai role DM.':'Role ini dikelola oleh Storyteller dan tidak di-assign ke pemain.');
  const defaultEligibility=r.type==='Townsfolk'?'both':r.type==='Outsider'?'red-herring':'neither';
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
    for (const {name} of group) {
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
