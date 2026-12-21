import {ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags} from 'discord.js';
import {catalogEntry,findRole} from './catalog.js';
import {buildPlan,freshNight} from './first-night.js';
import {makeRequest,playerAnswer,playerForm,promptMessage} from './night-actions.js';
import {card,identity,replyCard} from './messages.js';

const samples={
  washerwoman:'Salah satu dari **Andi dan Budi** adalah **Monk**.',
  librarian:'Salah satu dari **Caca dan Dinda** adalah **Saint**.',
  investigator:'Salah satu dari **Andi dan Caca** adalah **Poisoner**.',
  chef:'1',empath:'1',clockmaker:'2'
};
const roles=['fortune-teller',...Object.keys(samples),'monk','poisoner','imp','chambermaid','gambler','po','shabaloth','dreamer','witch','cerenovus','pit-hag','philosopher'];
export const demoChoices=roles.map(value=>({name:findRole(value).name,value}));
const sessions=new Map();
const names={self:'Kamu',a:'Andi',b:'Budi',c:'Caca',d:'Dinda'};
const tag=payload=>{
  for(const e of payload.embeds)e.author.name='SIMULASI · '+e.author.name;
  return payload;
};
const later=['monk','imp','gambler','po','shabaloth','pit-hag'];

// Deliberately no guild, member list or game store. The only outbound recipient is the caller.
export async function startDemo(user,key='fortune-teller'){
  if(!roles.includes(key))throw Error('Karakter tes tidak tersedia.');
  const entry=catalogEntry(key);
  const night=freshNight();
  night.entries.self=entry;
  const intro=identity(entry,buildPlan(night)[0].content);
  const cfg={phase:'night',dayNumber:later.includes(key)?1:0,script:findRole(key).script,
    nightLog:{minioninfo:'done',demoninfo:'done'},firstNight:night};
  for(const id of ['a','b','c','d'])night.entries[id]={};
  if(samples[key]){
    const info=replyCard(cfg,entry,samples[key],'answer');
    await user.send(tag({...intro,embeds:[...intro.embeds,...info.embeds]}));
    sessions.delete(user.id);
    return;
  }
  const r=makeRequest(cfg,'request');
  if(r.targets)r.labels=r.targets.map(id=>names[id]);
  const prompt=promptMessage(cfg,r,'demo');
  await user.send(tag({...prompt,embeds:[...intro.embeds,...prompt.embeds]}));
  sessions.set(user.id,{cfg,entry,r,expires:Date.now()+15*60000});
}

export async function handleDemo(i){
  const [,,nonce,action]=i.customId.split(':');
  const session=sessions.get(i.user.id);
  const invalid=()=>i.reply({content:'Simulasi sudah berakhir. Jalankan /testdm lagi.',flags:MessageFlags.Ephemeral});
  if(!session||session.r.nonce!==nonce||Date.now()>=session.expires)return invalid();
  const {cfg,entry,r}=session;
  if(!r.reply){
    if(action==='open')return i.showModal(playerForm(r,'demo'));
    const reply=playerAnswer(r,action,i.fields).replace(/<@(self|[abcd])>/g,(_,id)=>names[id]);
    const choices=r.key==='fortune-teller'?[['yes','Ya'],['no','Tidak']]:[['ack','Dicatat']];
    const row=new ActionRowBuilder().addComponents(choices.map(([key,label])=>new ButtonBuilder()
      .setCustomId('mk:demo:'+nonce+':'+key).setLabel(label).setStyle(ButtonStyle.Primary)));
    r.reply=reply;
    try{
      return await i.update({...tag(card('📜  Giliranmu sebagai Storyteller','Pilihan pemain: **'+reply+'**\nPilih respons untuk melihat DM hasilnya.','st')),components:[row]});
    }catch(err){delete r.reply;throw err;}
  }
  if(!(r.key==='fortune-teller'?['yes','no']:['ack']).includes(action))return invalid();
  const response=replyCard(cfg,entry,'Pilihanmu sudah dicatat oleh Storyteller.',action,r);
  await i.update({...tag(response),components:[]});
  if(sessions.get(i.user.id)===session)sessions.delete(i.user.id);
}
