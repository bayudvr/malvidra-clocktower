import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { buildScript, decodeScriptLink, nightGuide, roleOptions, suggestScript } from '../src/custom-script.js';
import { catalogEntry, firstNightReference } from '../src/catalog.js';
import { assign, buildPlan, freshNight } from '../src/first-night.js';

const entries = [
  { id: '_meta', name: 'Mixed Script', firstNight: ['dreamer', 'fortuneteller'] },
  'fortuneteller',
  { id: 'dreamer' },
  'chef', 'monk', 'poisoner', 'imp', 'drunk',
  { id: 'watcher', name: 'Watcher', team: 'townsfolk', ability: 'Invented test ability.', otherNight: 5 },
];
const character = (id, name, team, extra) => ({ id, name, team, ability: 'Test ability.', ...extra });
const resources = {
  characters: [
    character('fortuneteller', 'Fortune Teller', 'townsfolk'),
    character('dreamer', 'Dreamer', 'townsfolk', { firstNightReminder: 'Show two characters.' }),
    character('chef', 'Chef', 'townsfolk'),
    character('monk', 'Monk', 'townsfolk'),
    character('poisoner', 'Poisoner', 'minion'),
    character('imp', 'Imp', 'demon'),
    character('drunk', 'Drunk', 'outsider', { setup: true }),
  ],
  nightOrder: { firstNight: ['fortuneteller', 'dreamer'], otherNight: ['dreamer', 'imp'] },
};

test('Script Tool links decode with regular and double URL encoding', () => {
  const payload = gzipSync(JSON.stringify(entries)).toString('base64');
  const encoded = encodeURIComponent(payload);
  for (const value of [encoded, encodeURIComponent(encoded)]) {
    assert.deepEqual(decodeScriptLink('https://script.bloodontheclocktower.com/?script='+value), entries);
  }
  assert.throws(() => decodeScriptLink('https://script.bloodontheclocktower.com.evil.example/?script='+encoded));
  assert.throws(() => decodeScriptLink('https://script.bloodontheclocktower.com/?script=a'), /tidak bisa dibaca/);
  assert.throws(() => buildScript([...entries, 'missing'], resources), /missing/);
});

test('custom script drives role selection, DM contents and a private night guide', () => {
  const script = buildScript(entries, resources);
  assert.deepEqual(script.firstNight, ['dreamer', 'fortune-teller']);
  assert.deepEqual(script.otherNight, ['dreamer', 'imp', 'watcher']);
  assert.deepEqual(roleOptions(script, 'drunk', true), []);
  assert.equal(roleOptions(script, 'fortune', true)[0].value, 'fortune-teller');
  const night = freshNight();
  assign(night, '123', catalogEntry('dreamer', 'Private clue', null, script.roles));
  assert.match(buildPlan(night)[0].content, /Dreamer[\s\S]*Private clue/);
  assert.doesNotMatch(buildPlan(night)[0].content, /Show two characters/);
  assert.match(nightGuide(script, 'firstNight', night.entries).join('\n'), /Dreamer.*<@123>.*Show two characters/);
  assert.doesNotMatch(nightGuide(script, 'firstNight', night.entries).join('\n'), /Fortune Teller/);
});

test('custom suggestions use script roles and avoid unsupported setup changes', () => {
  const script = buildScript(entries, resources);
  const { lineup } = suggestScript(script, 5, false, () => 0);
  assert.deepEqual(lineup.map(role => role.type), ['Townsfolk', 'Townsfolk', 'Townsfolk', 'Minion', 'Demon']);
  assert.ok(lineup.every(role => script.roles.includes(role) && !role.setup && !role.homebrew));
  assert.throws(() => suggestScript(script, 6, false), /Outsider/);
  assert.throws(() => suggestScript(script, 5, true), /Baron/);
});

test('player reference lists script choices without exposing assignments or private clues', () => {
  const script = buildScript(entries, resources);
  const night = freshNight();
  assign(night, '123', catalogEntry('dreamer', 'Dreamer-only clue', null, script.roles));
  assign(night, '456', catalogEntry('imp', 'Imp-only clue', null, script.roles));
  const [dreamer, imp] = buildPlan(night, firstNightReference(script));
  assert.match(dreamer.content, /Good dan Evil.*[\s\S]*\/roles show[\s\S]*\/roles list/);
  assert.match(dreamer.content, /Mixed Script[\s\S]*Watcher/);
  assert.match(imp.content, /Mixed Script[\s\S]*Watcher/);
  assert.doesNotMatch(dreamer.content, /456|Imp-only clue/);
  assert.doesNotMatch(imp.content, /123|Dreamer-only clue/);
});
