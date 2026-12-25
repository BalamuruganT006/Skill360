import {parse} from 'csv-parse/sync';
import readXlsxFile from 'read-excel-file/node';
import yauzl from 'yauzl';
import {importHeaders} from './assessments';

export const MAX_IMPORT_BYTES=2*1024*1024;
export const MAX_IMPORT_ROWS=500;
const MAX_EXPANDED=10*1024*1024;
// Fully drain every ZIP entry with bounded decompression before parsing the workbook.
async function validateZip(bytes:Buffer){
 await new Promise<void>((resolve,reject)=>{
  yauzl.fromBuffer(bytes,{lazyEntries:true,validateEntrySizes:true,strictFileNames:true},(error,zip)=>{
   if(error||!zip){reject(new Error('Invalid XLSX archive'));return}
   let size=0,entries=0,done=false;const names=new Set<string>();
   const fail=()=>{if(!done){done=true;zip.close();reject(new Error('XLSX is too large or contains unsupported content'))}};
   zip.on('error',fail);zip.on('end',()=>{if(!done){done=true;zip.close();resolve()}});
   zip.on('entry',(entry:yauzl.Entry)=>{
    if(++entries>200||names.has(entry.fileName)||entry.uncompressedSize>MAX_EXPANDED||/vbaProject|externalLinks/i.test(entry.fileName)||(entry.generalPurposeBitFlag&1)){fail();return}
    names.add(entry.fileName);
    if(entry.fileName.endsWith('/')){zip.readEntry();return}
    zip.openReadStream(entry,(err,stream)=>{
     if(err||!stream){fail();return}
     const chunks:Buffer[]=[];
     stream.on('error',fail);stream.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>MAX_EXPANDED){stream.destroy();fail()}else if(entry.fileName.endsWith('.xml'))chunks.push(chunk)});
     stream.on('end',()=>{
      if(done)return;
      const xml=Buffer.concat(chunks).toString('utf8');
      if(/<!DOCTYPE|<!ENTITY/i.test(xml)){fail();return}
      if(/worksheets\//.test(entry.fileName)){
       for(const match of xml.matchAll(/\s(?:r|ref)=["']([^"']+)["']/g)){
        for(const ref of match[1].split(':')){
         const cell=/^([A-Z]*)(\d+)$/.exec(ref);if(!cell)continue;
         const column=Array.from(cell[1]).reduce((v,c)=>v*26+c.charCodeAt(0)-64,0);
         if(Number(cell[2])>MAX_IMPORT_ROWS+1||column>importHeaders.length){fail();return}
        }
       }
      }
      zip.readEntry();
     });
    });
   });zip.readEntry();
  });
 });
}
export async function parseAssessmentFile(name:string,bytes:Buffer,headers:readonly string[]=importHeaders,required:readonly string[]=['roll','semester']):Promise<Record<string,string>[]>{
 if(!bytes.length||bytes.length>MAX_IMPORT_BYTES)throw new Error('File must be between 1 byte and 2 MB');
 let table:string[][];
 if(name.toLowerCase().endsWith('.csv')){
  try{table=parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes),{bom:true,skip_empty_lines:true,max_record_size:10000,relax_column_count:false}) as string[][]}
  catch{throw new Error('Invalid UTF-8 CSV. Check quoting and column counts.')}
 }else if(name.toLowerCase().endsWith('.xlsx')){
  await validateZip(bytes);
  let sheets;
  try{sheets=await readXlsxFile(bytes,{detailed:true})}catch{throw new Error('Invalid XLSX workbook')}
  if(sheets.length!==1)throw new Error('Use exactly one worksheet');
  if(sheets[0].mergedCells.length)throw new Error('Merged cells are not supported');
  table=sheets[0].cells.map(row=>row.map((cell,column)=>{
   if(!cell)return '';
   if(cell.formula!==undefined)throw new Error('Formula cells are not accepted; paste values before importing');
   const value=cell.value;
   if(value instanceof Date&&headers.includes('dob')&&String(sheets[0].cells[0]?.[column]?.value).trim().toLowerCase()==='dob')return value.toISOString().slice(0,10);
   if(value!==null&&typeof value!=='string'&&typeof value!=='number')throw new Error('Use plain text and numeric cells');
   return value===null?'':String(value);
  }));
 }else throw new Error('Choose a .csv or .xlsx file');
 if(table.length<2||table.length>MAX_IMPORT_ROWS+1)throw new Error('Import must have a header and 1 to 500 data rows');
 const header=table.shift()!.map(v=>v.trim().toLowerCase());
 if(new Set(header).size!==header.length||required.some(k=>!header.includes(k))||header.some(k=>!headers.includes(k)))throw new Error(`Required headers: ${required.join(', ')}. Allowed headers: ${headers.join(', ')}`);
 return table.map(row=>{
  if(row.length>header.length)throw new Error('Row has extra cells');
  return Object.fromEntries(header.map((h,i)=>[h,(row[i]||'').trim()]));
 });
}
