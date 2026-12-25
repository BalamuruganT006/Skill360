import {person} from './validation';
import {allowedEmail} from './access';
import {importDob} from './password';
export const facultyHeaders=['name','email','dob'] as const;
export type FacultyPreview={row:number;values:{name:string;email:string;dob?:string}|null;errors:string[];status:'ready'|'already_enrolled'|'error'};
export function previewFaculty(rows:Record<string,string>[],profiles:{name:string;email:string;role:string}[]):FacultyPreview[]{
 const counts=new Map<string,number>();
 for(const row of rows){const email=(row.email||'').trim().toLowerCase();counts.set(email,(counts.get(email)||0)+1)}
 return rows.map((row,index)=>{
  const email=(row.email||'').trim().toLowerCase(),name=(row.name||'').trim(),errors:string[]=[];
  const parsed=person.pick({name:true,email:true}).safeParse({name,email});
  if(!parsed.success)errors.push(...parsed.error.issues.map(i=>`${i.path.join('.')}: ${i.message}`));
  if(!allowedEmail(email))errors.push('Use a valid @ksrce.ac.in email');
  if((counts.get(email)||0)>1)errors.push('Duplicate email within file');
  const existing=profiles.find(p=>p.email.toLowerCase()===email);
  const already=!!existing&&existing.role==='faculty'&&existing.name===name;
  if(existing&&!already)errors.push(existing.role!=='faculty'?'Email already belongs to another role; it cannot be changed by bulk import.':'Faculty already exists with different details. Edit explicitly.');
  const dob=importDob(name,row.dob,errors);
  return {row:index+2,values:parsed.success?{...parsed.data,...(dob?{dob}:{})}:null,errors,status:errors.length?'error':already?'already_enrolled':'ready'};
 });
}
