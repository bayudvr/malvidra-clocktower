export function reminderSeconds(minutes){
  return [...new Set([60,minutes*6])].filter(s=>s<minutes*60).sort((a,b)=>b-a);
}
export function timeLabel(seconds){
  return [Math.floor(seconds/60)?Math.floor(seconds/60)+' menit':'',seconds%60?seconds%60+' detik':''].filter(Boolean).join(' ');
}
export function scheduleTimer(minutes,notify,expire){
  const endsAt=Date.now()+minutes*60000;
  let active=true;
  // Callback pengingat bisa mengecek timer lagi setelah operasi Discord yang asinkron.
  const handles=reminderSeconds(minutes).map(seconds=>setTimeout(()=>{
    if(active&&Date.now()<endsAt)return notify(seconds,()=>active&&Date.now()<endsAt);
  },minutes*60000-seconds*1000));
  handles.push(setTimeout(()=>{
    if(!active)return;
    active=false;
    return expire();
  },minutes*60000));
  return {endsAt,cancel(){active=false;handles.forEach(handle=>clearTimeout(handle));}};
}
