'use client';
import {useState} from 'react';

export type FacultyCredential={email:string;temporaryPassword:string};
export default function FacultyCredentials({credentials,onDismiss}:{credentials:FacultyCredential[];onDismiss:()=>void}){
 const [notice,setNotice]=useState('');
 if(!credentials.length)return null;
 async function copy(credential:FacultyCredential){
  try{await navigator.clipboard.writeText(credential.temporaryPassword);setNotice('Password copied for '+credential.email)}
  catch{setNotice('Could not copy. Select and copy the password manually.')}
 }
 function download(){
  const quote=(value:string)=>'"'+value.replaceAll('"','""')+'"';
  const csv=['email,temporary_password',...credentials.map(c=>[c.email,c.temporaryPassword].map(quote).join(','))].join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='skill360-temporary-faculty-passwords.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="card mt-4" aria-label="New faculty credentials">
  <div className="toolbar"><h3>Temporary faculty passwords</h3><div><button onClick={download}>Download credentials CSV</button> <button onClick={onDismiss}>Dismiss passwords</button></div></div>
  <p>Copy or download these passwords now and share each privately with its owner. Keep the CSV secure and delete it after distribution. They are shown only here, and faculty must change them on first password sign-in.</p>
  <div className="tablewrap"><table><thead><tr><th>Faculty email</th><th>Temporary password</th><th>Action</th></tr></thead><tbody>{credentials.map(c=><tr key={c.email}><td>{c.email}</td><td><code>{c.temporaryPassword}</code></td><td><button onClick={()=>void copy(c)} aria-label={'Copy password for '+c.email}>Copy password</button></td></tr>)}</tbody></table></div>
  <p role="status">{notice}</p>
 </section>
}
