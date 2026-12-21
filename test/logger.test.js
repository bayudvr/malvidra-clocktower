import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stripVTControlCharacters} from 'node:util';
import {createLogger} from '../src/logger.js';

function fixture(color=false){
  const lines=[];
  const output=Object.fromEntries(['log','warn','error'].map(method=>[method,line=>lines.push({method,line})]));
  let time=new Date('2026-12-17T16:59:59Z');
  const logger=createLogger({now:()=>time,output,color});
  return {logger,lines,tick:()=>{time=new Date('2026-12-17T17:00:00Z');}};
}

test('terminal groups events by Jakarta date and reports safe Discord codes',()=>{
  const {logger,lines,tick}=fixture();
  logger.banner();
  logger.info('LOBI','Pendaftaran dibuka',{peserta:5});
  tick();
  logger.warn('VOICE','Gagal',Object.assign(Error('secret'),{code:50013,status:403}));
  assert.equal(lines.length,4);
  assert.match(lines[0].line,/MALVIDRA.*2026-12-17.*WIB/);
  assert.match(lines[1].line,/23:59:59 .*LOBI .*Pendaftaran dibuka .*5 peserta/);
  assert.match(lines[2].line,/2026-12-18/);
  assert.match(lines[3].line,/00:00:00 .*WARN .*HTTP 403 .*50013 .*Izin Discord kurang/);
  assert.equal(lines[3].method,'warn');
});
test('private content, raw errors and request bodies stay out of the console',()=>{
  const {logger,lines}=fixture();
  const cause=Object.assign(Error('secret\nforged line'),{code:50007,status:403,requestBody:{token:'secret'}});
  logger.error('DM','Gagal',Error('secret',{cause}));
  logger.warn('PANEL','Ditolak',{code:'secret',message:'secret'},{user:'secret',target:'secret'});
  assert.equal(lines[1].method,'error');
  assert.match(lines[1].line,/ERROR .*HTTP 403 .*50007/);
  assert.doesNotMatch(lines.map(x=>x.line).join(''),/secret|forged|\n/);
});
test('ANSI and plain output have identical text and aligned columns',()=>{
  const plain=fixture(),color=fixture(true);
  for(const {logger} of [plain,color]){
    logger.info('MALAM','Menuju cottage',{berhasil:5,gagal:0});
    logger.info('TIMER','Diskusi dimulai',{menit:5});
  }
  assert.match(color.lines[1].line,/\x1b\[/);
  assert.deepEqual(color.lines.map(x=>stripVTControlCharacters(x.line)),plain.lines.map(x=>x.line));
  assert.equal(plain.lines[1].line.indexOf('│'),plain.lines[2].line.indexOf('│'));
});
