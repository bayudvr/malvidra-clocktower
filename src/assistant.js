import {activeEntries} from './active-characters.js';
import {randomInt,createHash} from 'node:crypto';
import {assign,editable,freshNight} from './first-night.js';
import {catalogEntry,findRole,roleChoices,byScript,scriptKey} from './catalog.js';
import {closeLobby} from './lobby.js';
import {setCondition} from './story-notes.js';

// Relative timing for supported roles, based on https://release.botc.app/resources/data/nightsheet.json
const first='angel buddhist toymaker apprentice barista bureaucrat thief philosopher minioninfo lunatic demoninfo sailor poisoner courtier snake-charmer godfather devils-advocate evil-twin witch cerenovus pukka washerwoman librarian investigator chef empath fortune-teller butler grandmother clockmaker dreamer seamstress spy chambermaid mathematician'.split(' ');
const later='duchess toymaker cacklejack barista bureaucrat thief harlot bone-collector philosopher sailor poisoner courtier innkeeper gambler snake-charmer monk devils-advocate witch cerenovus pit-hag scarlet-woman lunatic exorcist imp zombuul pukka shabaloth po fang-gu no-dashii vortox vigormortis assassin godfather gossip barber sweetheart sage professor tinker moonchild grandmother ravenkeeper empath fortune-teller undertaker dreamer flowergirl town-crier oracle seamstress juggler butler spy chambermaid mathematician'.split(' ');
export function roleNightTiming(cfg,id){
  const custom=scriptKey(cfg.script)==='custom'?cfg.script:null;
  return custom?[custom.firstNight?.includes(id),custom.otherNight?.includes(id)]:[first.includes(id),later.includes(id)];
}
const reminders={minioninfo:'Cek informasi Minion',demoninfo:'Cek informasi Demon'};

// Bangun urutan malam dari script dan karakter aktif, lalu baca progres yang dicatat Storyteller.
export function nightSteps(cfg){
  if(cfg.phase!=='night')return [];
  const night=cfg.firstNight;
  const players=activeEntries(night);
  const result=[];
  const custom=scriptKey(cfg.script)==='custom'?cfg.script:null;
  const order=custom?(cfg.dayNumber?custom.otherNight:custom.firstNight):(cfg.dayNumber?later:first);
  for(const key of order){
    const role=custom?.roles.find(r=>r.id===key);
    if(role&&['Fabled','Loric'].includes(role.type)&&!cfg.fabled?.includes(key))result.push({key,name:role.name});
    if(cfg.fabled?.includes(key))result.push({key,name:findRole(key).name});
    if(reminders[key]&&Object.values(night?.entries??{}).some(e=>e.team+'info'===key))
      result.push({key,name:reminders[key]});
    for(const [id,e] of players){
      if((e.actualRole==='Lunatic'?'lunatic':e.roleKey)!==key)continue;
      const dead=!!night.notes?.[id]?.conditions?.dead;
      // Revisi karakter memberi pemain kunci langkah baru saat kemampuan berubah di tengah game.
      result.push({key:key+'-'+id+(e.revision?'@'+e.revision:''),id,name:e.actualRole??e.role,dead});
    }
  }
  return result.map(step=>({...step,status:cfg.nightLog?.[step.key]}));
}

export const announcements={
  night:'Malam tiba · warga kembali tidur',
  morning:'Matahari terbit. Selamat pagi, warga kota!',
  discussion:'Waktu diskusi dimulai. Silakan berdiskusi di ruang yang tersedia.',
  nominations:'Nominasi dibuka. Silakan ajukan nominasi kepada Storyteller.',
  none:'Hari ini tidak ada eksekusi.',
  good:'Permainan selesai. Tim Good menang!',
  evil:'Permainan selesai. Tim Evil menang!'
};

// Versi ini dipasang pada tombol Asisten ST agar aksi dari panel lama bisa ditolak setelah data berubah.
export function assistantVersion(cfg){
  const data=[cfg.nightRequest?.nonce,cfg.nightRequest?.reply,cfg.phase,cfg.dayNumber,cfg.nightLog,cfg.lobby?.players,cfg.fabled,cfg.firstNight?.hidden,cfg.firstNight?.drunkMode,cfg.firstNight?.abilityUses,cfg.firstNight?.activeCharacters,cfg.firstNight?.activeAlignments,cfg.firstNight?.notes,cfg.firstNight?.customReminders,cfg.firstNight?.reminders,
    Object.entries(cfg.firstNight?.entries??{}).map(([id,e])=>[id,e.role,e.actualRole])];
  return createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,10);
}

export function remainingPlayers(cfg){
  return (cfg.lobby?.players??[]).filter(id=>!cfg.firstNight?.entries?.[id]);
}
// Acak karakter pilihan Storyteller hanya untuk pemain lobi yang belum punya assignment.
export function distribute(cfg,roles,pick=randomInt){
  if(cfg.phase!=='day'||cfg.voting?.active||!cfg.lobby)throw Error('Gunakan lobi saat Day tanpa voting aktif.');
  const night=structuredClone(cfg.firstNight??freshNight());
  editable(night);
  const ids=remainingPlayers(cfg);
  if(!ids.length||ids.length!==roles.length)throw Error('Pilih tepat '+ids.length+' karakter untuk peserta yang belum memiliki role.');
  const allowed=new Set(roleChoices(false,cfg.script).map(x=>x.value));
  if(new Set(roles).size!==roles.length||roles.some(key=>!allowed.has(key)))throw Error('Pilih karakter unik dari script aktif.');
  const used=Object.values(night.entries);
  if(roles.some(key=>used.some(e=>!e.actualRole&&e.roleKey===key)))throw Error('Ada karakter yang sudah dibagikan.');
  const pool=roles.slice();
  for(const id of ids)assign(night,id,catalogEntry(pool.splice(pick(pool.length),1)[0],'',undefined,scriptKey(cfg.script)==='custom'?byScript(cfg.script):undefined));
  const entries=Object.values(night.entries);
  if(entries.filter(e=>e.team==='demon').length!==1)throw Error('Komposisi harus memiliki tepat satu Demon asli.');
  return {...closeLobby(cfg),firstNight:night};
}

export function markDeath(cfg,id){
  if(cfg.voting?.active)throw Error('Tutup voting aktif dahulu.');
  if(!cfg.firstNight?.entries[id])throw Error('Pemain tidak ada di roster.');
  if(cfg.firstNight.notes?.[id]?.conditions?.dead)throw Error('Pemain sudah mati.');
  const night=structuredClone(cfg.firstNight);
  setCondition(night,id,'dead',true);
  return {...cfg,firstNight:night};
}

export async function visit(i,cfg,id){
  const guild=i.guild;
  if(id&&(!cfg.firstNight?.entries[id]||cfg.phase!=='night'))throw Error('Pilih pemain roster saat Night.');
  const channelId=id?cfg.cottages[id]:cfg.square;
  if(!channelId)throw Error('Cottage belum tersedia.');
  const target=await guild.channels.fetch(channelId);
  if(target?.type!==2||target.parentId!==(id?cfg.nightCategory:cfg.dayCategory))throw Error('Channel tujuan berubah. Periksa /status.');
  const states=guild.voiceStates.cache;
  const st=states.get(i.user.id);
  if(!st?.channelId)throw Error('Masuk voice channel dahulu.');
  if(id){
    if(states.get(id)?.channelId!==target.id)throw Error('Pemain tidak ada di cottage pribadinya.');
    if([...target.members.values()].some(m=>m.id!==id&&m.id!==i.user.id&&!m.user.bot&&!m.roles.cache.has(cfg.storytellerRole)))
      throw Error('Ada orang lain di cottage. Kunjungan dibatalkan.');
  }
  if(st.channelId!==target.id)await st.setChannel(target.id,'MALVIDRA — kunjungan Storyteller');
}
