import {activeEntries,activeEntry} from './active-characters.js';
import {clueSuggestion,clueTypes} from './reminders.js';
import {promptCard,actionLabel} from './messages.js';
import {randomUUID} from 'node:crypto';
import {UserSelectMenuBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,LabelBuilder,ModalBuilder,StringSelectMenuBuilder,TextInputBuilder,TextInputStyle} from 'discord.js';
import {byScript,findRole,scriptKey} from './catalog.js';
import {nightSteps} from './assistant.js';
import {numberActions} from './role-guide.js';

export const currentStep=cfg=>nightSteps(cfg).find(s=>!s.status);
const pairs=clueTypes;
const one='poisoner monk imp butler ravenkeeper sailor exorcist godfather devils-advocate assassin zombuul pukka dreamer snake-charmer witch thief bureaucrat harlot bone-collector professor'.split(' ');
const two=['fortune-teller','chambermaid','innkeeper','shabaloth','seamstress'];
const others=['monk','butler','dreamer','chambermaid','seamstress','thief','bureaucrat'];
const living=['sailor','snake-charmer','devils-advocate','chambermaid','harlot'];
const optional=['courtier','professor','assassin','philosopher','seamstress','bone-collector','pit-hag','po','barber'];
const demons=['fang-gu','vigormortis','no-dashii','vortox'];
export const nightKey=cfg=>{
  const key=activeEntry(cfg.firstNight,currentStep(cfg)?.id)?.roleKey;
  if(scriptKey(cfg.script)==='custom'&&cfg.script.roles.some(r=>r.id===key&&r.homebrew))return undefined;
  return key;
};
const characterPool=(cfg,key)=>byScript(cfg.script).filter(r=>!['philosopher','cerenovus'].includes(key)||r.team==='good');
// Tentukan bentuk aksi dari role yang sedang mendapat giliran, termasuk jumlah target dan penerima.
export function actionSpec(cfg){
  const step=currentStep(cfg);
  if(!step?.id)return {};
  const key=nightKey(cfg);
  if(pairs[key]){
    const options=byScript(cfg.script).filter(r=>r.type===pairs[key]);
    return options.length?{pair:pairs[key]}:{};
  }
  let count=two.includes(key)?2:one.includes(key)||demons.includes(key)?1:0;
  if(['gambler','cerenovus','pit-hag','po'].includes(key))count=1;
  if(key==='barber')count=2;
  const character=['courtier','gambler','cerenovus','pit-hag','philosopher'].includes(key);
  if(!count&&!character)return {};
  if(character&&!characterPool(cfg,key).length)return {};
  const recipient=key==='barber'?activeEntries(cfg.firstNight).find(([,entry])=>entry.team==='demon')?.[0]:step.id;
  return {recipient,count,character,optional:optional.includes(key),key};
}
const text=(id,name,max)=>new LabelBuilder().setLabel(name).setTextInputComponent(
  new TextInputBuilder().setCustomId(id).setStyle(TextInputStyle.Paragraph).setMaxLength(max).setRequired(true));
const menu=(id,label,options,n=1)=>new LabelBuilder().setLabel(label).setStringSelectMenuComponent(
  new StringSelectMenuBuilder().setCustomId(id).setMinValues(n).setMaxValues(n).addOptions(options));
const roleOptions=roles=>roles.map(r=>({label:r.name,value:r.id}));
const characterInput=options=>options.length<=25?menu('character','Pilih karakter',options):
  new LabelBuilder().setLabel('Nama atau ID dari /roles list').setTextInputComponent(
    new TextInputBuilder().setCustomId('character-name').setStyle(TextInputStyle.Short).setMaxLength(80).setRequired(true));
function selectedCharacter(fields,options){
  if(options.length<=25){
    const id=fields.getStringSelectValues('character')[0];
    const match=options.find(o=>o.value===id);
    if(match)return match;
  }else{
    const query=fields.getTextInputValue('character-name').trim().toLowerCase();
    const idMatch=options.find(o=>o.value.toLowerCase()===query);
    if(idMatch)return idMatch;
    const matches=options.filter(o=>o.label.toLowerCase()===query);
    if(matches.length===1)return matches[0];
    if(matches.length>1)throw Error('Nama karakter ambigu. Masukkan ID karakter.');
  }
  throw Error('Pilih karakter yang sesuai dari script aktif.');
}
const requestRoleOptions=request=>roleOptions(request.characters.map(id=>({id,name:request.characterNames?.[id]??findRole(id).name})));
const modal=(id,title)=>new ModalBuilder().setCustomId(id).setTitle(title);
const targetNames=ids=>ids.map(id=>'<@'+id+'>').join(' dan ');

export function storytellerForm(cfg,action,id){
  if(action==='number'){
    const key=nightKey(cfg);
    const spec=Object.hasOwn(numberActions,key)?numberActions[key]:null;
    if(!spec)return;
    return modal(id,'Kirim angka privat').addLabelComponents(new LabelBuilder().setLabel(spec.label)
      .setTextInputComponent(new TextInputBuilder().setCustomId('number').setStyle(TextInputStyle.Short)
        .setPlaceholder('0–'+spec.max).setMaxLength(2).setRequired(true)));
  }
  if(action==='clue'){
    const type=actionSpec(cfg).pair;
    if(!type)return;
    const suggested=clueSuggestion(cfg.firstNight,nightKey(cfg));
    const users=new UserSelectMenuBuilder().setCustomId('pair').setMinValues(2).setMaxValues(2);
    if(suggested)users.setDefaultUsers(...suggested.ids);
    const options=roleOptions(byScript(cfg.script).filter(r=>r.type===type));
    for(const option of options)option.default=option.value===suggested?.role;
    return modal(id,'Petunjuk '+type).addLabelComponents(
      new LabelBuilder().setLabel('Dua nama yang akan ditunjukkan').setUserSelectMenuComponent(users),
      characterInput(options));
  }
  if(action==='answer')return modal(id,'Informasi privat dari ST').addLabelComponents(text('answer','Pesan yang dikirim ke pemain',1500));
  if(action==='ask')return modal(id,'Tanya pemain lewat DM').addLabelComponents(
    new LabelBuilder().setLabel('Penerima dalam roster').setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('player')),
    text('question','Pertanyaan atau instruksi',500));
}
export function responseText(cfg,action,fields){
  if(action==='number'){
    const key=nightKey(cfg);
    const spec=Object.hasOwn(numberActions,key)?numberActions[key]:null;
    if(!spec)throw Error('Langkah ini tidak menerima angka.');
    const raw=fields.getTextInputValue('number').trim();
    if(!/^\d{1,2}$/.test(raw)||Number(raw)>spec.max)throw Error('Masukkan bilangan bulat dari 0 sampai '+spec.max+'.');
    return String(Number(raw));
  }
  if(action==='clue'){
    const ids=[...fields.getSelectedUsers('pair',true).keys()].sort();
    const type=actionSpec(cfg).pair;
    if(!type||new Set(ids).size!==2||ids.some(id=>!cfg.firstNight.entries[id]))
      throw Error('Pilih dua pemain roster dan karakter yang sesuai.');
    const role=selectedCharacter(fields,roleOptions(byScript(cfg.script).filter(r=>r.type===type)));
    return 'Salah satu dari '+targetNames(ids)+' adalah **'+role.label+'**.';
  }
  if(action==='zero'&&nightKey(cfg)==='librarian')return 'Tidak ada Outsider dalam permainan.';
  if(action==='answer'){
    const value=fields.getTextInputValue('answer').trim();
    if(!value)throw Error('Informasi tidak boleh kosong.');
    return value;
  }
  const quick={yes:'YA',no:'TIDAK',ack:'Pilihanmu sudah dicatat oleh Storyteller.'};
  if(!Object.hasOwn(quick,action))throw Error('Respons tidak tersedia.');
  return quick[action];
}
export function makeRequest(cfg,action,fields){
  const step=currentStep(cfg);
  if(cfg.phase!=='night'||cfg.nightRequest)throw Error('Selesaikan permintaan aktif dahulu.');
  const spec=action==='ask'?{recipient:fields.getSelectedUsers('player',true).first().id,
    question:fields.getTextInputValue('question').trim()}:actionSpec(cfg);
  if(!spec.recipient||!cfg.firstNight?.entries[spec.recipient]||action==='ask'&&!spec.question)throw Error('Pilih pemain roster dan isi pertanyaan.');
  if(action==='triple'){
    if(spec.key!=='po')throw Error('Hanya untuk Po.');
    spec.count=3;spec.optional=false;
  }
  // Simpan pengenal permintaan, giliran, dan hari yang harus cocok saat pemain menjawab.
  const request={...spec,nonce:randomUUID(),step:step?.key,day:cfg.dayNumber??0};
  // Saring pilihan target sesuai aturan role sebelum formulir dikirim.
  if(spec.count){
    request.targets=Object.keys(cfg.firstNight.entries).filter(id=>{
      const dead=!!cfg.firstNight.notes?.[id]?.conditions?.dead;
      if(others.includes(spec.key)&&id===spec.recipient)return false;
      if(spec.key==='dreamer'&&activeEntry(cfg.firstNight,id).roleType==='Traveller')return false;
      if(living.includes(spec.key)&&dead)return false;
      if(['professor','bone-collector'].includes(spec.key)&&!dead)return false;
      return true;
    });
    if(request.targets.length<spec.count)throw Error('Target tidak cukup. Periksa status hidup atau gunakan Tanya pemain.');
  }
  if(spec.character){
    const roles=characterPool(cfg,spec.key);
    request.characters=roles.map(r=>r.id);
    if(scriptKey(cfg.script)==='custom')request.characterNames=Object.fromEntries(roles.map(r=>[r.id,r.name]));
  }
  return request;
}
export function promptMessage(cfg,r,scope='act'){
  const button=(action,label)=>new ButtonBuilder().setCustomId('mk:'+scope+':'+r.nonce+':'+action).setLabel(label).setStyle(ButtonStyle.Primary);
  const row=new ActionRowBuilder().addComponents(button('open',r.question?'Jawab':actionLabel(r.key)));
  if(r.optional)row.addComponents(button('pass','Tidak menggunakan'));
  const instructions=r.question??[r.count?'Pilih '+r.count+' pemain':'',r.character?'Pilih satu karakter':''].filter(Boolean).join('. ');
  return {...promptCard(cfg,r,instructions),components:[row]};
}
export function playerForm(r,scope='act'){
  const form=modal('mk:'+scope+':'+r.nonce+':submit','Jawaban untuk Storyteller');
  if(r.question)return form.addLabelComponents(text('reply','Jawabanmu',400));
  if(r.count){
    // Discord membatasi menu ke 25 opsi. Roster yang lebih panjang memakai nomor dari DM.
    if(r.targets.length>25)form.addLabelComponents(text('numbers','Nomor pemain dipisahkan koma, sesuai DM',100));
    else form.addLabelComponents(menu('targets','Pilih '+r.count+' pemain',r.targets.map((value,k)=>({value,label:r.labels[k]})),r.count));
  }
  if(r.characters)form.addLabelComponents(characterInput(requestRoleOptions(r)));
  return form;
}
export function validateRequest(cfg,id,nonce){
  const r=cfg?.nightRequest;
  if(!r||cfg.phase!=='night'||r.day!==(cfg.dayNumber??0)||r.step!==currentStep(cfg)?.key||r.recipient!==id||r.nonce!==nonce||r.reply)
    throw Error('Permintaan ini sudah selesai atau tidak berlaku.');
  return r;
}
export function playerAnswer(r,action,fields){
  if(action==='pass'&&r.optional)return 'Tidak menggunakan kemampuan.';
  if(action!=='submit')throw Error('Pilihan tidak valid.');
  if(r.question){
    const reply=fields.getTextInputValue('reply').trim();
    if(!reply||reply.length>400)throw Error('Isi jawaban dahulu.');
    return reply;
  }
  const parts=[];
  if(r.count){
    const ids=r.targets.length>25?fields.getTextInputValue('numbers').split(',').map(n=>r.targets[Number(n.trim())-1]):fields.getStringSelectValues('targets');
    if(ids.length!==r.count||new Set(ids).size!==r.count||ids.some(id=>!r.targets.includes(id)))throw Error('Periksa jumlah dan pilihan pemain.');
    parts.push(targetNames(ids));
  }
  if(r.characters){
    parts.push(selectedCharacter(fields,requestRoleOptions(r)).label);
  }
  return parts.join(' · ');
}
