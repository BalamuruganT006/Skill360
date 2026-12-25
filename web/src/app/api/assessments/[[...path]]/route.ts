import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {database} from '@/lib/supabase';
import {allowedEmail,allowedAppSession} from '@/lib/access';
import {assessmentSchema,policySchema,validateImport,scoreAssessment,importHeaders,type Assessment,type ScoringPolicy,type ImportStudent} from '@/lib/assessments';
import {parseAssessmentFile,MAX_IMPORT_BYTES} from '@/lib/assessment-import';
export const runtime='nodejs';
export const dynamic='force-dynamic';
class Failure extends Error{constructor(public status:number,message:string){super(message)}}
function check<T extends {data?:unknown;error:{code?:string;message:string}|null}>(r:T):NonNullable<T extends {data?:infer D}?D:unknown>{
 if(r.error)throw new Failure(r.error.code==='23505'?409:400,r.error.code==='23505'?'An assessment already exists for this student and semester. No rows were imported.':'Request failed. Check values, permissions and current student semester.');return r.data as NonNullable<T extends {data?:infer D}?D:unknown>;
}
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
async function readAll<T>(page:(start:number,end:number)=>PromiseLike<{data:T[]|null;error:{code?:string;message:string}|null}>){
 const collected:T[]=[];
 for(let offset=0;;offset+=1000){const response=await page(offset,offset+999);check(response);const rows=response.data||[];collected.push(...rows);if(rows.length<1000)return collected}
}
async function handle(req:NextRequest,ctx:{params:Promise<{path?:string[]}>}){
 try{
  const path=(await ctx.params).path||[],key=path[0],method=req.method;
  if(method!=='GET'){
   const origin=process.env.NEXT_PUBLIC_SITE_URL?new URL(process.env.NEXT_PUBLIC_SITE_URL).origin:new URL(req.url).origin;
   const allowed=process.env.NODE_ENV==='development'?[origin,'http://127.0.0.1:3000','http://localhost:3000']:[origin];
   if(!allowed.includes(req.headers.get('origin')||''))throw new Failure(403,'Invalid request origin');
   if(Number(req.headers.get('content-length')||0)>MAX_IMPORT_BYTES+10000)throw new Failure(413,'Request too large');
  }
  const db=await database();const {data:{user}}=await db.auth.getUser();if(!user)throw new Failure(401,'Please sign in');
  const claims=await db.auth.getClaims();
  const exception=!allowedEmail(user.email)&&(await db.rpc('allowed_google_session')).data===true;
  if(claims.error||!claims.data||!allowedAppSession(user,claims.data.claims,exception))throw new Failure(403,'Sign in with an approved account and complete any required password change.');
  const me=check(await db.from('profiles').select('id,role').eq('auth_id',user.id).single());
  if(!me)throw new Failure(403,'Account is not provisioned');
  const staff=me.role==='hod'||me.role==='faculty';
  const configuration=async()=>{
   const policy=check(await db.from('scoring_policy').select('*').maybeSingle()) as ScoringPolicy|null;
   const defaults=check(await db.from('assessment_defaults').select('ia1_max,ia2_max').single());return {policy,defaults};
  };
  if(key==='configuration'){
   if(method==='GET')return json(await configuration());
   if(me.role!=='hod')throw new Failure(403,'Only HOD can configure scoring and default maxima');
   const b=await req.json();
   if(b.kind==='defaults'){
    const d=z.object({ia1_max:z.number().positive().max(1000),ia2_max:z.number().positive().max(1000)}).parse(b.values);
    check(await db.from('assessment_defaults').update(d).eq('id',true).select().single());
   }else if(b.kind==='policy'){
    const p=policySchema.parse(b.values);check(await db.from('scoring_policy').upsert({id:true,...p}).select().single());
   }else throw new Failure(422,'Choose defaults or policy');
   return json(await configuration());
  }
  if(key==='template'&&method==='GET')return new NextResponse(importHeaders.join(',')+'\r\n',{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="skill360-assessments.csv"','Cache-Control':'private, no-store'}});
  if(key==='import'){
   if(!staff)throw new Failure(403,'Staff access required');
   if(method!=='POST')throw new Failure(405,'Method not allowed');
   if(path[1]==='preview'){
    const form=await req.formData(),file=form.get('file');if(!(file instanceof File))throw new Failure(422,'Choose a file');
    let rows:Record<string,string>[];
    try{rows=await parseAssessmentFile(file.name,Buffer.from(await file.arrayBuffer()))}catch(e){throw new Failure(422,e instanceof Error?e.message:'Invalid file')}
    const students=await readAll<ImportStudent>((start,end)=>db.from('students').select('user_id,roll,semester').order('user_id').range(start,end));
    const existing=await readAll<{student_id:number;semester:number}>((start,end)=>db.from('academic_assessments').select('student_id,semester').order('id').range(start,end));
    const {defaults}=await configuration();const preview=validateImport(rows,students,existing,defaults);
    return json({rows:preview,valid:preview.every(r=>r.errors.length===0),total:preview.length});
   }
   if(path[1]==='commit'){
    const raw=z.array(z.object({}).passthrough()).min(1).max(500).parse((await req.json()).rows);
    const {defaults}=await configuration();
    const rows=raw.map(row=>assessmentSchema.parse({...row,ia1_max:row.ia1_max??defaults.ia1_max,ia2_max:row.ia2_max??defaults.ia2_max}));
    const count=check(await db.rpc('import_assessments',{rows}));return json({inserted:count},201);
   }
   throw new Failure(404,'Not found');
  }
  if(!key&&method==='GET'){
   const config=await configuration();
   const records=await readAll<Assessment>((start,end)=>db.from('academic_assessments').select('*,student:students(roll,profile:profiles!students_user_id_fkey(name))').order('semester').order('id').range(start,end));
   return json({...config,records:records.map(a=>({...a,result:scoreAssessment(a,config.policy)}))});
  }
  if(!staff&&method!=='GET')throw new Failure(403,'Students can view assessments; staff manage results');
  const id=key?z.coerce.number().int().positive().parse(key):null;
  if(id&&method==='GET')return json(check(await db.from('assessment_audit').select('*').eq('record_id',id).eq('kind','academic_assessments').order('id',{ascending:false})));
  if(id&&method==='DELETE'){
   const version=z.coerce.number().int().positive().parse(req.nextUrl.searchParams.get('version'));
   const deleted=check(await db.from('academic_assessments').delete().eq('id',id).eq('version',version).select('id'));
   if(!deleted.length)throw new Failure(409,'Record changed or is unavailable. Refresh before deleting.');return json({ok:true});
  }
  if(method==='POST'&&!id){const body=await req.json(),{defaults}=await configuration();const b=assessmentSchema.parse({...body,ia1_max:body.ia1_max??defaults.ia1_max,ia2_max:body.ia2_max??defaults.ia2_max});return json(check(await db.from('academic_assessments').insert(b).select().single()),201)}
  if(method==='PUT'&&id){
   const body=await req.json();z.object({ia1_max:z.number(),ia2_max:z.number()}).parse(body);
   const b=assessmentSchema.parse(body),version=z.number().int().positive().parse(body.version);
   const updated=check(await db.from('academic_assessments').update(b).eq('id',id).eq('version',version).select());
   if(!updated.length)throw new Failure(409,'Record changed or is unavailable. Refresh before editing.');return json(updated[0]);
  }
  throw new Failure(405,'Method not allowed');
 }catch(e){
  if(e instanceof Failure)return json({detail:e.message},e.status);
  if(e instanceof z.ZodError)return json({detail:e.issues.map(i=>`${i.path.join('.')}: ${i.message}`).join('; ')},422);
  if(e instanceof Error&&e.message==='CONFIGURATION_MISSING')return json({detail:'Supabase is not configured'},503);
  console.error('Assessment API failed',e instanceof Error?e.name:'Unknown');return json({detail:'Unable to complete assessment request'},500);
 }
}
export {handle as GET,handle as POST,handle as PUT,handle as DELETE};
