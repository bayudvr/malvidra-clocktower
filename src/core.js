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
      writeFileSync(file + '.tmp', JSON.stringify(next,null,2), {mode:0o600});
      renameSync(file + '.tmp', file);
      state = next;
    }
  };
}

export function partitionMembers(states, config, controller, isStoryteller, mode) {
  const cottages = new Set(Object.values(config.cottages || {}));
  const seen = new Set();
  return states.filter(s => {
    if (!s.member || s.member.user.bot || !s.channelId || seen.has(s.id)) return false;
    seen.add(s.id);
    const inDay = s.channel?.parentId === config.dayCategory && s.channel?.type === 2;
    const inNight = cottages.has(s.channelId);
    if (mode === 'night') return inDay && s.id !== controller && !isStoryteller(s.member);
    if (mode === 'vote') return inDay && s.channelId !== config.square;
    return (inDay || inNight) && s.channelId !== config.square;
  }).sort((a,b) => a.id.localeCompare(b.id));
}

export async function eachSafe(items, action) {
  const result={ok:[],failed:[]};
  for (const item of items) {
    try {await action(item); result.ok.push(item);}
    catch(error){result.failed.push({item,error});}
  }
  return result;
}

export function serialByGuild() {
  const busy = new Set();
  return async (id, task) => {
    if (busy.has(id)) throw new Error('Perintah lain masih diproses. Coba lagi setelah selesai.');
    busy.add(id);
    try {return await task();}
    finally {busy.delete(id);}
  };
}
