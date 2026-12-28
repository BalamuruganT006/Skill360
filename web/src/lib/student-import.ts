import {person} from './validation';
import {allowedEmail} from './access';
import {importDob} from './password';
export const studentHeaders=['name','email','roll','semester','section','mentor_email','dob','academic_year'] as const;
export type ImportPerson={name:string;email:string;roll:string;semester:number|null;academic_year?:number;section:string;mentor_id:number|null;dob?:string};
export type StudentPreview={row:number;values:ImportPerson|null;errors:string[];status:'ready'|'already_enrolled'|'error'};
export type ExistingStudent={user_id:number;roll:string;semester:number|null;academic_year?:number;section:string;mentor_id:number|null;secondary_mentor_id?:number|null;profile:{name:string;email:string}};
export function previewStudents(rows:Record<string,string>[],students:ExistingStudent[],faculty:{id:number;email:string}[],profiles:{email:string;role:string}[]):StudentPreview[]{
 const emailCounts=new Map<string,number>(),rollCounts=new Map<string,number>();
 for(const row of rows){const email=(row.email||'').trim().toLowerCase(),roll=(row.roll||'').trim().toLowerCase();emailCounts.set(email,(emailCounts.get(email)||0)+1);rollCounts.set(roll,(rollCounts.get(roll)||0)+1)}
 return rows.map((row,index)=>{
  const errors:string[]=[],email=(row.email||'').trim().toLowerCase(),roll=(row.roll||'').trim(),mentorEmail=(row.mentor_email||'').trim().toLowerCase();
  const mentor=faculty.find(f=>f.email.toLowerCase()===mentorEmail);
  if(mentorEmail&&!mentor)errors.push('Faculty mentor email not found');
  if(!allowedEmail(email))errors.push('Use a valid @ksrce.ac.in email');
  if((emailCounts.get(email)||0)>1)errors.push('Duplicate email within file');
  if((rollCounts.get(roll.toLowerCase())||0)>1)errors.push('Duplicate roll within file');
  const semester=row.semester?.trim()?Number(row.semester):null,academic_year=row.academic_year?.trim()?Number(row.academic_year):undefined;
  if(semester===null&&!academic_year)errors.push('Enter academic year if semester is left blank');
  if(semester!==null&&academic_year&&Math.ceil(semester/2)!==academic_year)errors.push('Semester must match academic year');
  const parsed=person.safeParse({name:row.name||'',email,roll,semester,academic_year,section:row.section?.trim()||(semester===null?'Unassigned':'A'),mentor_id:mentor?.id??null});
  if(!parsed.success)errors.push(...parsed.error.issues.map(i=>`${i.path.join('.')}: ${i.message}`));
  if(!roll)errors.push('Roll is required');
  const existing=students.find(s=>s.profile.email.toLowerCase()===email||s.roll.toLowerCase()===roll.toLowerCase());
  const profile=profiles.find(p=>p.email.toLowerCase()===email);
  let already=false;
  if(existing){
   already=existing.profile.email.toLowerCase()===email&&existing.roll.toLowerCase()===roll.toLowerCase()&&existing.profile.name===row.name?.trim()&&(semester===null?existing.academic_year===academic_year||existing.semester!==null&&Math.ceil(existing.semester/2)===academic_year:existing.semester===semester)&&existing.section===(row.section?.trim()||(semester===null?'Unassigned':'A'))&&(!!existing.secondary_mentor_id||existing.mentor_id===(mentor?.id??null));
   if(!already)errors.push('An existing student uses this email/roll with different details. Edit explicitly.');
  }else if(profile)errors.push('Email already has a Skill360 profile');
  const dob=importDob(row.name||'',row.dob,errors);
  const values=parsed.success?{...parsed.data,roll,semester,mentor_id:mentor?.id??null,...(dob?{dob}:{})}:null;
  return {row:index+2,values,errors,status:errors.length?'error':already?'already_enrolled':'ready'};
 });
}
