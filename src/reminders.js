import {activeEntry} from './active-characters.js';
import {catalogue,findRole} from './catalog.js';

// Inventory by source and copy count. https://release.botc.app/resources/data/roles.json
export const inventory={
  'investigator':{"Minion":1,"Wrong":1},
  'washerwoman':{"Townsfolk":1,"Wrong":1},
  'grandmother':{"Grandchild":1,"Dead":1},
  'librarian':{"Outsider":1,"Wrong":1},
  'sailor':{"Drunk":1},
  'snake-charmer':{"Poisoned":1},
  'mathematician':{"Abnormal":5},
  'fortune-teller':{"Red Herring":1},
  'flowergirl':{"Demon Voted":1,"Demon Not Voted":1},
  'town-crier':{"Minions Not Nominated":1,"Minion Nominated":1},
  'undertaker':{"Died Today":1},
  'innkeeper':{"Safe":2,"Drunk":1},
  'monk':{"Safe":1},
  'gambler':{"Dead":1},
  'exorcist':{"Chosen":1},
  'gossip':{"Dead":1},
  'courtier':{"Drunk 3":1,"Drunk 2":1,"Drunk 1":1,"No Ability":1},
  'philosopher':{"Drunk":1,"Is The Philosopher":1},
  'professor':{"Alive":1,"No Ability":1},
  'artist':{"No Ability":1},
  'slayer':{"No Ability":1},
  'juggler':{"Correct":5},
  'minstrel':{"Everyone Is Drunk":1},
  'tea-lady':{"Cannot Die":2},
  'fool':{"No Ability":1},
  'virgin':{"No Ability":1},
  'butler':{"Master":1},
  'goon':{"Drunk":1},
  'lunatic':{"Chosen":3},
  'drunk':{"Is The Drunk":1},
  'tinker':{"Dead":1},
  'sweetheart':{"Drunk":1},
  'moonchild':{"Dead":1},
  'barber':{"Haircuts Tonight":1},
  'godfather':{"Died Today":1,"Dead":1},
  'poisoner':{"Poisoned":1},
  'devils-advocate':{"Survives Execution":1},
  'witch':{"Cursed":1},
  'cerenovus':{"Mad":1},
  'assassin':{"Dead":1,"No Ability":1},
  'evil-twin':{"Twin":1},
  'scarlet-woman':{"Is The Demon":1},
  'pukka':{"Poisoned":2,"Dead":1},
  'no-dashii':{"Dead":1,"Poisoned":2},
  'imp':{"Dead":1},
  'shabaloth':{"Dead":2,"Alive":1},
  'po':{"Dead":3,"3 Attacks":1},
  'zombuul':{"Died Today":1,"Dead":1},
  'vigormortis':{"Dead":1,"Has Ability":3,"Poisoned":3},
  'vortox':{"Dead":1},
  'fang-gu':{"Dead":1,"Once":1},
  'thief':{"Negative Vote":1},
  'bureaucrat':{"3 Votes":1},
  'barista':{"Sober & Healthy":1,"Acts Twice":1,"?":2},
  'harlot':{"Dead":2},
  'cacklejack':{"Not Me":1},
  'bone-collector':{"No Ability":1,"Has Ability":1},
  'judge':{"No Ability":1},
  'apprentice':{"Is The Apprentice":1},
  'gnome':{"Amigo":1},
  'bishop':{"Nominate Good":1,"Nominate Evil":1},
  'angel':{"Protected":2,"Something Bad":1},
  'deus-ex-fiasco':{"Whoopsie":1},
  'duchess':{"Visitor":2,"False Info":1},
  'fibbin':{"No Ability":1},
  'hells-librarian':{"Something Bad":1},
  'revolutionary':{"Register Falsely?":1,"Aligned":2},
  'spirit-of-ivory':{"No More Evil":1},
  'toymaker':{"Final Night: No Attack":1},
  'seamstress':{"No Ability":1}
};
export const clueTypes={washerwoman:'Townsfolk',librarian:'Outsider',investigator:'Minion'};
const hiddenKeys={drunk:'drunk','fortune-teller':'redHerring'};
export function reminderChoices(query=''){
  const terms=query.toLowerCase().split(/\s+/);
  return Object.entries(inventory).flatMap(([source,labels])=>Object.keys(labels).map(label=>({
    name:findRole(source).name+' · '+label,value:source+'|'+label
  }))).filter(o=>terms.every(term=>o.name.toLowerCase().includes(term))).slice(0,25);
}

export const goodPlayer=e=>e?.alignment?e.alignment==='good':e?.team==='good';
export const isFortuneTeller=e=>e?.roleKey==='fortune-teller'||e?.role?.trim().toLowerCase()==='fortune teller';
export function actualRole(night,id){
  const e=activeEntry(night,id);
  if(!e)return;
  if(!e.revision&&night.hidden?.drunk===id&&night.drunkMode!=='condition')return findRole('drunk');
  if(e.actualRole==='Lunatic')return findRole('lunatic');
  return catalogue.find(role=>role.id===e.roleKey);
}

export function setReminder(night,id,value,active){
  const entry=activeEntry(night,id);
  if(!entry)throw Error('Pilih pemain dari roster First Night.');
  const [source,label,...extra]=value.split('|');
  if(extra.length||!Object.hasOwn(inventory,source)||!Object.hasOwn(inventory[source],label))
    throw Error('Pilih reminder dari daftar resmi.');
  const max=inventory[source][label];
  // Drunk dan Red Herring memakai data penanda yang sama dengan hasil undian First Night.
  const hidden=hiddenKeys[source];
  if(hidden){
    night.hidden??={};
    if(!active){
      if(night.hidden[hidden]!==id)throw Error('Token ini tidak terpasang di pemain tersebut.');
      night.hidden[hidden]=null;
      return;
    }
    if(night.hidden[hidden]&&night.hidden[hidden]!==id)throw Error('Lepas token lama sebelum memasang yang baru.');
    if(source==='drunk'){
      if(entry.roleType!=='Townsfolk'||!goodPlayer(entry))throw Error('Is The Drunk perlu karakter samaran Townsfolk.');
      night.drunkMode='outsider';
    }else{
      if(!goodPlayer(entry))throw Error('Pilih pemain Good untuk Red Herring.');
      if(!Object.keys(night.entries).some(id=>isFortuneTeller(activeEntry(night,id))))throw Error('Belum ada Fortune Teller di roster.');
    }
    night.hidden[hidden]=id;
    return;
  }
  // Token biasa memakai daftar ID pemegang. ID berulang berarti pemain memegang beberapa salinan.
  const tokens=night.reminders??={};
  const ids=tokens[value]??[];
  if(!active){
    const index=ids.indexOf(id);
    if(index<0)throw Error('Token ini tidak terpasang di pemain tersebut.');
    ids.splice(index,1);
    if(!ids.length)delete tokens[value];
    return;
  }
  if(ids.length>=max)throw Error('Semua salinan token ini sudah terpasang. Lepas satu dahulu.');
  if(clueTypes[source]){
    const opposite=label==='Wrong'?clueTypes[source]:'Wrong';
    if(tokens[source+'|'+opposite]?.includes(id))throw Error('Dua nama dalam petunjuk harus berbeda.');
  }
  if(['monk','butler'].includes(source)&&actualRole(night,id)?.id===source)throw Error('Karakter ini harus memilih pemain lain.');
  tokens[value]=[...ids,id];
}

export function reminderLabels(night,id){
  return Object.entries(night.reminders??{}).flatMap(([value,ids])=>{
    const count=ids.filter(x=>x===id).length;
    const [source,label]=value.split('|');
    return count?[findRole(source).name+' · '+label+(count>1?' ×'+count:'')]:[];
  });
}
export function clueSuggestion(night,source){
  const type=clueTypes[source];
  if(!type)return;
  const correct=night.reminders?.[source+'|'+type]?.[0];
  const wrong=night.reminders?.[source+'|Wrong']?.[0];
  if(!night.entries[correct]||!night.entries[wrong]||correct===wrong)return;
  const role=actualRole(night,correct);
  // Never encode which player is marked Wrong in the order of the two names.
  return {ids:[correct,wrong].sort(),role:role?.type===type?role.id:undefined};
}

// Only clear reminders whose boundary is unambiguous. Free-form status notes stay manual.
const dawn=['monk|Safe','innkeeper|Safe'];
const dusk=['poisoner|Poisoned','innkeeper|Drunk','sailor|Drunk','goon|Drunk',
  'butler|Master','witch|Cursed','cerenovus|Mad','devils-advocate|Survives Execution',
  'thief|Negative Vote','bureaucrat|3 Votes','barista|Sober & Healthy','barista|Acts Twice',
  'bone-collector|Has Ability'];
export function expireReminders(night,phase){
  if(!night?.reminders)return;
  for(const key of phase==='day'?dawn:dusk)delete night.reminders[key];
}
