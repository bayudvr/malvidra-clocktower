import { randomUUID } from 'node:crypto';

export function openLobby(cfg,host){
  if(cfg.phase!=='day'||cfg.voting?.active||cfg.firstNight?.plan||Object.keys(cfg.firstNight?.entries??{}).length)
    throw Error('Buka lobi saat Day sebelum assignment. Untuk game baru gunakan /firstnight reset.');
  return {...cfg,lobby:cfg.lobby??{id:randomUUID(),host,players:[],closed:false}};
}

export function changeSignup(cfg,id,user,join,isST){
  const lobby=cfg?.lobby;
  if(!lobby||lobby.id!==id)throw Error('Lobi ini sudah berakhir.');
  if(lobby.closed)throw Error('Pendaftaran sudah ditutup.');
  if(user.bot||isST||user.id===lobby.host)throw Error('Hanya pemain yang dapat mendaftar.');
  const players=new Set(lobby.players);
  if(join)players.add(user.id);
  else players.delete(user.id);
  if(players.size>30)throw Error('Lobi penuh (30 pemain).');
  return {...cfg,lobby:{...lobby,players:[...players]}};
}

export function closeLobby(cfg){
  if(!cfg.lobby)return cfg;
  if(!cfg.lobby.players.length)throw Error('Belum ada pemain yang Join.');
  return {...cfg,lobby:{...cfg.lobby,closed:true}};
}

// Buang data permainan dan pertahankan konfigurasi server serta script yang diimpor.
export function resetGame(cfg){
  if(cfg.voting?.active||(cfg.phase!=='day'&&(cfg.lobby||Object.keys(cfg.cottages??{}).length)))throw Error('Kembali ke Day dan selesaikan voting sebelum menghapus cottage.');
  const {firstNight,voting,lobby,script,fabled,nightLog,nightRequest,...town}=cfg;
  return {...town,...(script?.roles?{script}:{}),cottages:{}};
}

// Same table, fresh round. Keep ownership of bot-granted roles for eventual cleanup.
export function replayGame(cfg){
  if(cfg.phase!=='day'||cfg.voting?.active)throw Error('Kembali ke Day dan selesaikan voting sebelum main lagi.');
  if(!cfg.lobby?.players.length)throw Error('Main lagi memerlukan lobi berisi pemain.');
  const {firstNight,voting,nightLog,nightRequest,...town}=cfg;
  // Buat ID game dan lobi baru agar tombol dari ronde sebelumnya tidak berlaku.
  return {...town,gameId:randomUUID(),dayNumber:0,lobby:{...cfg.lobby,id:randomUUID(),closed:true}};
}
