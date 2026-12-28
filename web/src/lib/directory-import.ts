import 'server-only';
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {database,admin} from '@/lib/supabase';
import {allowedEmail,allowedAppSession} from '@/lib/access';
import {person} from '@/lib/validation';
import {getOrCreateAccount,cleanupUnlinkedAccounts,ProvisionError,personDatabaseError} from '@/lib/provisioning';
import {parseAssessmentFile,MAX_IMPORT_BYTES} from '@/lib/assessment-import';
import {studentHeaders,previewStudents,type ExistingStudent} from '@/lib/student-import';
import {facultyHeaders,previewFaculty} from '@/lib/faculty-import';
import {initialPassword,normalizeDob} from '@/lib/password';
import {randomFacultyPassword} from '@/lib/faculty-credentials';
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function all<T>(page:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>){
 const rows:T[]=[];for(let i=0;;i+=1000){const result=await page(i,i+999);if(result.error)throw new ProvisionError(400,'Unable to load directory data');rows.push(...result.data||[]);if((result.data?.length||0)<1000)return rows}
}
export function createDirectoryImport(kind:'students'|'faculty'){
const isFaculty=kind==='faculty',headers=isFaculty?facultyHeaders:studentHeaders;
return async function handle(req:NextRequest,context:{params:Promise<{action:string}>}){
 try{
  const {action}=await context.params;
  if(req.method!=='GET'){
   const origin=process.env.NEXT_PUBLIC_SITE_URL?new URL(process.env.NEXT_PUBLIC_SITE_URL).origin:new URL(req.url).origin;
   const allowed=process.env.NODE_ENV==='development'?[origin,'http://127.0.0.1:3000','http://localhost:3000']:[origin];
   if(!allowed.includes(req.headers.get('origin')||''))return json({detail:'Invalid request origin'},403);
   if(Number(req.headers.get('content-length')||0)>MAX_IMPORT_BYTES+10000)return json({detail:'File too large'},413);
  }
  const db=await database(),{data:{user}}=await db.auth.getUser();if(!user)return json({detail:'Please sign in'},401);
  const claims=await db.auth.getClaims(),exception=!allowedEmail(user.email)&&(await db.rpc('allowed_google_session')).data===true;
  if(claims.error||!claims.data||!allowedAppSession(user,claims.data.claims,exception))return json({detail:'Google sign-in required'},403);
  const me=await db.from('profiles').select('role').eq('auth_id',user.id).single();
  if(me.error||me.data?.role!=='hod')return json({detail:'HOD access required'},403);
  if(action==='template'&&req.method==='GET')return new NextResponse(headers.join(',')+'\r\n',{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="skill360-${kind}.csv"`,'Cache-Control':'private, no-store'}});
  if(req.method!=='POST')return json({detail:'Method not allowed'},405);
  if(action==='preview'){
   const form=await req.formData(),file=form.get('file');if(!(file instanceof File))return json({detail:'Choose a CSV or XLSX file'},422);
   let rows:Record<string,string>[];
   try{rows=await parseAssessmentFile(file.name,Buffer.from(await file.arrayBuffer()),isFaculty?[...headers,'dob']:headers,isFaculty?['name','email']:['name','email','roll'])}catch(e){return json({detail:e instanceof Error?e.message:'Invalid file'},422)}
   const profiles=await all<{id:number;name:string;email:string;role:string}>((a,b)=>db.from('profiles').select('id,name,email,role').order('id').range(a,b));
   const preview=isFaculty?previewFaculty(rows,profiles):previewStudents(rows,
    await all<ExistingStudent>((a,b)=>db.from('students').select('user_id,roll,semester,academic_year,section,mentor_id,secondary_mentor_id,profile:profiles!students_user_id_fkey(name,email)').order('user_id').range(a,b).overrideTypes<ExistingStudent[],{merge:false}>()),
    profiles.filter(p=>p.role==='faculty'),profiles);
   return json({rows:preview,valid:preview.every(r=>r.status!=='error'),ready:preview.filter(r=>r.status==='ready').length,skipped:preview.filter(r=>r.status==='already_enrolled').length});
  }
  if(action==='commit'){
   const rows=z.array(person.extend({dob:z.string().optional()}).refine(p=>isFaculty||!!p.roll&&!!(p.semester||p.academic_year)&&(!p.semester||!p.academic_year||Math.ceil(p.semester/2)===p.academic_year),'Roll and matching semester or academic year required')).min(1).max(25).parse((await req.json()).rows);
   if(rows.some(r=>!allowedEmail(r.email)))return json({detail:'All accounts must use a valid @ksrce.ac.in email'},422);
   const passwords=rows.map(row=>{try{return isFaculty?randomFacultyPassword():row.dob?initialPassword(row.name,normalizeDob(row.dob)):undefined;}catch{throw new ProvisionError(422,'Invalid DOB or name for a login password. Preview the file again.');}});
   const root=admin(),created:string[]=[],payload=[];let reused=0;
   try{
    for(const [index,row] of rows.entries()){
     const password=passwords[index],email=row.email.trim().toLowerCase(),account=await getOrCreateAccount(root,email,row.name,password,isFaculty);
     if(account.created)created.push(account.user.id);else reused++;
     const linked=await db.from('profiles').select('id').eq('auth_id',account.user.id);
     if(linked.error)throw new ProvisionError(400,'Unable to verify existing enrollment');
     if(linked.data?.length)throw new ProvisionError(409,'An account in this batch is already enrolled. Preview the file again.');
     if(password&&!account.created&&(isFaculty||!account.user.app_metadata.password_enabled)){
      const enabled=await root.auth.admin.updateUserById(account.user.id,{password,email_confirm:true,app_metadata:{...account.user.app_metadata,password_enabled:true,must_change_password:isFaculty}});
      if(enabled.error)throw new ProvisionError(400,'Unable to initialize credentials for an existing unenrolled account. Check Auth settings.');
     }
     const {dob: _dob,...profile}=row;void _dob;
     payload.push({...profile,email,auth_id:account.user.id,mentor_id:row.mentor_id??null});
    }
    const saved=await db.rpc(isFaculty?'import_faculty':'import_students',{rows:payload});
    if(saved.error){const error=personDatabaseError(saved.error.code);throw new ProvisionError(error.status,error.detail)}
    return json({inserted:saved.data,reused,...(isFaculty?{credentials:rows.map((row,index)=>({email:row.email.trim().toLowerCase(),temporaryPassword:passwords[index]}))}:{})},201);
   }catch(e){await cleanupUnlinkedAccounts(root,created);throw e}
  }
  return json({detail:'Not found'},404);
 }catch(e){
  if(e instanceof ProvisionError)return json({detail:e.message},e.status);
  if(e instanceof z.ZodError)return json({detail:e.issues.map(i=>i.message).join('; ')},422);
  if(e instanceof Error&&e.message==='CONFIGURATION_MISSING')return json({detail:'Supabase is not configured'},503);
  return json({detail:'Directory import failed. Refresh the preview before retrying.'},500);
 }
}
}
