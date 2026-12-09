import { randomInt, randomUUID } from 'node:crypto';

export const freshNight = () => ({
  id: randomUUID(), entries: {}, evilCall: false, bluffs: '', hidden: {}, plan: null, sent: {}
});

export function editable(night) {
  if (night.plan) throw new Error('Pengiriman sudah dimulai. Gunakan retry atau reset untuk sesi baru.');
}

export function assign(night, id, entry) {
  editable(night);
  if (!night.entries[id] && Object.keys(night.entries).length >= 30) throw new Error('Maksimal 30 pemain.');
  if (!entry.role.trim() || !(entry.roleText || entry.info || '').trim()) throw new Error('Role dan penjelasan tidak boleh kosong.');
  if (entry.team !== 'good' && entry.eligible !== 'neither') throw new Error('Kandidat Drunk/Red Herring harus bertim Good.');
  night.entries[id] = entry;
  // Changing the roster requires a fresh, explicit draw.
  night.hidden = {};
}

export function drawHidden(night, {drunk, redHerring, distinct = false, drunkMode = 'outsider'}, pick = randomInt) {
  editable(night);
  const candidates = type => Object.entries(night.entries)
    .filter(([,e]) => e.team === 'good' && (e.eligible === type || e.eligible === 'both'))
    .map(([id]) => id);
  const d = drunk ? candidates('drunk') : [null];
  const r = redHerring ? candidates('red-herring') : [null];
  const pairs = d.flatMap(a => r.filter(b => !distinct || !a || !b || a !== b).map(b => [a,b]));
  if (!pairs.length) throw new Error('Kandidat tidak cukup untuk draw ini. Cek eligibility atau nonaktifkan distinct.');
  if(!['condition','outsider'].includes(drunkMode))throw Error('Mode Drunk tidak dikenal.');
  const [a,b] = pairs[pick(pairs.length)];
  night.drunkMode=drunkMode;
  night.hidden = {drunk:a, redHerring:b};
  return night.hidden;
}

export function buildPlan(night) {
  const entries = Object.entries(night.entries);
  if (!entries.length) throw new Error('Belum ada role yang di-assign.');
  if (night.plan) return night.plan;
  const demons = entries.filter(([,e]) => e.team === 'demon');
  const minions = entries.filter(([,e]) => e.team === 'minion');
  if (night.evilCall && (demons.length !== 1 || !minions.length)) throw new Error('Evil Call otomatis memerlukan 1 Demon dan minimal 1 Minion. Untuk pengecualian, matikan Evil Call dan isi info individual.');
  return entries.map(([id,e]) => {
    const lines = ['**First Night — Private Information**', 'Role: ' + e.role, '', ...(e.roleText ? [e.roleText] : []), ...(e.info ? [e.info] : [])];
    if (night.evilCall && e.team === 'minion') {
      lines.push('', '**Evil Call**', 'Demon: <@' + demons[0][0] + '>', 'Other Minions: ' + (minions.filter(([x]) => x !== id).map(([x]) => '<@' + x + '>').join(', ') || 'None'));
    }
    if (night.evilCall && e.team === 'demon') {
      lines.push('', '**Evil Call**', 'Minions: ' + minions.map(([x]) => '<@' + x + '>').join(', '));
      if (night.bluffs) lines.push('Bluffs: ' + night.bluffs);
    }
    const content = lines.join('\n');
    if (content.length > 2000) throw new Error('DM terlalu panjang untuk pemain ' + id + '.');
    return {id, content};
  });
}

export async function deliver(night, send, persist) {
  if (!night.plan) throw new Error('Belum ada rencana pengiriman yang dikonfirmasi.');
  const result = {ok:[],failed:[],skipped:[]};
  for (const {id,content} of night.plan) {
    if (night.sent[id]) { result.skipped.push(id); continue; }
    try { await send(id, content); }
    catch { result.failed.push(id); continue; }
    night.sent[id] = true;
    // A storage failure stops delivery rather than silently risking duplicates.
    await persist();
    result.ok.push(id);
  }
  return result;
}
