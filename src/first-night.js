import {isFortuneTeller} from './reminders.js';
import { randomInt, randomUUID } from 'node:crypto';

// Satu sesi menyimpan assignment awal, penanda rahasia, dan progres pengiriman tiap pemain.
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
  if(night.abilityUses)delete night.abilityUses[id];
  // Changing the roster requires a fresh, explicit draw.
  night.hidden = {};
  delete night.reminders;
}

export function drawHidden(night, {drunk, redHerring, distinct = false, drunkMode = 'outsider'}, pick = randomInt) {
  editable(night);
  if(redHerring&&!Object.values(night.entries).some(isFortuneTeller))
    throw Error('Red Herring memerlukan Fortune Teller di roster.');
  const candidates = type => Object.entries(night.entries)
    .filter(([,e]) => (type==='red-herring'&&e.alignment==='good')||
      (e.team==='good'&&(e.eligible===type||e.eligible==='both')&&
        (type!=='drunk'||drunkMode==='condition'||!e.roleType||e.roleType==='Townsfolk')))
    .map(([id]) => id);
  const d = drunk ? candidates('drunk') : [null];
  const r = redHerring ? candidates('red-herring') : [null];
  // Undi dari pasangan kandidat yang valid agar opsi distinct tetap bisa dipenuhi.
  const pairs = d.flatMap(a => r.filter(b => !distinct || !a || !b || a !== b).map(b => [a,b]));
  if (!pairs.length) throw new Error('Kandidat tidak cukup untuk draw ini. Cek eligibility atau nonaktifkan distinct.');
  if(!['condition','outsider'].includes(drunkMode))throw Error('Mode Drunk tidak dikenal.');
  const [a,b] = pairs[pick(pairs.length)];
  night.drunkMode=drunkMode;
  night.hidden = {drunk:a, redHerring:b};
  return night.hidden;
}

export function messageChunks(lines, limit = 1800) {
  const chunks = [];
  let chunk = '';
  for (const line of lines) {
    if (chunk && chunk.length + line.length + 1 > limit) {
      chunks.push(chunk);
      chunk = '';
    }
    chunk = chunk ? chunk+'\n'+line : line;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

// Susun pesan dari role yang dipercaya pemain. Tim aktual menentukan siapa yang menerima Evil Call.
export function buildPlan(night, reference = []) {
  const entries = Object.entries(night.entries);
  if (!entries.length) throw new Error('Belum ada role yang di-assign.');
  if (night.plan) return night.plan;
  const demons = entries.filter(([,e]) => e.team === 'demon');
  const minions = entries.filter(([,e]) => e.team === 'minion');
  if (night.evilCall && (demons.length !== 1 || !minions.length)) throw new Error('Evil Call otomatis memerlukan 1 Demon dan minimal 1 Minion. Untuk pengecualian, matikan Evil Call dan isi info individual.');
  const referenceMessages = messageChunks(reference);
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
    if (content.length > 2000) throw new Error('Pesan terlalu panjang untuk pemain ' + id + '.');
    if (!referenceMessages.length) return {id, content};
    if (referenceMessages.length === 1 && content.length + referenceMessages[0].length + 2 <= 2000)
      return {id, content:content+'\n\n'+referenceMessages[0]};
    return {id, content, followUps:referenceMessages};
  });
}

export async function deliver(night, send, persist) {
  if (!night.plan) throw new Error('Belum ada rencana pengiriman yang dikonfirmasi.');
  const result = {ok:[],failed:[],skipped:[]};
  for (const {id,content,followUps=[]} of night.plan) {
    if (night.sent[id]) { result.skipped.push(id); continue; }
    const messages = [content,...followUps];
    // Mulai dari bagian yang belum tercatat terkirim untuk pemain ini.
    for (let step = night.sentParts?.[id] ?? 0; step < messages.length; step++) {
      try { await send(id, messages[step], step); }
      catch { result.failed.push(id); break; }
      if (step+1 === messages.length) {
        night.sent[id] = true;
        if (night.sentParts) delete night.sentParts[id];
      } else {
        night.sentParts ??= {};
        night.sentParts[id] = step+1;
      }
      // Record each part before continuing so a retry doesn't repeat it.
      await persist();
    }
    if (night.sent[id]) result.ok.push(id);
  }
  return result;
}
