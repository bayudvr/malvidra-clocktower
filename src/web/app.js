const $ = id => document.getElementById(id);
const sessionKey = 'malvidra-dashboard';
const dialog = $('action-dialog');
let token = sessionStorage.getItem(sessionKey);
let activeTab = 'overview';
let state;
let working = false;
let refreshSequence = 0;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, action, style = '') {
  const node = el('button', label, style);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

async function api(path, body) {
  const headers = token ? {Authorization: 'Bearer ' + token} : {};
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.error), {status: response.status});
  return data;
}

function showLogin(message) {
  token = null;
  state = null;
  sessionStorage.removeItem(sessionKey);
  if (dialog.open) dialog.close();
  $('view').replaceChildren();
  $('dialog-body').replaceChildren();
  $('dashboard').hidden = true;
  $('login').hidden = false;
  $('login-message').textContent = message;
}

function notify(message) {
  $('alert').hidden = !message;
  $('alert').textContent = message ?? '';
}

function handleError(error) {
  if (error.status === 401 || error.status === 403) showLogin(error.message);
  else notify(error.message);
}

const player = id => state.names[id] ?? 'Pemain ' + id.slice(-6);
const humanText = value => value.replace(/<@!?(\d+)>/g, (_, id) => '@' + player(id))
  .replace(/<#(\d+)>/g, (_, id) => id === state.channelId ? '#' + state.channel : '#' + id)
  .replace(/\*\*/g, '');

function controlButton(control) {
  const style = [1, 3].includes(control.style) ? 'primary' : control.style === 4 ? 'danger' : '';
  const node = button(control.label, () => action({type: 'button', id: control.custom_id}, control.label), style);
  node.disabled = !!control.disabled;
  return node;
}

function actions(...keys) {
  const row = el('div', undefined, 'actions');
  const controls = new Map([...state.controls, ...state.assistant].map(control =>
    [control.custom_id.split(':')[2], control]));
  for (const key of keys) {
    const control = controls.get(key);
    if (control) row.append(controlButton(control));
  }
  return row;
}

function panel(title, ...children) {
  const node = el('section', undefined, 'panel');
  node.append(el('h2', title), ...children);
  return node;
}

function layout(...panels) {
  const node = el('div', undefined, 'layout');
  node.append(...panels.map(children => {
    const column = el('div', undefined, 'stack');
    column.append(...children);
    return column;
  }));
  return node;
}

function playerList() {
  if (!state.roster.length) return el('p', 'Belum ada pemain di lobi atau roster.', 'empty');
  const list = el('ul', undefined, 'list');
  for (const row of state.roster) {
    const item = el('li');
    const identity = el('span', player(row.id));
    identity.append(el('span', row.role ? ' · ' + row.role : ' · Belum mendapat karakter', 'meta'));
    item.append(identity);
    if (row.role) item.append(el('span', row.dead ? 'Mati' : 'Hidup', row.dead ? 'dead' : 'alive'));
    list.append(item);
  }
  return list;
}

function lobbyText() {
  if (!state.lobby) return 'Lobi belum dibuka.';
  return `${state.lobby.count} peserta terdaftar · ${state.lobby.closed ? 'lobi dikunci' : 'pendaftaran terbuka'}`;
}

function timerLabel() {
  if (!state?.timer) return '—';
  const seconds = Math.max(0, Math.ceil((state.timer - Date.now()) / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function overview() {
  const phase = el('section', undefined, 'panel phase');
  phase.dataset.night = String(state.phase.includes('night'));
  const labels = {day: state.day ? 'Day ' + state.day : 'Persiapan', night: 'Night ' + (state.day + 1),
    'partial-night': 'Night · perpindahan belum selesai', 'partial-day': 'Day · perpindahan belum selesai'};
  phase.append(el('div', state.script, 'eyebrow'), el('div', labels[state.phase] ?? state.phase, 'phase-name'),
    el('p', state.channel ? 'Channel publik · #' + state.channel : 'Pilih channel publik di Pengaturan untuk mengirim pesan ke Discord.', 'meta'),
    actions('night', 'day', 'vote', 'timer', 'stoptimer'));
  const stats = el('section', undefined, 'stats');
  for (const [label, value] of [
    ['Peserta', state.lobby?.count ?? state.roster.length],
    ['Pemain hidup', state.roster.filter(row => row.role && !row.dead).length],
    ['Timer diskusi', timerLabel()],
  ]) {
    const stat = el('div', label, 'panel stat');
    const number = el('strong', String(value));
    if (label === 'Timer diskusi') number.id = 'timer-value';
    stat.append(number);
    stats.append(stat);
  }
  return [phase, stats, layout([
    panel('Roster', playerList(), actions('notes', 'status')),
  ], [
    panel('Lobi', el('p', lobbyText(), 'meta'), actions('open', 'close')),
    panel('Voting', votingSummary(), actions('nominate', 'lockvote', 'cancelvote')),
  ])];
}

function lobby() {
  return [layout([
    panel('Lobi', el('p', lobbyText(), 'meta'), actions('open', 'close', 'players')),
    panel('Roster', playerList(), actions('notes', 'status', 'role-guide')),
  ], [
    panel('Bagikan karakter', actions('suggest', 'pick', 'deal', 'traveller', 'lunatic', 'character')),
    panel('First Night', actions('configure', 'draw', 'preview')),
    panel('Catatan pemain', actions('effects', 'reminder')),
  ])];
}

function night() {
  const steps = el('ol', undefined, 'list');
  const current = state.steps.find(step => !step.status);
  for (const step of state.steps) {
    const item = el('li');
    item.dataset.current = String(step === current);
    const name = step.name + (step.id ? ' · ' + player(step.id) : '');
    const status = step.status === 'done' ? 'Selesai' : step.status === 'skip' ? 'Dilewati' : step === current ? 'Sekarang' : '';
    item.append(el('span', name + (step.dead ? ' (mati)' : '')), el('span', status, 'meta'));
    steps.append(item);
  }
  const request = state.request;
  const message = request ? el('p', request.reply
    ? 'Jawaban ' + player(request.recipient) + '\n' + humanText(request.reply)
    : 'Menunggu jawaban ' + player(request.recipient) + (request.question ? '\n' + request.question : ''), 'private-message') : null;
  return [layout([
    panel('Urutan malam', steps.children.length ? steps : el('p', 'Langkah malam muncul setelah fase Night dimulai.', 'empty'),
      actions('visit', 'manual', 'square', 'done', 'skip', 'back')),
  ], [
    panel('Aksi privat', ...(message ? [message] : []),
      actions('request', 'triple', 'clue', 'zero', 'number', 'answer', 'ask', 'yes', 'no', 'ack', 'cancelask', 'dm')),
    panel('Grimoire', actions('notes', 'role-guide', 'effects', 'reminder', 'character', 'table-rules')),
    panel('Pengumuman', actions('announce', 'death')),
  ])];
}

function votingSummary() {
  const ballot = state.ballot;
  return ballot ? el('p', `${player(ballot.nominator)} menominasikan ${player(ballot.nominee)}\nYES ${ballot.yes}/${ballot.threshold} · PASS ${ballot.pass} · Menunggu ${ballot.pending}`, 'private-message')
    : el('p', state.voting.ended ? humanText(state.voting.result) : 'Tidak ada voting aktif.', 'meta');
}

function voting() {
  return [layout([
    panel('Nominasi', votingSummary(), actions('nominate', 'lockvote', 'cancelvote')),
  ], [
    panel('Hasil hari ini', el('p', state.voting.count + ' nominasi selesai', 'meta'), actions('result', 'end', 'death')),
  ])];
}

function settings() {
  return [layout([
    panel('Server Discord', el('p', state.server), el('p', state.channel ? '#' + state.channel : 'Channel publik belum dipilih.', 'meta'),
      actions('public', 'settings')),
    panel('Script', el('p', state.script, 'meta'), actions('script', 'fabled', 'table-rules')),
  ], [
    panel('Ronde', actions('replay', 'reset')),
  ])];
}

const views = {overview, lobby, night, voting, settings};

function render() {
  const nav = document.querySelectorAll('[data-tab]');
  for (const link of nav) {
    if (link.dataset.tab === activeTab) {
      link.setAttribute('aria-current', 'page');
      $('page-title').textContent = link.textContent;
    } else link.removeAttribute('aria-current');
  }
  $('operator').textContent = state.operator;
  $('server').textContent = state.server;
  $('view').replaceChildren(...views[activeTab]());
}

async function refresh() {
  const sequence = ++refreshSequence;
  try {
    const next = await api('state');
    if (sequence !== refreshSequence || !token) return;
    const changed = JSON.stringify(state) !== JSON.stringify(next);
    state = next;
    if (changed) render();
    $('dashboard').hidden = false;
    $('login').hidden = true;
    $('connection').textContent = 'Terhubung';
    $('connection').classList.remove('offline');
  } catch (error) {
    if (sequence !== refreshSequence) return;
    $('connection').textContent = 'Koneksi terputus';
    $('connection').classList.add('offline');
    if ($('dashboard').hidden && error.status !== 401 && error.status !== 403) $('login-message').textContent = error.message;
    else handleError(error);
  }
}

function openDialog(title, content) {
  $('dialog-title').textContent = title;
  $('dialog-body').replaceChildren(content);
  if (!dialog.open) dialog.showModal();
}

function selectField(options, value = '') {
  const node = el('select');
  node.append(new Option('Pilih…', ''));
  for (const option of options) node.append(new Option(option.label, option.value));
  node.value = value;
  return node;
}

function showForm(form) {
  const node = el('form');
  const inputs = new Map();
  for (const field of form.fields) {
    const label = el('label', undefined, 'field');
    label.append(el('span', field.label));
    let input;
    if (field.options) {
      input = selectField(field.options, field.defaults[0]);
      if (field.max > 1) {
        input.multiple = true;
        input.options[0].remove();
        for (const option of input.options) option.selected = field.defaults.includes(option.value);
        label.append(el('span', 'Pilih ' + (field.min === field.max ? field.min : field.min + '–' + field.max) + ' opsi.', 'meta'));
      }
    } else {
      input = el(field.paragraph || field.maxLength > 200 ? 'textarea' : 'input');
      input.minLength = field.minLength;
      input.maxLength = field.maxLength;
      input.placeholder = field.placeholder ?? '';
    }
    input.required = field.required;
    inputs.set(field, input);
    label.append(input);
    node.append(label);
  }
  const submit = el('button', 'Terapkan', 'primary');
  submit.type = 'submit';
  const error = el('p', '', 'alert');
  error.setAttribute('role', 'status');
  node.append(submit, error);
  node.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = Object.create(null);
    for (const [field, input] of inputs) {
      fields[field.id] = field.options ? [...input.selectedOptions].map(option => option.value).filter(Boolean) : input.value;
    }
    submit.disabled = true;
    error.textContent = '';
    await action({type: 'form', id: form.id, fields}, form.title, error);
    submit.disabled = false;
  });
  openDialog(form.title, node);
}

function showReplies(title, replies) {
  const node = el('div', undefined, 'replies');
  for (const reply of replies) {
    if (reply.content) node.append(el('p', humanText(reply.content), 'private-message'));
    for (const embed of reply.embeds) {
      if (embed.title) node.append(el('h2', humanText(embed.title)));
      if (embed.description) node.append(el('p', humanText(embed.description), 'private-message'));
    }
    for (const control of reply.controls) {
      if (control.type === 2) node.append(controlButton(control));
      if (control.type === 3) {
        const select = selectField(control.options);
        select.options[0].textContent = control.placeholder ?? 'Pilih…';
        select.setAttribute('aria-label', select.options[0].textContent);
        select.addEventListener('change', () => {
          if (select.value) action({type: 'select', id: control.custom_id, value: select.value}, title);
        });
        node.append(select);
      }
    }
  }
  openDialog(title, node);
}

async function action(payload, title, fieldError) {
  if (working) return;
  working = true;
  notify('');
  try {
    const result = await api('action', payload);
    if (result.form) showForm(result.form);
    else if (result.replies.length) showReplies(title, result.replies);
    else if (dialog.open) dialog.close();
    await refresh();
  } catch (error) {
    if (fieldError && error.status === 400) fieldError.textContent = error.message;
    else {
      if (dialog.open && error.status !== 401) dialog.close();
      handleError(error);
      if (error.status === 409) await refresh();
    }
  } finally {
    working = false;
  }
}

for (const link of document.querySelectorAll('[data-tab]')) {
  link.addEventListener('click', () => {
    activeTab = link.dataset.tab;
    notify('');
    render();
  });
}
$('close-dialog').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => $('dialog-body').replaceChildren());
$('refresh').addEventListener('click', () => refresh());
$('logout').addEventListener('click', async () => {
  try {
    await api('logout', {});
    showLogin('Sesi ditutup. Gunakan /web untuk masuk lagi.');
  } catch (error) {
    handleError(error);
  }
});

async function signIn(ticket) {
  try {
    const result = await api('login', {ticket});
    token = result.token;
    sessionStorage.setItem(sessionKey, token);
    history.replaceState(null, '', '/');
    await refresh();
  } catch (error) {
    showLogin(error.message);
  }
}

$('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const input = $('login-link');
  const link = input.value.trim().replace(/^<|>$/g, '');
  input.value = '';
  const ticket = URL.canParse(link) ? new URL(link).hash.slice(1) : '';
  if (!/^[\w-]{43}$/.test(ticket)) {
    $('login-message').textContent = 'Salin tautan lengkap dari respons privat /web di Discord.';
    input.focus();
    return;
  }
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  await signIn(ticket);
  if (submit) submit.disabled = false;
});

function start() {
  const ticket = location.hash.slice(1);
  if (ticket) {
    history.replaceState(null, '', '/');
    return signIn(ticket);
  }
  if (token) return refresh();
}
start();
setInterval(() => { if (token && !working) refresh(); }, 4000);
setInterval(() => {
  const clock = $('timer-value');
  if (clock && state) clock.textContent = timerLabel();
}, 1000);
