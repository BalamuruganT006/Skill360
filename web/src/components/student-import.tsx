'use client';
import {useState,type FormEvent} from 'react';
type ImportRow={row:number;values:{name:string;email:string;roll?:string;semester?:number|null;academic_year?:number;dob?:string}|null;errors:string[];status:'ready'|'already_enrolled'|'error'};
type Preview={rows:ImportRow[];valid:boolean;ready:number;skipped:number};
async function call(kind:string,action:string,body:FormData|unknown){
 const response=await fetch('/api/'+(kind==='faculty'?'faculty-import':'student-import')+'/'+action,{method:'POST',headers:body instanceof FormData?undefined:{'Content-Type':'application/json'},body:body instanceof FormData?body:JSON.stringify(body)});
 const data=await response.json();if(!response.ok)throw new Error(data.detail||'Import failed');return data;
}
export default function StudentImport({onImported,kind='students'}:{onImported:()=>Promise<void>;kind?:'students'|'faculty'}){
 const [preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[imported,setImported]=useState(0);
 async function inspect(e:FormEvent<HTMLFormElement>){e.preventDefault();const data=new FormData(e.currentTarget);setBusy(true);setError('');setPreview(null);setMessage('');setImported(0);try{setPreview(await call(kind,'preview',data))}catch(e){setError(e instanceof Error?e.message:'Preview failed')}finally{setBusy(false)}}
 async function commit(){
  if(!preview?.valid)return;
  const rows=preview.rows.filter(r=>r.status==='ready').map(r=>r.values);
  setBusy(true);setError('');setMessage('');let completed=0;
  try{
   for(let i=0;i<rows.length;i+=10){const result=await call(kind,'commit',{rows:rows.slice(i,i+10)});completed+=result.inserted;setImported(completed)}
   setMessage(`Added ${completed} ${kind}. Skipped ${preview.skipped} unchanged existing records.`);setPreview(null);
  }catch(e){setError(`${e instanceof Error?e.message:'Import failed'}. ${completed} ${kind} were saved in earlier batches. Upload the file again to skip completed rows and resume.`);setPreview(null)}
  finally{setBusy(false);try{await onImported()}catch{setError(previous=>`${previous} Refresh the directory to see the latest saved records.`)}}
 }
 return <section className="card mt-6"><h2>Bulk add {kind}</h2><p>Upload CSV or Excel: up to 500 {kind}, 2 MB, one worksheet. Include DOB as YYYY-MM-DD or DD-MM-YYYY to create permanent email/password credentials. Students can change their password voluntarily. Use academic_year and leave semester blank to let the student select it on first login. Existing profiles are skipped.</p><a download className="button" href={kind==='faculty'?'/api/faculty-import/template':'/api/student-import/template'}>Download {kind==='faculty'?'faculty':'student'} CSV template</a><form onSubmit={inspect}><label>{kind==='faculty'?'Faculty':'Student'} import file<input name="file" type="file" accept=".csv,.xlsx" required disabled={busy} onChange={()=>setPreview(null)}/></label><button className="primary" disabled={busy}>Preview {kind}</button></form><p role="alert" className="error">{error}</p><p role="status">{busy?`Working... ${imported} ${kind} saved.`:message}</p>{preview&&<><p>{preview.ready} ready, {preview.skipped} unchanged records will be skipped. {preview.valid?'Review before importing.':'Correct the errors and upload again; no records have been saved.'}</p><div className="tablewrap"><table><thead><tr><th>Row</th><th>{kind==='faculty'?'Faculty':'Student'}</th>{kind==='students'&&<th>Roll / semester</th>}<th>Login credentials</th><th>Status</th></tr></thead><tbody>{preview.rows.map(r=><tr key={r.row}><td>{r.row}</td><td>{r.values?.name}<p>{r.values?.email}</p></td>{kind==='students'&&<td>{r.values?.roll} / {r.values?.semester??'Student selects'}</td>}<td>{r.values?.dob?'Email + password':'Google sign-in'}</td><td>{r.errors.length?r.errors.join('; '):r.status==='already_enrolled'?'Already enrolled; skip':'Ready'}</td></tr>)}</tbody></table></div><button className="primary" disabled={busy||!preview.valid||!preview.ready} onClick={commit}>Add {preview.ready} {kind}</button></>}</section>;
}
