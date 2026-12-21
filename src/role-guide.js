import {inventory} from './reminders.js';
import {conditionLines,playerMarkers} from './story-notes.js';
import {activeEntry} from './active-characters.js';
import {catalogue} from './catalog.js';

const byId=new Map(catalogue.map(role=>[role.id,role]));
const publicRoles=new Set(['virgin','slayer','gossip','moonchild','klutz','juggler','gunslinger','matron','judge',
  'bishop','butcher','deviant','cacklejack','gangster','gnome']);
const privateDay=new Set(['artist','savant']);
const setupRoles=new Set(['drunk','baron','lunatic','godfather','evil-twin','fang-gu','vigormortis','apprentice']);
const triggered=new Set(['ravenkeeper','grandmother','minstrel','pacifist','fool','goon','tinker','mastermind',
  'scarlet-woman','sage','mutant','sweetheart','barber','scapegoat','virgin','moonchild','klutz','butcher','gunslinger']);
const passive=new Set(['soldier','mayor','recluse','saint','tea-lady','beggar','voudon','no-dashii','vortox','evil-twin']);
const oncePerGame=new Set(['slayer','courtier','professor','assassin','seamstress','philosopher','artist','judge','bone-collector']);

export const numberActions={
  chef:{label:'Jumlah pasangan',max:30},
  empath:{label:'Jumlah tetangga Evil',max:2},
  clockmaker:{label:'Jarak kursi terpendek',max:30},
  chambermaid:{label:'Jumlah yang bangun',max:2},
  mathematician:{label:'Jumlah kemampuan yang menyimpang',max:30},
  oracle:{label:'Jumlah pemain mati yang Evil',max:30},
  juggler:{label:'Jumlah tebakan yang tepat',max:5},
};

export function playerRoleGuide(cfg,id){
  const night=cfg.firstNight;
  const entry=activeEntry(night,id);
  if(!entry)throw Error('Pilih pemain dari roster game ini.');
  // Panduan privat Storyteller memakai karakter aktual untuk Drunk dan Lunatic, serta menampilkan samaran pemain.
  const concealed=!entry.revision&&night.hidden?.drunk===id&&night.drunkMode!=='condition'?'drunk':
    entry.actualRole==='Lunatic'?'lunatic':null;
  const role=(concealed?byId.get(concealed):cfg.script?.roles?.find(r=>r.id===entry.roleKey)??byId.get(entry.roleKey))??{
    id:entry.roleKey,name:entry.actualRole??entry.role,type:entry.roleType??'Karakter manual',summary:entry.roleText,
  };
  return {...role,alignment:entry.alignment,revision:entry.revision,perceived:concealed?entry.role:undefined,
    once:!role.homebrew&&oncePerGame.has(role.id),used:night.abilityUses?.[id]?.includes(role.id)??false};
}

export function roleGuideLines(cfg,id,nightOrder){
  const role=playerRoleGuide(cfg,id);
  const official=role.homebrew?null:role.id;
  const conditions=conditionLines(cfg.firstNight.notes?.[id]?.conditions??{});
  const markers=playerMarkers(cfg.firstNight,id);
  const [first,later]=nightOrder;
  const phases=[
    ...(setupRoles.has(official)||role.setup?['Setup']:[]),
    ...(first?['Malam pertama']:[]),
    ...(later?['Malam berikutnya']:[]),
    ...(publicRoles.has(official)?['Siang · di depan pemain']:[]),
    ...(privateDay.has(official)?['Siang · bicara privat dengan ST']:[]),
    ...(passive.has(official)?['Pasif']:[]),
    ...(triggered.has(official)?['Saat pemicu terpenuhi']:[]),
  ];
  const reminder=cfg.dayNumber?role.otherNightReminder:role.firstNightReminder;
  const tokenNames=role.reminderNames??(official&&Object.hasOwn(inventory,official)?Object.keys(inventory[official]):[]);
  const number=Object.hasOwn(numberActions,official)?numberActions[official]:null;
  const nextSteps=[
    ...(number?['Saat giliran malam pemain, pilih Kirim angka untuk memasukkan '+number.label.toLowerCase()+'.']:[]),
    ...(publicRoles.has(official)?['Selesaikan deklarasi di meja. Terapkan hasil melalui kontrol game jika diperlukan.']:[]),
    ...(passive.has(official)?['Pantau kondisi di Grimoire saat menentukan hasil.']:[]),
    ...(triggered.has(official)?['Konfirmasi pemicu dan kondisi di Grimoire sebelum memproses hasil.']:[]),
    ...(privateDay.has(official)||role.homebrew||!phases.length?
      ['Gunakan Kirim DM atau Tanya pemain saat Night jika interaksi perlu dicatat.']:[]),
  ];
  return [
    '**'+role.name+' · '+role.type+'** · <@'+id+'>',
    ...(role.perceived?['Samaran pemain: '+role.perceived]:[]),
    ...(role.revision?['Karakter awal: '+cfg.firstNight.entries[id].role]:[]),
    ...(role.alignment||role.type==='Traveller'?['Tim privat: '+(role.alignment??'belum dicatat')+'.']:[]),
    ...(role.type==='Traveller'?['Cek aturan voting atau pengasingan sebelum mengubah hasil.']:[]),
    ...(role.summary?[role.summary]:['Gunakan catatan karakter dan putusan ST untuk role ini.']),
    'Waktu: '+(phases.join(' · ')||'cek pemicu di Grimoire'),
    ...(reminder?[reminder]:[]),
    ...(role.once?['Sekali pakai: '+(role.used?'sudah dicatat':'belum dicatat')+'. Ubah catatan dari Panduan role.']:[]),
    ...(tokenNames.length?['Token karakter · '+tokenNames.join(', ')]:[]),
    ...(conditions.length||markers.length?['**Efek dan reminder aktif**',...[...new Set([...conditions,...markers])].map(line=>'• '+line)]:[]),
    ...nextSteps,
    ...(role.url?['Referensi: <'+role.url+'>']:[]),
  ];
}

export function recordAbilityUse(night,id,role,used){
  if(!role.once)throw Error('Pencatatan sekali pakai tidak tersedia untuk role ini.');
  const uses=new Set(night.abilityUses?.[id]??[]);
  if(used)uses.add(role.id);
  else uses.delete(role.id);
  night.abilityUses??={};
  if(uses.size)night.abilityUses[id]=[...uses];
  else delete night.abilityUses[id];
}

export function activeTableRules(cfg){
  const active=[...(cfg.fabled??[]).map(id=>byId.get(id)).filter(Boolean),
    ...(cfg.script?.roles??[]).filter(role=>['Fabled','Loric'].includes(role.type))];
  return [...new Map(active.map(role=>[role.id,role])).values()];
}
