import {EmbedBuilder} from 'discord.js';
import {catalogue,findRole} from './catalog.js';
import {numberActions} from './role-guide.js';

const palette={Townsfolk:0x397bd2,Outsider:0x59c7dc,Minion:0xd74451,Demon:0x921c3b,Traveller:0x995ccd,
  night:0x483672,day:0xe4b654,death:0x636477,st:0xe28c43};
const flavor={
  washerwoman:'Di dasar bak cucian, dua saputangan menyimpan satu rahasia.',
  librarian:'Dua nama tertulis dengan tinta yang sama di tepi buku tua.',
  investigator:'Di bawah lampu minyak, dua berkas tergeletak di mejamu.',
  chef:'Dari balik pintu dapur, kau mengamati tempat duduk para tamu.',
  empath:'Pejamkan mata. Dengarkan detak jantung di kedua sisimu.',
  'fortune-teller':'Kabut berputar di dalam bola kristalmu. Bisikkan dua nama.',
  undertaker:'Di bawah cahaya lilin, kau membuka catatan pemakaman.',
  monk:'Lonceng kapel berdentang. Untuk siapa doamu malam ini?',
  ravenkeeper:'Seekor gagak hitam hinggap di ambang jendela.',
  virgin:'Semua mata tertuju padamu ketika tuduhan pertama terdengar.',
  slayer:'Hanya ada satu anak panah perak di tabungmu.',
  soldier:'Baju zirahmu masih menyimpan hangat api unggun.',
  mayor:'Kunci balai kota terasa berat di sakumu.',
  butler:'Lonceng kecil di ruang makan memanggilmu. Siapa tuanmu hari ini?',
  recluse:'Di ujung jalan, hanya rumahmu yang tak punya nomor.',
  saint:'Warga menyalakan lilin di depan pintumu.',
  poisoner:'Setetes racun menggantung di ujung pipetmu. Gelas siapa yang kau pilih?',
  spy:'Di balik dinding menara, sebuah buku tergeletak terbuka.',
  baron:'Segel lilin pada surat perintah itu masih hangat.',
  'scarlet-woman':'Bayangan mahkota jatuh tepat di kakimu.',
  imp:'Di bawah menara, kau menghitung jendela yang masih terang.',
  grandmother:'Kau mengenali langkah kaki itu sejak ia masih kecil.',
  sailor:'Angkat cangkirmu. Siapa teman minummu malam ini?',
  chambermaid:'Dua pintu, dua lubang kunci. Dari mana terdengar suara?',
  exorcist:'Garam dan kapur sudah siap. Di pintu siapa kau akan membuat tanda?',
  innkeeper:'Dua kamar terakhir di penginapan masih kosong.',
  gambler:'Kartu sudah dibagikan. Sebutkan satu nama dan tebak rahasianya.',
  gossip:'Kabar dari pasar tiba lebih cepat daripada kereta pos.',
  courtier:'Satu undangan perjamuan belum bertuliskan nama.',
  professor:'Lilin di ruang kerjamu menyala lagi tanpa disentuh.',
  minstrel:'Petikan terakhir kecapimu bergema di lorong kedai.',
  'tea-lady':'Tiga cangkir teh mengepul di atas meja kecilmu.',
  pacifist:'Kau berdiri di antara kerumunan dan tiang gantungan.',
  fool:'Di balik tawa warga, kau menyimpan satu kejutan.',
  goon:'Kau mengenali suara koin beradu dalam kantong kulit.',
  tinker:'Roda gigi terakhir bergoyang di ujung porosnya.',
  moonchild:'Di permukaan sumur, bulan menatap balik ke arahmu.',
  godfather:'Ada satu nama yang belum dicoret dari buku utang.',
  'devils-advocate':'Satu lembar surat pembelaan menanti tanda tanganmu.',
  assassin:'Belati itu masih tersembunyi di balik lengan jubahmu.',
  mastermind:'Papan catur mulai kosong. Masih ada satu langkah tersisa.',
  zombuul:'Dari dalam tanah terdengar gesekan kuku pada kayu.',
  pukka:'Embun hitam mengalir dari ujung jarimu.',
  shabaloth:'Dua aroma berbeda terbawa angin dari kota.',
  po:'Sesuatu di dalam dirimu semakin lapar setiap kali kau menunggu.',
  clockmaker:'Dari balik pelat jam, kau menghitung jarak antardentang.',
  dreamer:'Dua topeng melayang dalam mimpi. Wajah siapa di baliknya?',
  'snake-charmer':'Ular itu mengikuti nada serulingmu sambil menatap kerumunan.',
  mathematician:'Ada selisih kecil dalam hitungan bintang malam ini.',
  flowergirl:'Kelopak bunga berjatuhan saat warga mengangkat tangan.',
  'town-crier':'Kau membuka gulungan berisi nama para penuduh.',
  oracle:'Bayangan orang mati berkumpul di sekeliling pelitamu.',
  savant:'Dua catatan terselip di balik sampul jurnalmu.',
  seamstress:'Dua helai benang menunggu untuk disandingkan.',
  philosopher:'Di perpustakaan yang sunyi, kau membayangkan hidup orang lain.',
  artist:'Sebuah kanvas kosong menanti pertanyaanmu.',
  juggler:'Lima bola berwarna berputar di udara.',
  sage:'Bayangan terakhir di matamu perlahan membentuk dua wajah.',
  mutant:'Cermin di kamarmu retak ketika kau menyebut namamu.',
  sweetheart:'Ada setangkai mawar kering di dalam surat terakhir itu.',
  barber:'Dua bayangan berpapasan di cermin tukang cukur.',
  klutz:'Kau tersandung tepat saat semua orang menahan napas.',
  'evil-twin':'Di seberang ruangan, seseorang tersenyum persis sepertimu.',
  witch:'Asap dari kawahmu membentuk huruf pertama sebuah nama.',
  cerenovus:'Satu bisikan cukup untuk menanam kisah baru dalam benak seseorang.',
  'pit-hag':'Topeng-topeng di dinding menunggu pemilik baru.',
  'fang-gu':'Dari balik pagar kota, kau mencium jejak orang asing.',
  vigormortis:'Suara para pelayanmu menggema dari dalam liang kubur.',
  'no-dashii':'Sulur hitam menjalar di bawah batu jalanan.',
  vortox:'Di kota ini, bahkan pantulan bulan terbit dari arah yang salah.',
  thief:'Jari-jarimu menyelinap di antara lipatan jubah warga.',
  bureaucrat:'Stempel kuninganmu menanti sebuah nama.',
  gunslinger:'Jalanan mendadak sunyi ketika kau memasuki kota.',
  scapegoat:'Kerumunan mencari seseorang untuk disalahkan.',
  beggar:'Sekeping koin berdenting di dasar mangkukmu.',
  apprentice:'Sebuah buku pelajaran terbuka pada halaman pertama.',
  matron:'Kursi-kursi berderit saat kau memasuki ruangan.',
  judge:'Palu kayu terletak di samping kitab hukum.',
  voudon:'Mereka yang telah pergi masih punya suara di sini.',
  bishop:'Dari mimbar, kau mengamati wajah para warga.',
  barista:'Aroma kopi pekat membangunkan penghuni kedai.',
  harlot:'Di bawah lentera merah, kau mengetuk satu pintu.',
  butcher:'Selepas lonceng terakhir, pisaumu masih terasah.',
  deviant:'Tawa kecil memecah keheningan sidang kota.',
  'bone-collector':'Pilih tulang yang masih menyimpan gema pemiliknya.',
  cacklejack:'Pegas di balik senyummu mulai berputar.',
  gangster:'Dua tetangga, satu tawaran di gang sempit.',
  gnome:'Di balik semak taman, kau mengawasi seorang kawan.'
};
const icons={'fortune-teller':'🔮',poisoner:'🧪',washerwoman:'🧺',imp:'😈',empath:'👁️',librarian:'📚',investigator:'🔍',chef:'🍲',monk:'🕯️'};
const verbs={'fortune-teller':'Lihat takdir',poisoner:'Pilih gelas',monk:'Pilih yang didoakan',gambler:'Pasang tebakan',imp:'Pilih target',witch:'Pilih sasaran',dreamer:'Masuki mimpi'};
export const actionLabel=key=>verbs[key]??'Pilih aksi';
export function card(title,description,tone='night',section='Menara Jam',footer){
  const embed=new EmbedBuilder().setAuthor({name:'MALVIDRA  ·  '+section}).setColor(palette[tone]??palette.st)
    .setTitle(title).setDescription(description);
  if(footer)embed.setFooter({text:footer});
  return {embeds:[embed.toJSON()],allowedMentions:{parse:[]}};
}
const night=cfg=>'Malam '+((cfg.dayNumber??0)+1);
const title=r=>(icons[r.id]??'🕯️')+'  '+r.name;
const rest='Kembali tidur hingga lonceng atau pesan berikutnya membangunkanmu.';
const line=r=>flavor[r.id]?'*'+flavor[r.id]+'*':'*Sebuah pesan tiba dari menara.*';
export function identity(entry,content,pool){
  // Only the perceived character can determine the player's title, color and story.
  const r=entry.roleKey?(pool??catalogue).find(r=>r.id===entry.roleKey):null;
  const body=content.split('\n');
  const description=body[0]==='**First Night — Private Information**'?body.slice(3).join('\n'):content;
  return card(r?title(r):'✉️  '+entry.role,(r&&flavor[r.id]?line(r):'*Sepucuk surat bersampul hitam tiba di depan pintumu.*')+'\n\n'+description,
    r?.type??'night','Malam 1  ·  Identitas rahasia','Simpan surat ini untuk dirimu sendiri. Tunggu panggilan Storyteller.');
}
export function promptCard(cfg,r,instructions){
  if(r.question)return card('✉️  Pesan dari menara',r.question,'st',night(cfg),'Kirim jawabanmu hanya kepada Storyteller.');
  const role=findRole(r.key,cfg.script?.roles??catalogue);
  return card(title(role),line(role)+'\n\n**'+instructions+'**',role.type,night(cfg),'Jawaban terkunci setelah kamu kirim.');
}
export function replyCard(cfg,entry,value,action,request){
  const r=entry?.roleKey&&!request?.question?(cfg.script?.roles??catalogue).find(role=>role.id===(request?.key??entry.roleKey)):null;
  let body=value;
  if(action==='ack')return card('📜  Pilihan tercatat',value,'st',night(cfg),rest);
  if(r?.id==='fortune-teller'&&['yes','no'].includes(action)){
    const yes=action==='yes';
    body='*Kabut di dalam bola kristal perlahan menipis.*\n\n'+(request?.reply??'')+'\n\n'+
      (yes?'🔴 **YA** · Setidaknya satu dari mereka terdeteksi sebagai Demon.':'🔵 **TIDAK** · Tak satu pun dari mereka terdeteksi sebagai Demon.');
  }else if(r?.id==='empath'&&/^[012]$/.test(value)){
    body='*Kau mendengarkan detak jantung di kedua sisimu.*\n\n**'+value+'** tetangga hidupmu terdeteksi sebagai Evil.';
  }else if(action==='number'&&Object.hasOwn(numberActions,r?.id)){
    body=numberActions[r.id].label+': **'+value+'**';
  }else if(action==='clue')body=line(r)+'\n\n'+value;
  return card(r?title(r):'✉️  Pesan dari menara',body,r?.type??'st',night(cfg),rest);
}
export const notices={
  night:['🌑  Malam menyelimuti Malvidra','Kabut turun dari menara. Kembalilah ke cottage, pejamkan mata, dan tunggu panggilan Storyteller lewat DM.','night'],
  morning:['🌤️  Fajar di Malvidra','Cahaya pertama menyentuh atap kota. Warga Malvidra, berkumpullah di Town Square.','day'],
  discussion:['🗝️  Pintu kedai terbuka','Waktu diskusi dimulai. Pilih teman bicaramu dan temui mereka di ruang diskusi.','day'],
  nominations:['⚖️  Sidang kota dimulai','Nominasi dibuka. Siapa yang ingin kalian ajukan ke hadapan warga?','day'],
  none:['🕯️  Sumbu lilin dipadamkan','Sidang berakhir. Tidak ada eksekusi hari ini.','day'],
  good:['🕊️  Kemenangan Good','Untuk pertama kalinya, warga membiarkan pintu mereka terbuka saat senja.\n\n**Tim Good menang!**','Townsfolk'],
  evil:['🩸  Kemenangan Evil','Lonceng menara berhenti berdentang. Tak ada lagi yang berani menyalakan lentera.\n\n**Tim Evil menang!**','Demon']
};
export function noticeCard(cfg,key){
  return card(...notices[key],key==='night'?night(cfg):cfg.dayNumber?'Hari '+cfg.dayNumber:'Alun-alun');
}
export function timerCard(label){
  return card('⏳  Tersisa '+label,'Lonceng menara berbunyi. Tuntaskan bisikan terakhir sebelum kembali ke Town Square.','day','Waktu diskusi');
}
export function deathCard(id,cause){
  const survived=cause==='survived';
  return card(survived?'🕯️  Masih bernapas':'🪦  Kabar duka',
    (survived?'*Kerumunan menahan napas. Lalu terdengar suara batuk.*':'*Satu lentera di Malvidra padam.*')+
    '\n\n<@'+id+'> '+(survived?'dieksekusi tetapi selamat.':cause==='executed'?'dieksekusi dan mati.':'meninggal dunia.'),survived?'day':'death','Alun-alun');
}
