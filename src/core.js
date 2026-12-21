import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';

export function openStore(file) {
  let state = {};
  try { state = JSON.parse(readFileSync(file, 'utf8')); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
  return {
    get: id => state[id],
    set(id, value) {
      const next = {...state, [id]: value};
      mkdirSync(dirname(file), {recursive:true});
      // Tulis JSON lengkap ke file sementara, lalu ganti file data dan perbarui salinan di memori.
      writeFileSync(file + '.tmp', JSON.stringify(next,null,2), {mode:0o600});
      renameSync(file + '.tmp', file);
      state = next;
    }
  };
}

// Discord participation role is independent of secret game roles.
export function isParticipant(member,id,config,controller,isStoryteller){
  // Jika lobi tersedia, daftar Join menentukan peserta. Tanpa lobi, gunakan role Discord jika dikonfigurasi.
  return Boolean(member?.user && !member.user.bot && id!==controller && !isStoryteller(member) &&
    (config.lobby ? config.lobby.players.includes(id) : !config.playerRole || member.roles?.cache?.has(config.playerRole)));
}
export function validatePlayerRole(roleId,guildId,storytellerRole){
  if(!roleId||roleId===guildId)throw Error('Pilih role khusus Player, bukan @everyone.');
  if(roleId===storytellerRole)throw Error('Role Player harus berbeda dari role Storyteller.');
}
// Night memakai ruang Daytime, Day juga mencakup cottage terdaftar, dan Vote memakai ruang Daytime di luar Square.
export function inVoiceScope(s,config,mode){
  if(!s.channelId)return false;
  const inDay=s.channel?.parentId===config.dayCategory&&s.channel?.type===2;
  return mode==='night'?inDay:
    (inDay||(mode==='day'&&Object.values(config.cottages||{}).includes(s.channelId)))&&s.channelId!==config.square;
}
// Simpan posisi voice dan ambil data member terbaru jika filter memakai role Discord.
export async function snapshotVoiceMembers(states,config,mode,fetchMember){
  const unique=new Map();
  for(const s of states.filter(s=>inVoiceScope(s,config,mode))){
    if(!unique.has(s.id))unique.set(s.id,s);
  }
  const snapshot=await Promise.all([...unique.values()].map(async s=>({
    id:s.id,channelId:s.channelId,channel:s.channel,
    member:config.playerRole||!s.member?await fetchMember(s.id):s.member
  })));
  if(snapshot.some(s=>!s.member?.user))throw Error('Ada member voice yang belum dapat diverifikasi. Coba lagi.');
  return snapshot;
}
export function partitionMembers(states, config, controller, isStoryteller, mode) {
  const seen = new Set();
  return states.filter(s => {
    if (!s.member?.user || s.member.user.bot || seen.has(s.id) || !inVoiceScope(s,config,mode)) return false;
    seen.add(s.id);
    if (mode==='night'||config.lobby||config.playerRole) return isParticipant(s.member,s.id,config,controller,isStoryteller);
    return true;
  }).sort((a,b) => a.id.localeCompare(b.id));
}

// Lanjutkan ke pemain berikutnya jika satu operasi gagal, lalu laporkan hasilnya per pemain.
export async function eachSafe(items, action) {
  const result={ok:[],failed:[]};
  for (const item of items) {
    try {await action(item); result.ok.push(item);}
    catch(error){result.failed.push({item,error});}
  }
  return result;
}

// Lock ini mencegah dua perubahan berjalan bersamaan di server yang sama.
export function serialByGuild() {
  const busy = new Set();
  return async (id, task) => {
    if (busy.has(id)) throw new Error('Perintah lain masih diproses. Coba lagi setelah selesai.');
    busy.add(id);
    try {return await task();}
    finally {busy.delete(id);}
  };
}
