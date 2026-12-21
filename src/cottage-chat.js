import { ChannelType, OverwriteType, PermissionFlagsBits as P } from 'discord.js';

export const cottageChatPermissions = [P.SendMessages, P.ReadMessageHistory];

export async function sendToCottage(guild, cfg, member, bot, controller, content) {
  const id = cfg.cottages?.[member.id];
  if (!id || guild.voiceStates.cache.get(member.id)?.channelId !== id)
    throw Error('Pemain harus berada di cottage miliknya.');

  const channel = await guild.channels.fetch(id, { force: true });
  if (channel?.type !== ChannelType.GuildVoice || channel.parentId !== cfg.nightCategory ||
      Object.entries(cfg.cottages).some(([owner, cottage]) => cottage === id && owner !== member.id))
    throw Error('Cottage tersimpan tidak valid.');

  // Periksa izin channel dan penghuni cottage sebelum mengirim informasi rahasia.
  const overwrites = channel.permissionOverwrites.cache;
  const everyone = overwrites.get(guild.id);
  if (!everyone?.deny.has(P.ViewChannel) || everyone.allow.has(P.ViewChannel))
    throw Error('Akses publik ke cottage harus ditutup.');

  const allowedMembers = new Set([member.id, bot.id, controller]);
  for (const overwrite of overwrites.values()) {
    if (!overwrite.allow.has(P.ViewChannel)) continue;
    if (overwrite.type === OverwriteType.Role && overwrite.id === cfg.storytellerRole) continue;
    if (overwrite.type === OverwriteType.Member) {
      if (allowedMembers.has(overwrite.id)) continue;
      const viewer = await guild.members.fetch({ user: overwrite.id, force: true }).catch(() => null);
      if (viewer && (viewer.permissions.has(P.ManageGuild) || (cfg.storytellerRole && viewer.roles.cache.has(cfg.storytellerRole)))) {
        allowedMembers.add(overwrite.id);
        continue;
      }
    }
    throw Error('Cottage masih dapat diakses orang lain.');
  }
  const unexpectedOccupant = [...channel.members.values()].some(occupant =>
    !allowedMembers.has(occupant.id) && !(cfg.storytellerRole && occupant.roles?.cache?.has(cfg.storytellerRole)));
  if (unexpectedOccupant)
    throw Error('Cottage masih dapat diakses atau ditempati orang lain.');

  if (!channel.permissionsFor(bot)?.has([P.ViewChannel, P.SendMessages]) ||
      !channel.permissionsFor(member)?.has([P.ViewChannel, P.ReadMessageHistory]))
    throw Error('Periksa izin View Channel, Send Messages, dan Read Message History di cottage.');
  // Posisi pemain bisa berubah selama pemeriksaan izin Discord.
  if (guild.voiceStates.cache.get(member.id)?.channelId !== id)
    throw Error('Pemain sudah meninggalkan cottage.');

  await channel.send({ content, allowedMentions: { parse: [] } });
}
