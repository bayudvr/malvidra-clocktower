import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, OverwriteType, PermissionsBitField, PermissionFlagsBits as P } from 'discord.js';
import { sendToCottage, cottageChatPermissions } from '../src/cottage-chat.js';

function fixture() {
  const sent = [];
  const player = { id: 'player' };
  const bot = { id: 'bot' };
  const cfg = { nightCategory: 'night', storytellerRole: 'st-role', cottages: { player: 'cottage' } };
  const overwrites = new Map([['guild', {
    id: 'guild', type: OverwriteType.Role, allow: new PermissionsBitField(), deny: new PermissionsBitField([P.ViewChannel]),
  }]]);
  const channel = {
    type: ChannelType.GuildVoice, parentId: 'night',
    permissionOverwrites: { cache: overwrites },
    members: new Map([[player.id, player]]),
    permissionsFor: () => new PermissionsBitField([P.ViewChannel, ...cottageChatPermissions]),
    send: async message => sent.push(message),
  };
  const guild = {
    id: 'guild',
    voiceStates: { cache: new Map([[player.id, { channelId: 'cottage' }]]) },
    channels: { fetch: async (id, options) => {
      assert.equal(id, 'cottage');
      assert.equal(options.force, true);
      return channel;
    } },
  };
  return { sent, guild, cfg, channel, overwrites, send: () => sendToCottage(guild, cfg, player, bot, 'st', 'Private role') };
}

test('First Night routes to the player’s voice cottage with mentions disabled', async () => {
  const f = fixture();
  await f.send();
  assert.deepEqual(f.sent, [{ content: 'Private role', allowedMentions: { parse: [] } }]);
});

test('First Night withholds private info from a shared or exposed cottage', async () => {
  const f = fixture();
  f.cfg.cottages.other = 'cottage';
  await assert.rejects(f.send, /tidak valid/);
  delete f.cfg.cottages.other;
  f.overwrites.set('public-role', { id: 'public-role', type: OverwriteType.Role, allow: new PermissionsBitField(P.ViewChannel) });
  await assert.rejects(f.send, /orang lain/);
  f.overwrites.delete('public-role');
  f.channel.members.set('other', { id: 'other' });
  await assert.rejects(f.send, /orang lain/);
  assert.equal(f.sent.length, 0);
});

test('First Night waits for the player to be in their cottage and able to read chat', async () => {
  const f = fixture();
  f.guild.voiceStates.cache.get('player').channelId = 'day';
  await assert.rejects(f.send, /berada di cottage/);
  f.guild.voiceStates.cache.get('player').channelId = 'cottage';
  f.channel.permissionsFor = () => new PermissionsBitField([P.ViewChannel, P.SendMessages]);
  await assert.rejects(f.send, /Read Message History/);
  assert.equal(f.sent.length, 0);
});

test('another Storyteller can confirm after a Storyteller ran Night', async () => {
  const f = fixture();
  f.overwrites.set('previous-st', { id: 'previous-st', type: OverwriteType.Member, allow: new PermissionsBitField(P.ViewChannel) });
  f.guild.members = { fetch: async () => ({
    permissions: new PermissionsBitField(),
    roles: { cache: new Set(['st-role']) },
  }) };
  await f.send();
  assert.equal(f.sent.length, 1);
});
