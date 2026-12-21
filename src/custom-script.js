import { gunzipSync } from 'node:zlib';
import { randomInt } from 'node:crypto';
import { roles, catalogue, findRole } from './catalog.js';
import { composition } from './setup-advisor.js';

const scriptOrigin = 'https://script.bloodontheclocktower.com';
const dataOrigin = 'https://release.botc.app/resources/data/';
const types = ['Townsfolk', 'Outsider', 'Minion', 'Demon', 'Traveller', 'Fabled', 'Loric'];
const officialId = id => id.replaceAll('-', '');
export const defaultScript = { name: 'Trouble Brewing', roles };
const builtIn = new Map(catalogue.map(role => [officialId(role.id), role]));

export function decodeScriptLink(link) {
  let url;
  try { url = new URL(link); }
  catch { throw Error('Tempel link dari tombol Copy Script Link.'); }
  if (url.origin !== scriptOrigin || url.pathname !== '/' || url.username || url.password)
    throw Error('Gunakan link dari Script Tool resmi.');
  // Parameter script menyimpan data JSON yang dikompresi gzip dan dikodekan dengan base64.
  let payload = url.searchParams.get('script');
  if (!payload) throw Error('Link belum memuat script. Klik Copy Script Link di Script Tool.');
  try {
    if (payload.includes('%')) payload = decodeURIComponent(payload);
    payload = payload.replaceAll(' ', '+');
    if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(payload) || payload.length > 6000) throw Error();
    return JSON.parse(gunzipSync(Buffer.from(payload, 'base64'), { maxOutputLength: 256_000 }).toString('utf8'));
  } catch {
    throw Error('Isi link script tidak bisa dibaca. Salin ulang lewat Copy Script Link.');
  }
}

export async function fetchScriptResources(request = fetch) {
  try {
    const [characters, nightOrder] = await Promise.all(['roles.json', 'nightsheet.json'].map(async filename => {
      const response = await request(dataOrigin + filename, { signal: AbortSignal.timeout(8000), redirect: 'error' });
      if (!response.ok) throw Error();
      return response.json();
    }));
    if (!Array.isArray(characters) || !Array.isArray(nightOrder?.firstNight) || !Array.isArray(nightOrder?.otherNight))
      throw Error();
    return { characters, nightOrder };
  } catch {
    throw Error('Data role resmi tidak bisa dimuat. Coba import lagi sebentar lagi.');
  }
}

function cleanText(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

export function buildScript(entries, { characters, nightOrder }) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 151)
    throw Error('Daftar karakter script tidak valid.');
  const metadata = entries.find(entry => entry?.id === '_meta');
  const catalog = new Map(characters.map(character => [character.id, character]));
  const roleMap = new Map();
  const unknown = new Set();
  for (const entry of entries) {
    const id = typeof entry === 'string' ? entry : entry?.id;
    if (id === '_meta') continue;
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,50}$/.test(id)) throw Error('Ada ID karakter yang tidak valid.');
    const official = catalog.get(id) ?? catalog.get(officialId(id));
    const inline = typeof entry === 'object' && ('ability' in entry || 'team' in entry || 'name' in entry);
    const data = inline ? entry : official;
    const type = types.find(label => label.toLowerCase() === data?.team);
    const name = cleanText(data?.name, 80);
    const ability = cleanText(data?.ability, 350);
    if (!type || !name || !ability) {
      unknown.add(id);
      continue;
    }
    const base = inline ? undefined : builtIn.get(officialId(official.id));
    const key = base?.id ?? (inline ? id : official.id);
    if (roleMap.has(key)) throw Error('Karakter duplikat: '+key);
    const team = ['Townsfolk', 'Outsider'].includes(type) ? 'good' : ['Minion', 'Demon'].includes(type) ? type.toLowerCase() : 'other';
    roleMap.set(key, {
      id: key, sourceId: inline ? id : official.id, name, type, team,
      summary: base?.summary ?? ability,
      url: inline ? null : 'https://wiki.bloodontheclocktower.com/' + encodeURIComponent(name.replaceAll(' ', '_')),
      selectable: !['Fabled', 'Loric'].includes(type) && !(id === 'drunk' && type === 'Outsider'),
      firstNightReminder: cleanText(data.firstNightReminder, 450),
      otherNightReminder: cleanText(data.otherNightReminder, 450),
      firstNight: Number.isFinite(data.firstNight) ? data.firstNight : 0,
      otherNight: Number.isFinite(data.otherNight) ? data.otherNight : 0,
      reminderNames: [...new Set([...(Array.isArray(data.reminders)?data.reminders:[]),
        ...(Array.isArray(data.remindersGlobal)?data.remindersGlobal:[])].map(value=>cleanText(value,80)).filter(Boolean))].slice(0,20),
      setup: data.setup === true || /\[[^\]]+\]\s*$/.test(ability),
      homebrew: inline,
    });
  }
  if (unknown.size) throw Error('Karakter belum bisa dibaca: '+[...unknown].slice(0, 12).join(', ')+'. Pastikan karakter homebrew memuat nama, tim, dan ability.');
  if (!roleMap.size) throw Error('Script belum berisi karakter.');
  const scriptRoles = [...roleMap.values()];
  // Pakai urutan bawaan link jika tersedia, lalu tambahkan karakter yang punya posisi malam sendiri.
  const orderFor = phase => {
    const ordered = Array.isArray(metadata?.[phase]) ? metadata[phase] : nightOrder[phase];
    const known = ordered.flatMap(id => {
      const role = scriptRoles.find(character => character.sourceId === id || character.id === id);
      return role ? [role.id] : [];
    });
    const extras = scriptRoles.filter(role => !known.includes(role.id) && role[phase] > 0)
      .sort((a, b) => a[phase] - b[phase]).map(role => role.id);
    return [...new Set([...known, ...extras])];
  };
  return {
    name: cleanText(metadata?.name, 100) || 'Custom Script',
    author: cleanText(metadata?.author, 100),
    roles: scriptRoles,
    firstNight: orderFor('firstNight'),
    otherNight: orderFor('otherNight'),
  };
}

export function roleOptions(script, query, selectableOnly) {
  const search = query.trim().toLowerCase();
  return script.roles.filter(role => (!selectableOnly || role.selectable) &&
    (role.name.toLowerCase().includes(search) || role.id.includes(search)))
    .slice(0, 25).map(role => ({name: role.name + ' · ' + role.type, value: role.id}));
}

export function nightGuide(script, phase, roster) {
  const reminder = phase + 'Reminder';
  const ordered = script[phase].map(id => findRole(id, script.roles));
  const lines = [
    '**'+script.name+' · '+(phase === 'firstNight' ? 'First Night' : 'Other Nights')+'**',
    'Panduan urutan bangun. Storyteller mengatur target, status, kematian, informasi, dan pengecualian di grimoire.',
  ];
  const entries = Object.entries(roster ?? {});
  const relevant = ordered.filter(role => !entries.length || ['Fabled', 'Loric'].includes(role.type) ||
    entries.some(([, entry]) => entry.roleKey === role.id || entry.role.toLowerCase() === role.name.toLowerCase()));
  lines.push(...relevant.map((role, index) => {
    const players = entries.filter(([, entry]) => entry.roleKey === role.id || entry.role.toLowerCase() === role.name.toLowerCase())
      .map(([id]) => '<@'+id+'>').join(', ');
    return (index+1)+'. **'+role.name+'**'+(players ? ' · '+players : '')+' — '+(role[reminder] || role.summary);
  }));
  if (!relevant.length) lines.push('Belum ada role dengan langkah malam ini pada daftar tersebut.');
  const unordered = script.roles.filter(role => role[reminder] && !ordered.includes(role) &&
    (!entries.length || entries.some(([, entry]) => entry.roleKey === role.id || entry.role.toLowerCase() === role.name.toLowerCase())));
  if (unordered.length) lines.push('Cek posisi di night sheet untuk '+unordered.map(role => role.name).join(', ')+'.');
  return lines;
}

export function suggestScript(script, players, baron, pick = randomInt) {
  const counts = composition(players, baron);
  const selectedBaron = script.roles.find(role => role.id === 'baron' && !role.homebrew && role.type === 'Minion');
  if (baron && !selectedBaron) throw Error('Baron resmi tidak ada di script aktif.');
  // Saran otomatis memakai karakter standar tanpa pengubah setup. Baron ditangani tersendiri.
  const pool = script.roles.filter(role => role.selectable && !role.setup && !role.homebrew);
  const choose = (items, count, type) => {
    const candidates = [...items];
    if (candidates.length < count) throw Error('Slot '+type+' butuh '+count+' karakter yang bisa disarankan. Susun lineup manual lewat /firstnight pick untuk setup khusus.');
    return Array.from({length: count}, () => candidates.splice(pick(candidates.length), 1)[0]);
  };
  const lineup = ['Townsfolk', 'Outsider', 'Minion', 'Demon'].flatMap(type => {
    const includeBaron = type === 'Minion' && baron;
    const selected = choose(pool.filter(role => role.type === type && role !== selectedBaron),
      counts[type.toLowerCase()] - Number(includeBaron), type);
    if (includeBaron) selected.push(selectedBaron);
    return selected;
  });
  const unusedGood = pool.filter(role => role.team === 'good' && !lineup.includes(role));
  const bluffs = players >= 7 ? choose(unusedGood, Math.min(3, unusedGood.length), 'Bluff') : [];
  return { lineup, bluffs };
}
