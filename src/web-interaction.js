import {ComponentType} from 'discord.js';

export function components(payload) {
  return (payload?.components ?? []).flatMap(row => (row.toJSON?.() ?? row).components ?? []);
}

export function webForm(modal, people, channels) {
  const data = modal.toJSON();
  return {
    id: data.custom_id, title: data.title,
    fields: data.components.map(({label, component}) => ({
      id: component.custom_id,
      label,
      type: component.type,
      paragraph: component.style === 2 && component.type === ComponentType.TextInput,
      required: component.required !== false,
      min: component.min_values ?? (component.required === false ? 0 : 1),
      max: component.max_values ?? 1,
      minLength: component.min_length ?? 0,
      maxLength: component.max_length ?? 4000,
      placeholder: component.placeholder,
      options: component.type === ComponentType.UserSelect ? people :
        component.type === ComponentType.ChannelSelect ? channels : component.options,
      defaults: component.default_values?.map(item => item.id) ??
        component.options?.filter(option => option.default).map(option => option.value) ?? [],
    })),
  };
}

// Validasi data form web seperti pilihan yang dibatasi oleh formulir Discord.
export function formFields(form, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const values = new Map();
  for (const field of form.fields) {
    const value = Object.hasOwn(input, field.id) ? input[field.id] : undefined;
    if (field.type === ComponentType.TextInput) {
      if (typeof value !== 'string' || (field.required && !value.trim()) ||
          value.length < field.minLength || value.length > field.maxLength) return null;
    } else if (!Array.isArray(value) || value.length < field.min || value.length > field.max ||
        new Set(value).size !== value.length ||
        value.some(id => !field.options.some(option => option.value === id))) {
      return null;
    }
    values.set(field.id, value);
  }
  const selected = id => {
    const ids = values.get(id) ?? [];
    const users = new Map(ids.map(value => [value, {id: value}]));
    users.first = () => users.values().next().value;
    return users;
  };
  return {
    getTextInputValue: id => values.get(id) ?? '',
    getStringSelectValues: id => values.get(id) ?? [],
    getSelectedUsers: selected,
    getSelectedChannels: selected,
  };
}

// Pertahankan handler game yang sama. Balasan privat dikumpulkan untuk browser.
export function webInteraction({guild, member, channelId, customId, type, fields, values}) {
  const replies = [];
  let modal;
  const capture = async payload => {
    const controls = components(payload);
    if (controls.some(control => control.custom_id?.startsWith('mk:desk:'))) return;
    const content = typeof payload === 'string' ? payload : payload?.content;
    const embeds = (payload?.embeds ?? []).map(embed => embed.toJSON?.() ?? embed);
    if (content || controls.length || embeds.length) replies.push({content, controls, embeds});
  };
  const i = {
    guild, guildId: guild.id, member, user: member.user, memberPermissions: member.permissions,
    channelId, customId, fields, values, web: true,
    inGuild: () => true,
    isButton: () => type === 'button',
    isModalSubmit: () => type === 'form',
    isStringSelectMenu: () => type === 'select',
    isAutocomplete: () => false,
    isChatInputCommand: () => false,
    deferUpdate: async () => {},
    deferReply: async () => {},
    reply: capture,
    editReply: capture,
    followUp: capture,
    showModal: async value => { modal = value; },
  };
  return {i, replies, get modal() { return modal; }};
}
