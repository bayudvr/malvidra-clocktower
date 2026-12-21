import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {ChannelType, ComponentType, PermissionFlagsBits as P} from 'discord.js';
import {panel, assistantPanel} from './panel.js';
import {nightSteps} from './assistant.js';
import {activeEntry} from './active-characters.js';
import {scriptName} from './catalog.js';
import {tally, resultText} from './ballot.js';
import {components, formFields, webForm, webInteraction} from './web-interaction.js';

const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
]);
const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};
const key = () => randomBytes(32).toString('base64url');
const ticketTime = 5 * 60_000;
const sessionTime = 8 * 60 * 60_000;
const json = (res, code, data) => {
  res.writeHead(code, {'Content-Type': 'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
};
const fail = (res, code, error) => json(res, code, {error});

async function readJSON(req) {
  let input = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    input += chunk;
    if (input.length > 24_000) throw Error('body too large');
  }
  return JSON.parse(input);
}

function stateFor(cfg, timer, guild, member) {
  const channelId = cfg.publicChannel ?? '';
  const publicChannel = guild.channels.cache.get(channelId);
  const entries = cfg.firstNight?.entries ?? {};
  const ids = [...new Set([...Object.keys(entries), ...(cfg.lobby?.players ?? []), ...guild.voiceStates.cache.keys()])];
  const people = ids.filter(id => {
    const candidate = guild.members.cache.get(id);
    return id !== member.id && !candidate?.user.bot && !(cfg.storytellerRole && candidate?.roles.cache.has(cfg.storytellerRole));
  }).map(id => ({value: id, label: guild.members.cache.get(id)?.displayName ?? 'Pemain ' + id.slice(-6)}))
    .sort((a, b) => a.label.localeCompare(b.label, 'id'));
  const names = Object.fromEntries(people.map(({value, label}) => [value, label]));
  const ballot = cfg.voting?.active;
  const votes = ballot ? tally(ballot) : null;
  const request = cfg.nightRequest;
  return {
    phase: cfg.phase,
    day: cfg.dayNumber ?? 0,
    script: scriptName(cfg.script),
    operator: member.displayName,
    server: guild.name,
    channelId,
    channel: channelId ? publicChannel?.name ?? channelId : '',
    lobby: cfg.lobby ? {closed: cfg.lobby.closed, count: cfg.lobby.players.length} : null,
    timer: timer?.endsAt ?? null,
    people,
    names,
    roster: ids.filter(id => Object.hasOwn(entries, id) || cfg.lobby?.players.includes(id)).map(id => ({
      id, role: activeEntry(cfg.firstNight, id)?.role ?? null,
      dead: !!cfg.firstNight?.notes?.[id]?.conditions?.dead,
      sent: !!cfg.firstNight?.sent?.[id],
    })),
    ballot: ballot && {nominee: ballot.nominee, nominator: ballot.nominator, threshold: ballot.threshold,
      yes: votes.yes.length, pass: votes.pass.length, pending: votes.pending.length},
    voting: {count: cfg.voting?.history.length ?? 0, ended: !!cfg.voting?.ended, result: cfg.voting ? resultText(cfg.voting) : ''},
    steps: nightSteps(cfg),
    request: request && {recipient: request.recipient, question: request.question, reply: request.reply},
    controls: components(panel(cfg, timer, channelId)),
    assistant: ballot ? [] : components(assistantPanel(cfg, channelId)),
  };
}

export async function startDashboard({guild, getConfig, getTimer, canManage, handleInteraction, log, port = 4317}) {
  const assets = new Map([...files].map(([route, [file, type]]) =>
    [route, {type, content: readFileSync(new URL('./web/' + file, import.meta.url))}]));
  const tickets = new Map();
  const sessions = new Map();
  const memberLookups = new Map();
  let origin;

  // Nama pemain dari ronde tersimpan mungkin belum masuk cache setelah bot restart.
  async function loadRosterNames(cfg) {
    const ids = new Set([...Object.keys(cfg.firstNight?.entries ?? {}), ...(cfg.lobby?.players ?? [])]);
    const now = Date.now();
    for (const [id, until] of memberLookups) if (until <= now || !ids.has(id)) memberLookups.delete(id);
    await Promise.all([...ids].filter(id => !guild.members.cache.has(id) && !memberLookups.has(id)).map(async id => {
      memberLookups.set(id, now + 60_000);
      await guild.members.fetch(id).catch(() => {});
    }));
  }

  async function route(req, res) {
    for (const [header, value] of Object.entries(headers)) res.setHeader(header, value);
    if (req.headers.host !== new URL(origin).host) return fail(res, 403, 'Alamat dashboard tidak valid.');
    const path = new URL(req.url, origin).pathname;
    const navigation = !path.startsWith('/api/') && req.headers.accept?.includes('text/html');
    const asset = assets.get(path) ?? (navigation ? assets.get('/') : undefined);
    if (req.method === 'GET' && asset) {
      const {type, content} = asset;
      res.writeHead(200, {'Content-Type': type});
      return res.end(content);
    }
    if (req.method === 'POST' && (req.headers.origin !== origin ||
        req.headers['content-type'] !== 'application/json')) return fail(res, 403, 'Permintaan dashboard tidak valid.');

    if (req.method === 'POST' && path === '/api/login') {
      const body = await readJSON(req).catch(() => null);
      const ticket = tickets.get(body?.ticket);
      if (!ticket || ticket.expires <= Date.now()) return fail(res, 401, 'Tautan sudah habis atau sudah dipakai. Jalankan /web lagi.');
      tickets.delete(body.ticket);
      const token = key();
      sessions.set(token, {userId: ticket.userId, expires: Date.now() + sessionTime, extra: new Map()});
      return json(res, 200, {token});
    }
    if (!['/api/state', '/api/action', '/api/logout'].includes(path)) return fail(res, 404, 'Halaman tidak ditemukan.');
    const token = req.headers.authorization?.match(/^Bearer ([\w-]+)$/)?.[1];
    const session = sessions.get(token);
    if (!session || session.expires <= Date.now()) {
      sessions.delete(token);
      return fail(res, 401, 'Sesi berakhir. Buka tautan baru dari /web.');
    }
    if (req.method === 'POST' && path === '/api/logout') {
      sessions.delete(token);
      return json(res, 200, {});
    }
    const member = await guild.members.fetch({user: session.userId, force: true});
    if (!canManage(member)) {
      sessions.delete(token);
      return fail(res, 403, 'Akun ini sudah tidak punya akses Storyteller.');
    }
    const cfg = getConfig();
    if (!cfg) return fail(res, 409, 'Jalankan /setup di Discord terlebih dahulu.');
    await loadRosterNames(cfg);
    const state = stateFor(cfg, getTimer(), guild, member);
    if (req.method === 'GET' && path === '/api/state') return json(res, 200, state);
    if (req.method !== 'POST' || path !== '/api/action') return fail(res, 405, 'Metode tidak didukung.');
    if (session.busy) return fail(res, 409, 'Tunggu aksi sebelumnya selesai.');
    session.busy = true;
    try {
      const body = await readJSON(req).catch(() => null);
      if (!body || typeof body.id !== 'string') return fail(res, 400, 'Aksi tidak valid.');
      const current = new Map([...state.controls, ...state.assistant].map(control => [control.custom_id, control]));
      const original = body.type === 'form' && session.form?.data.id === body.id ? session.form.source : body.id;
      const control = current.get(original) ?? session.extra.get(original);
      if (!control || control.disabled) return fail(res, 409, 'Aksi sudah berubah. Buka ulang dari dashboard.');

      let fields, values;
      if (body.type === 'form' && session.form?.data.id === body.id) {
        fields = formFields(session.form.data, body.fields);
        if (!fields) return fail(res, 400, 'Periksa kembali pilihan dan isian formulir.');
        session.form = null;
      } else if (body.type === 'select' && control.type === ComponentType.StringSelect &&
          control.options.some(option => option.value === body.value)) {
        values = [body.value];
      } else if (body.type !== 'button' || control.type !== ComponentType.Button) {
        return fail(res, 400, 'Aksi tidak valid.');
      }

      const interaction = webInteraction({guild, member, channelId: state.channelId,
        customId: body.id, type: body.type, fields, values});
      await handleInteraction(interaction.i);
      if (interaction.modal) {
        const channels = [...guild.channels.cache.values()]
          .filter(channel => channel.type === ChannelType.GuildText && channel.permissionsFor(member)?.has(P.ViewChannel))
          .map(channel => ({value: channel.id, label: '#' + channel.name}));
        session.form = {source: original, data: webForm(interaction.modal, state.people, channels)};
      }
      if (interaction.replies.some(reply => reply.controls.length)) {
        session.extra = new Map(interaction.replies.flatMap(reply => reply.controls)
          .map(next => [next.custom_id, next]));
      }
      return json(res, 200, {replies: interaction.replies, form: interaction.modal ? session.form.data : null});
    } finally {
      session.busy = false;
    }
  }

  const server = createServer({requestTimeout: 30_000}, (req, res) => {
    route(req, res).catch(err => {
      if (err.code === 10007 && !res.headersSent) return fail(res, 403, 'Akun ini sudah tidak ada di server Discord.');
      log.warn('WEB', 'Permintaan dashboard gagal', err);
      if (!res.headersSent) fail(res, 500, 'Permintaan dashboard gagal. Periksa koneksi bot.');
      else res.end();
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  origin = 'http://127.0.0.1:' + server.address().port;
  return {
    server, origin,
    link(userId) {
      const now = Date.now();
      for (const [id, ticket] of tickets) if (ticket.expires <= now || ticket.userId === userId) tickets.delete(id);
      for (const [id, session] of sessions) if (session.expires <= now) sessions.delete(id);
      const ticket = key();
      tickets.set(ticket, {userId, expires: now + ticketTime});
      return origin + '/#' + ticket;
    },
  };
}
