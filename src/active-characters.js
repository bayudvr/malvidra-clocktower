import {byScript} from './catalog.js';

// Baca karakter dan tim terkini dari perubahan selama game, dengan assignment awal sebagai nilai dasar.
export function activeEntry(night,id){
  const entry=night?.activeCharacters?.[id]??night?.entries?.[id];
  const alignment=night?.activeAlignments?.[id];
  return entry&&alignment?{...entry,alignment}:entry;
}

export function activeEntries(night){
  return Object.entries(night?.entries??{}).map(([id])=>[id,activeEntry(night,id)]);
}

export function changeActiveCharacter(cfg,id,query){
  if(!['day','night'].includes(cfg.phase)||cfg.voting?.active||cfg.nightRequest)
    throw Error('Selesaikan perpindahan, voting atau aksi malam yang masih terbuka dahulu.');
  const night=cfg.firstNight;
  const current=activeEntry(night,id);
  if(!current)throw Error('Pilih pemain dari roster game ini.');
  if(!night.sent?.[id]&&(!cfg.dayNumber||night.plan))
    throw Error('Selesaikan pengiriman First Night pemain ini. Sebelum pengiriman, edit assignment awal.');
  const search=query.trim().toLowerCase();
  const pool=byScript(cfg.script);
  const byId=pool.find(role=>role.id===search);
  const matches=pool.filter(role=>role.name.toLowerCase()===search);
  if(!byId&&matches.length>1)throw Error('Nama karakter ambigu. Masukkan ID dari /roles list.');
  const role=byId??matches[0];
  if(!role?.selectable||role.id==='lunatic')
    throw Error('Pilih karakter yang bisa dibagikan dari script aktif.');
  if(current.roleKey===role.id&&!current.actualRole&&!(night.hidden?.drunk===id&&night.drunkMode!=='condition'&&!current.revision))
    throw Error('Pemain sudah memiliki karakter itu.');

  const previous=night.activeCharacters?.[id]??night.entries[id];
  const alignment=previous.alignment??(previous.team==='good'?'good':['minion','demon'].includes(previous.team)?'evil':undefined);
  const next={role:role.name,roleKey:role.id,roleType:role.type,team:role.team,alignment,
    revision:(current.revision??0)+1};
  // Simpan pergantian di data karakter aktif dan kosongkan catatan kemampuan sekali pakai yang lama.
  const firstNight={...night,activeCharacters:{...night.activeCharacters,[id]:next},
    abilityUses:{...night.abilityUses}};
  delete firstNight.abilityUses[id];
  if(night.notes?.[id]?.conditions?.['ability-used']){
    const notes=structuredClone(night.notes);
    delete notes[id].conditions['ability-used'];
    firstNight.notes=notes;
  }
  return {...cfg,firstNight};
}

export function setActiveAlignment(night,id,alignment){
  if(!night.entries[id])throw Error('Pilih pemain dari roster game ini.');
  if(alignment!==null&&!['good','evil'].includes(alignment))throw Error('Pilih tim yang valid.');
  night.activeAlignments??={};
  if(alignment)night.activeAlignments[id]=alignment;
  else delete night.activeAlignments[id];
}
