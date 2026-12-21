import {activeEntry} from './active-characters.js';
import {customReminderLabels,expiryChoices} from './tracked-reminders.js';
import {conditionLines,effects,playerMarkers} from './story-notes.js';
import {actionSpec,nightKey} from './night-actions.js';
import {activeTableRules,numberActions,playerRoleGuide} from './role-guide.js';
import {assistantVersion,nightSteps,remainingPlayers,announcements} from './assistant.js';
import {ChannelSelectMenuBuilder,ChannelType,ActionRowBuilder,ButtonBuilder,ButtonStyle as Style,ModalBuilder,LabelBuilder,
  TextInputBuilder,TextInputStyle,UserSelectMenuBuilder,StringSelectMenuBuilder} from 'discord.js';
import {roleChoices,scriptChoices,choices,catalogue,findRole,travellersFor,byScript,scriptKey,scriptName,scriptPanelKey} from './catalog.js';

// Tampilkan kontrol yang relevan dengan fase, kesiapan roster, dan status voting.
export function panel(cfg,timer,channelId){
  const script=scriptKey(cfg.script);
  const options=roleChoices(false,cfg.script);
  const hasLunatic=byScript(cfg.script).some(role=>role.id==='lunatic'&&!role.homebrew);
  const day=cfg.phase==='day', active=cfg.voting?.active, ended=cfg.voting?.ended;
  const night=cfg.firstNight, ids=Object.keys(night?.entries??{});
  const travellers=ids.filter(id=>activeEntry(night,id).roleType==='Traveller').length;
  const dead=ids.filter(id=>night.notes?.[id]?.conditions?.dead).length;
  const lobby=cfg.lobby, locked=lobby?.closed;
  const button=(action,label,style=Style.Secondary,disabled=false)=>new ButtonBuilder()
    .setCustomId('mk:desk:'+action+':'+(cfg.gameId??'initial')+':'+(active?.id??'none')+':'+scriptPanelKey(cfg.script)).setLabel(label).setStyle(style).setDisabled(Boolean(disabled));
  const row=(...buttons)=>new ActionRowBuilder().addComponents(buttons);
  const rows=[
    row(button('refresh','Perbarui'),button('players','Pemain'),button('notes','Grimoire'),button('status','Status hidup',Style.Secondary,!ids.length||active),button('tools','Asisten ST',Style.Primary,active)),
  ];
  if(day&&!active&&!night?.plan){
    const canOpen=!locked&&!ids.length;
    rows.push(row(...(canOpen?[button('open',lobby?'Kirim ulang lobi':'Buka lobi',Style.Success)]:[]),
      ...(lobby&&!locked?[button('close','Kunci lobi',Style.Secondary,!lobby.players.length)]:[]),
      button('suggest','Saran role'),button('traveller','Traveller'),button('pick','Pilih role',Style.Primary,!options.length||options.length>25||lobby&&!lobby.players.length)));
  }
  if(!active)rows.push(row(
    ...(day||cfg.phase==='partial-night'?[button('night','Night',Style.Primary,lobby&&!lobby.players.length)]:[]),
    button('day',day?'Kembali ke Square':'Day',Style.Success),
    button('preview','Preview First Night',Style.Secondary,!ids.length),
    ...(day?[timer?button('stoptimer','Stop timer',Style.Danger):button('timer','Timer'),button('vote','Kumpulkan')]:[])));
  if(day)rows.push(row(...(!active&&!ended?[button('nominate','Nominasi',Style.Primary,ids.length-travellers<5)]:[]),
    ...(active?[button('lockvote','Kunci voting',Style.Success),button('cancelvote','Batalkan voting',Style.Danger)]:[]),
    ...(lobby?.players.length&&!active?[button('replay','Main lagi',Style.Success)]:[]),
    button('result','Hasil'),...(!ended&&!active?[button('end','Tutup nominasi',Style.Secondary,!ids.length)]:[])));
  rows.push(row(
    ...(!night?.plan&&!active&&day&&!ids.length?[button('script','Pilih script')]:[]),
    button('fabled','Fabled'),
    ...(!night?.plan&&!active?[button('configure','Evil Call'),
      ...(script==='tb'?[button('draw','Undi penanda',Style.Secondary,!ids.length)]:[]),
      ...(hasLunatic?[button('lunatic','Lunatic')]:[])]:[]),
    button('reset','Akhiri game',Style.Danger,!day||active)));
  const phase=day?(cfg.dayNumber?'Day '+cfg.dayNumber:'Day · Persiapan'):cfg.phase==='night'?'Night '+((cfg.dayNumber??0)+1):cfg.phase;
  return {content:[
    '**MALVIDRA  ·  Storyteller**     '+phase,
    scriptName(cfg.script)+' · Fabled: '+(cfg.fabled?.map(id=>findRole(id).name).join(', ')||'—'),
    lobby?'Lobi '+(locked?'terkunci':'terbuka')+' · '+lobby.players.length+' peserta':cfg.playerRole?'Filter <@&'+cfg.playerRole+'>':'Filter voice Daytime',
    'Roster '+ids.length+' (Traveller '+travellers+')   ·   Hidup '+(ids.length-dead)+'   ·   Mati '+dead,
    'Timer '+(timer?'<t:'+Math.ceil(timer.endsAt/1000)+':R>':'nonaktif')+'   ·   '+(active?'Voting untuk <@'+active.nominee+'>':ended?'Nominasi ditutup':'Tidak ada voting aktif'),
    'Lobi, voting dan pengumuman timer dikirim ke <#'+(cfg.publicChannel??channelId)+'>. Gunakan Perbarui setelah perubahan dari luar panel.',
    ...(options.length>25&&day&&!active&&!night?.plan?['Gunakan /firstnight pick untuk daftar karakter yang panjang.']:[]),
    ...(!day?['Gunakan Day sebelum mengakhiri game.']:[])
  ].join('\n'),components:rows,allowedMentions:{parse:[]}};
}

const label=name=>new LabelBuilder().setLabel(name);
const user=(id,name,required=true)=>label(name).setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId(id).setRequired(required));
const field=(id,name,max,required=true)=>label(name).setTextInputComponent(new TextInputBuilder()
  .setCustomId(id).setStyle(TextInputStyle.Short).setMaxLength(max).setRequired(required));
const select=(id,name,choices)=>label(name).setStringSelectMenuComponent(new StringSelectMenuBuilder()
  .setCustomId(id).addOptions(choices.map(({name,value})=>({label:name,value,default:value==='manual'}))));
export function panelModal(action,id,cfg){
  const script=cfg?.script??id.split(':')[5]??'tb';
  const modal=title=>new ModalBuilder().setTitle(title).setCustomId(id);
  switch(action){
    case 'public':return modal('Channel publik game').addLabelComponents(
      label('Channel teks yang bisa dilihat semua pemain').setChannelSelectMenuComponent(
        new ChannelSelectMenuBuilder().setCustomId('channel').addChannelTypes(ChannelType.GuildText).setRequired(true)));
    case 'role-guide':return modal('Panduan dan catatan role').addLabelComponents(
      user('player','Pilih pemain di roster'),
      select('operation','Tindakan',[{name:'Lihat panduan',value:'show'},
        {name:'Catat kemampuan sekali pakai',value:'used'},{name:'Hapus catatan sekali pakai',value:'clear'}]));
    case 'effects':return modal('Terapkan efek ke pemain').addLabelComponents(
      user('player','Pilih pemain di roster'),
      select('effect','Efek yang dicatat',[...['poisoned','drunk','protected','dead','ability-used','ghost-vote-used'].map(value=>({value,name:effects[value].name})),
        {name:'Tim Good',value:'good'},{name:'Tim Evil',value:'evil'}]),
      select('operation','Tindakan',[{name:'Terapkan',value:'apply'},{name:'Lepas atau pulihkan',value:'clear'}]),
      field('source','Sumber efek (opsional)',100,false),
      select('expiry','Berlaku sampai',expiryChoices));
    case 'reminder':return modal('Reminder pemain atau meja').addLabelComponents(
      user('player','Pemain (kosongkan untuk reminder meja)',false),
      select('operation','Tindakan',[{name:'Lihat reminder pemain',value:'show'},
        {name:'Pasang atau perbarui',value:'apply'},{name:'Lepas reminder',value:'clear'}]),
      field('label','Nama reminder (boleh kosong untuk Lihat)',80,false),
      field('source','Sumber reminder (opsional)',100,false),
      select('expiry','Berlaku sampai',expiryChoices));
    case 'character':return modal('Ubah karakter aktif').addLabelComponents(
      user('player','Pilih pemain di roster'),
      field('role','Nama atau ID karakter dari /roles list',80));
    case 'manual':return modal('Kunjungi cottage').addLabelComponents(user('player','Pemain'));
    case 'dm':return modal('Kirim pesan privat').addLabelComponents(user('player','Penerima dari roster'),
      label('Pesan langsung ke pemain').setTextInputComponent(new TextInputBuilder().setCustomId('text').setStyle(TextInputStyle.Paragraph).setMaxLength(1800).setRequired(true)));
    case 'deal':{
      const options=roleChoices(false,script);
      if(!options.length||options.length>25)return;
      return modal('Acak untuk peserta tanpa role').addLabelComponents(
        label('Pilih komposisi karakter').setStringSelectMenuComponent(new StringSelectMenuBuilder()
          .setCustomId('roles').setMinValues(1).setMaxValues(options.length)
          .addOptions(options.map(r=>({label:r.name,value:r.value})))));
    }
    case 'announce':return modal('Kirim pengumuman publik').addLabelComponents(select('message','Pengumuman',Object.entries(announcements).map(([value,name])=>({value,name}))));
    case 'death':return modal('Umumkan kematian atau eksekusi').addLabelComponents(user('player','Pemain'),
      select('cause','Pesan publik',[{name:'Meninggal dunia',value:'dead'},{name:'Dieksekusi dan mati',value:'executed'},{name:'Dieksekusi tetapi selamat',value:'survived'}]));
    case 'script':return modal('Pilih script').addLabelComponents(select('script','Script untuk game ini',scriptChoices));
    case 'fabled':return modal('Aturan tambahan').addLabelComponents(
      label('Pilih semua yang aktif atau hanya Nonaktif').setStringSelectMenuComponent(new StringSelectMenuBuilder()
        .setCustomId('fabled').setMinValues(1).setMaxValues(14).addOptions({label:'Nonaktif',value:'none'},
          ...catalogue.filter(r=>r.type==='Fabled').map(r=>({label:r.name,value:r.id})))));
    case 'traveller':return modal('Traveller').addLabelComponents(user('player','Pemain'),
      select('role','Traveller',choices(travellersFor(script))),
      select('alignment','Tim rahasia',[{name:'Good',value:'good'},{name:'Evil',value:'evil'}]),
      field('info','Info privat, misalnya identitas Demon',1000,false));
    case 'lunatic':{
      const demons=byScript(script).filter(r=>r.type==='Demon'&&r.selectable);
      return modal('Lunatic').addLabelComponents(user('player','Pemain'),
        demons.length>=1&&demons.length<=25?select('role','Demon yang dilihat pemain',choices(demons)):
          field('demon-id','ID karakter Demon di script',50),
        field('info','Informasi samaran untuk DM',1000,false));
    }
    case 'configure':return modal('Evil Call').addLabelComponents(
      select('evil','Bagikan identitas tim Evil otomatis?',[{name:'Ya',value:'yes'},{name:'Tidak',value:'no'}]),
      field('bluffs','Bluff Demon (kosongkan untuk menghapus)',200,false));
    case 'draw':return modal('Undi ulang penanda rahasia').addLabelComponents(
      select('drunk','Drunk',[{name:'Tidak',value:'no'},{name:'Outsider (resmi)',value:'outsider'},{name:'House rule Malvidra · permanen',value:'condition'}]),
      select('red','Red Herring',[{name:'Tidak',value:'no'},{name:'Ya, boleh sama dengan Drunk',value:'yes'},{name:'Ya, harus berbeda',value:'distinct'}]));
    case 'timer':return modal('Timer diskusi').addLabelComponents(field('minutes','Durasi dalam menit (1–30)',2));
    case 'nominate':return modal('Nominasi publik').addLabelComponents(user('nominator','Pengusul'),user('nominee','Tertuduh'));
    case 'pick':{
      const options=roleChoices(false,script);
      if(!options.length||options.length>25)return;
      return modal('Karakter First Night').addLabelComponents(user('player','Pemain'),
        select('role','Karakter yang dilihat pemain',options),field('info','Informasi tambahan privat',1000,false));
    }
    case 'status':return modal('Status pemain').addLabelComponents(user('player','Pemain'),select('life','Status',[{name:'Mati',value:'dead'},{name:'Hidup',value:'alive'}]));
    case 'replay':return modal('Ronde baru dengan pemain yang sama').addLabelComponents(field('confirm','Ketik REPLAY untuk hapus data ronde lama',6));
    case 'reset':return modal('Akhiri game dan hapus data').addLabelComponents(field('confirm','Ketik RESET untuk hapus data dan cottage',5));
  }
}

export function assistantPanel(cfg,channelId){
  const steps=nightSteps(cfg);
  const index=steps.findIndex(s=>!s.status);
  const current=steps[index];
  const remaining=remainingPlayers(cfg).length;
  const night=cfg.phase==='night';
  const request=cfg.nightRequest;
  const spec=actionSpec(cfg);
  const key=nightKey(cfg);
  const guide=current?.id?playerRoleGuide(cfg,current.id):null;
  const tableReminders=customReminderLabels(cfg.firstNight,null).length;
  const currentReminders=current?.id?playerMarkers(cfg.firstNight,current.id).length+
    conditionLines(cfg.firstNight.notes?.[current.id]?.conditions??{}).length:0;
  const hint=spec.pair?'Kirim petunjuk langsung · 2 nama dan 1 '+spec.pair+'. Pemain tidak perlu membalas.':
    spec.recipient?'Minta aksi dari <@'+spec.recipient+'> · '+[spec.count?spec.count+' pemain':'',spec.character?'1 karakter':''].filter(Boolean).join(' + ')+'.':
    current?.id?'Gunakan Kirim info untuk DM langsung jika diperlukan.':'Cek Grimoire sebelum melanjutkan.';
  // Tiap tombol asisten menyertakan versi data saat panel dibuat.
  const version=assistantVersion(cfg);
  const button=(action,name,disabled=false,style=Style.Secondary)=>new ButtonBuilder()
    .setCustomId(['mk','desk',action,cfg.gameId??'initial','none',scriptPanelKey(cfg.script),version].join(':'))
    .setLabel(name).setStyle(style).setDisabled(disabled);
  const row=(...buttons)=>new ActionRowBuilder().addComponents(buttons);
  const hasPlayers=Object.keys(cfg.firstNight?.entries??{}).length>0;
  const rows=[row(button('refresh','Panel utama'),button('tools','Perbarui'),button('settings','Pengaturan'),button('public','Channel publik'),
    button('role-guide','Panduan role',!hasPlayers))];
  if(night){
    const actions=[];
    if(request){
      if(request.reply)actions.push(button('yes','Ya'),button('no','Tidak'),button('ack','Dicatat'),button('answer','Balas DM',false,Style.Primary));
      actions.push(button('cancelask','Batalkan',false,Style.Danger));
    }else{
      if(spec.recipient)actions.push(button('request','Minta aksi',false,Style.Primary));
      if(spec.key==='po')actions.push(button('triple','Minta 3 target'));
      if(spec.pair)actions.push(button('clue','Kirim petunjuk',false,Style.Primary));
      if(nightKey(cfg)==='librarian')actions.push(button('zero','Tanpa Outsider'));
      if(current?.id)actions.push(Object.hasOwn(numberActions,key)?button('number','Kirim angka'):button('answer','Kirim info'));
      actions.push(button('ask','Tanya pemain'));
    }
    rows.push(row(...actions));
    rows.push(row(button('visit','Masuk cottage',!current?.id),button('done','Selesai',!current||!!request,Style.Success),
      button('skip','Lewati',!current||!!request),button('back','Mundur',!!request||!Object.keys(cfg.nightLog??{}).length)));
    rows.push(row(button('manual','Kunjungi pemain'),button('square','Kembali ke Square'),button('effects','Terapkan efek',!hasPlayers),
      button('reminder','Reminder'),button('notes','Token role',!hasPlayers)));
  }else if(cfg.phase==='day'){
    const controls=[button('effects','Terapkan efek',!hasPlayers),button('reminder','Reminder'),button('notes','Token role',!hasPlayers)];
    if(!cfg.firstNight?.plan)controls.push(button('deal','Acak karakter',
      !remaining||remaining>roleChoices(false,cfg.script).length||roleChoices(false,cfg.script).length>25,Style.Primary));
    rows.push(row(...controls));
  }
  rows.push(row(button('dm','Kirim DM'),button('announce','Pengumuman'),button('death','Kematian / eksekusi',false,Style.Danger),
    button('table-rules','Aturan meja',!activeTableRules(cfg).length),
    button('character','Ubah karakter',!!request||!hasPlayers)));
  const start=index<0?Math.max(0,steps.length-10):Math.max(0,index-2);
  const lines=steps.slice(start,start+12).map((s,j)=>{
    const icon=s.status==='done'?'✅':s.status==='skip'?'⏭️':start+j===index?'▶️':'▫️';
    return icon+' '+(start+j+1)+'. '+s.name+(s.id?' · <@'+s.id+'>':' · cek ST')+(s.dead?' (mati)':'');
  });
  return {components:rows,allowedMentions:{parse:[]},content:[
    '**MALVIDRA · Asisten ST**   '+scriptName(cfg.script),
    'Pengumuman publik dikirim ke <#'+(cfg.publicChannel??channelId)+'>. DM hanya ke pemain pilihanmu.',
    ...(tableReminders?['Reminder meja aktif: '+tableReminders+' · buka Reminder tanpa memilih pemain.']:[]),
    ...(night?['**Night '+((cfg.dayNumber??0)+1)+'** · '+(current?'Langkah '+(index+1)+'/'+steps.length:steps.length?'Urutan selesai':'Tidak ada langkah terjadwal'),
      ...(request?[request.reply?'**Jawaban <@'+request.recipient+'>** · '+request.reply:'Menunggu jawaban <@'+request.recipient+'> melalui DM. Gunakan Perbarui jika perlu.']:[hint]),
      ...(currentReminders?['Efek dan reminder pemain ini: '+currentReminders+' · buka Panduan role.']:[]),
      ...(guide?.once&&guide.used?['Kemampuan sekali pakai sudah dicatat untuk langkah ini. Periksa Panduan role jika perlu mengoreksi.']:[]),
      ...lines,'Gunakan Grimoire untuk memeriksa pemicu, kematian dan perubahan role. Lewati langkah yang tidak berlaku.']:
      cfg.phase==='day'&&!cfg.firstNight?.plan?[cfg.lobby?'Belum mendapat karakter: **'+remaining+'**. Pilih sebanyak itu. Pengacakan mengunci lobi dan mereset undian penanda. DM dikirim terpisah.':'Buka lobi dari panel utama sebelum mengacak karakter.']:[])
  ].join('\n')};
}
