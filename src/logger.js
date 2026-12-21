const clock=new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});
const hints=new Map([
  [10003,'Channel tidak ditemukan'],[10007,'Anggota tidak ditemukan'],[10062,'Interaksi kedaluwarsa'],
  [50001,'Akses ditolak'],[50007,'DM tidak dapat diterima'],[50013,'Izin Discord kurang'],
  [50035,'Format permintaan tidak valid'],[40060,'Interaksi sudah dijawab'],
  ['ENOTFOUND','DNS gagal'],['ECONNRESET','Koneksi terputus'],['ETIMEDOUT','Koneksi melewati batas waktu'],
  ['EACCES','Akses file ditolak'],['ENOSPC','Penyimpanan penuh'],['TokenInvalid','Token bot tidak valid']
]);

// Never serialize Discord errors, request bodies, user text, interaction IDs or game records.
function diagnostic(error){
  const code=error?.code??error?.cause?.code;
  const parts=[];
  const status=error?.status??error?.cause?.status;
  if(Number.isInteger(status)&&status>=100&&status<=599)parts.push('HTTP '+status);
  if(hints.has(code)||(Number.isSafeInteger(code)&&code>=0&&code<1000000))parts.push('kode '+code);
  if(hints.has(code))parts.push(hints.get(code));
  else if(error instanceof SyntaxError)parts.push('Format data tidak valid');
  else if(error instanceof TypeError)parts.push('Kesalahan tipe data');
  return parts;
}

const colors={
  BOT:96, GATEWAY:96, DISCORD:96, SETUP:94, LOBI:92, GAME:92, VOICE:96,
  MALAM:95, SIANG:93, DM:95, TIMER:93, VOTING:94, PUBLIK:96, PANEL:94, PRIVAT:95
};
const symbols={BOT:'◆',LOBI:'+',MALAM:'☾',SIANG:'☀',TIMER:'◷',VOTING:'◇',DM:'✉',GAME:'◆',VOICE:'↗'};
const terminalColor=()=>Boolean(process.stdout.isTTY&&process.env.TERM!=='dumb'&&!process.env.NO_COLOR);

export function createLogger({now=()=>new Date(),output=console,color=terminalColor()}={}){
  const paint=(style,text)=>color?'\x1b['+style+'m'+text+'\x1b[0m':text;
  const dim=text=>paint(90,text);
  let lastDate;
  function heading(day){
    lastDate=day;
    output.log(dim('  ── ')+paint('1;96','MALVIDRA')+dim('  /  Clocktower Observer  ──  '+day+'  ·  WIB'));
  }
  // Use fixed event names and numeric summaries. Never pass raw interaction data here.
  function write(level,category,event,counts={},error){
    const [day,time]=clock.format(now()).split(' ');
    if(day!==lastDate)heading(day);
    const accent=level==='ERROR'?91:level==='WARN'?93:colors[category]??97;
    const marker=level==='ERROR'?'×':level==='WARN'?'!':symbols[category]??'•';
    const status=level==='INFO'?'':paint('1;'+accent,level+' ');
    const details=Object.entries(counts).filter(([,v])=>Number.isSafeInteger(v))
      .map(([k,v])=>paint('1;'+(k==='gagal'&&v>0?91:accent),v)+' '+k);
    details.push(...diagnostic(error).map(value=>paint(accent,value)));
    const tag=paint('1;'+accent,marker+' '+category.padEnd(8));
    const suffix=details.length?dim('  ·  ')+details.join(dim('  ·  ')):'';
    const method=level==='ERROR'?'error':level==='WARN'?'warn':'log';
    output[method]('  '+dim(time)+'  '+tag+dim(' │ ')+status+event+suffix);
  }
  return {
    banner:()=>heading(clock.format(now()).split(' ')[0]),
    info:(area,event,counts)=>write('INFO',area,event,counts),
    warn:(area,event,error,counts)=>write('WARN',area,event,counts,error),
    error:(area,event,error)=>write('ERROR',area,event,{},error)
  };
}
