const boundaries={dawn:'fajar berikutnya',dusk:'senja berikutnya'};
export const expiryChoices=[
  {name:'Lepas manual',value:'manual'},
  {name:'Fajar berikutnya',value:'dawn'},
  {name:'Senja berikutnya',value:'dusk'},
];

export function reminderExpiry(value='manual'){
  if(value==='manual')return '';
  if(Object.hasOwn(boundaries,value))return value;
  throw Error('Pilih waktu berakhir yang tersedia.');
}

export const expiryLabel=boundary=>boundaries[boundary]??'';
const tableKey='table';
const normalize=value=>value.trim().toLowerCase();

export function setCustomReminder(night,id,{label,source='',expiry='',active}){
  if(id!==null&&!night.entries[id])throw Error('Pilih pemain dari roster game ini.');
  // Target kosong berarti reminder berlaku untuk seluruh meja.
  const key=id??tableKey;
  label=label.trim();
  source=source.trim();
  if(!label||label.length>80||source.length>100)throw Error('Masukkan nama reminder maksimal 80 karakter.');
  const reminders=night.customReminders?.[key]??[];
  // Nama yang sama bisa berasal dari beberapa sumber. Gunakan sumber untuk melepas entri yang tepat.
  const matches=reminders.filter(record=>normalize(record.label)===normalize(label)&&
    (active||source?normalize(record.source)===normalize(source):true));
  if(!active&&!matches.length)throw Error('Reminder itu belum terpasang pada pemain.');
  if(!active&&matches.length>1)throw Error('Ada beberapa sumber untuk reminder itu. Masukkan sumber yang ingin dilepas.');
  const next=reminders.filter(record=>!matches.includes(record));
  if(active){
    if(next.length>=30)throw Error('Sudah ada 30 reminder untuk target ini. Lepas reminder yang selesai dahulu.');
    next.push({label,source,expiry});
  }
  night.customReminders??={};
  if(next.length)night.customReminders[key]=next;
  else delete night.customReminders[key];
}

export function customReminderLabels(night,id){
  return (night?.customReminders?.[id??tableKey]??[]).map(({label,source,expiry})=>
    [label,source,expiryLabel(expiry)].filter(Boolean).join(' · '));
}

export function expireCustomReminders(night,boundary){
  for(const [id,reminders] of Object.entries(night?.customReminders??{})){
    const remaining=reminders.filter(record=>record.expiry!==boundary);
    if(remaining.length)night.customReminders[id]=remaining;
    else delete night.customReminders[id];
  }
}
