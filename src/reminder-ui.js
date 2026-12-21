import {ActionRowBuilder,LabelBuilder,ModalBuilder,StringSelectMenuBuilder,UserSelectMenuBuilder} from 'discord.js';
import {inventory} from './reminders.js';
import {findRole} from './catalog.js';

export function reminderMenus(cfg){
  const night=cfg.firstNight;
  if(!Object.keys(night?.entries??{}).length)return [];
  const active=new Set([...Object.values(night.entries).map(e=>e.roleKey),...(cfg.fabled??[]),
    ...Object.keys(night.reminders??{}).map(value=>value.split('|')[0])]);
  const options=Object.keys(inventory).filter(key=>active.has(key)||findRole(key).script===(cfg.script??'tb'))
    .sort((a,b)=>Number(active.has(b))-Number(active.has(a))||a.localeCompare(b))
    .map(key=>({label:findRole(key).name,value:key}));
  const rows=[];
  for(let i=0;i<options.length;i+=25){
    const list=options.slice(i,i+25);
    const select=new StringSelectMenuBuilder().setCustomId('mk:tokens:'+night.id+':'+i)
      .setPlaceholder('Reminder · pilih karakter'+(options.length>25?' ('+(i/25+1)+')':'')).addOptions(list);
    rows.push(new ActionRowBuilder().addComponents(select));
  }
  return rows;
}

export function reminderForm(source,session){
  if(!Object.hasOwn(inventory,source))throw Error('Karakter tidak dikenal.');
  const select=(id,name,options)=>new LabelBuilder().setLabel(name).setStringSelectMenuComponent(
    new StringSelectMenuBuilder().setCustomId(id).addOptions(options));
  return new ModalBuilder().setCustomId('mk:marker:'+session+':'+source)
    .setTitle('Reminder · '+findRole(source).name).addLabelComponents(
      select('token','Token',Object.entries(inventory[source]).map(([label,count])=>({label:label+(count>1?' ×'+count:''),value:label}))),
      new LabelBuilder().setLabel('Pemain yang ditandai').setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('player')),
      select('operation','Tindakan',[{label:'Pasang',value:'add'},{label:'Lepas',value:'remove'}]));
}
