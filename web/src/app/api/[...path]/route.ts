import {NextRequest,NextResponse} from 'next/server';
import {database,admin} from '@/lib/supabase';
import {achievement,person,review,levels} from '@/lib/validation';
import taxonomy from '@/lib/taxonomy.json';
import {z} from 'zod';
import {allowedEmail,allowedAppSession,passwordSession} from '@/lib/access';
import {getOrCreateAccount,cleanupUnlinkedAccounts,ProvisionError,personDatabaseError} from '@/lib/provisioning';
import {randomFacultyPassword} from '@/lib/faculty-credentials';
export const runtime='nodejs';
export const dynamic='force-dynamic';
class ApiError extends Error{constructor(public status:number,message:string){super(message)}}
function result<T extends {data?:unknown,error:{message:string,code?:string}|null}>(r:T):NonNullable<T extends {data?:infer D}?D:unknown>{if(r.error)throw new ApiError(r.error.code==='23505'?409:400,'Request failed. Check the values and your permissions.');return r.data as NonNullable<T extends {data?:infer D}?D:unknown>}
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
function routeMethods(route:string){
 if(/^(me|monthly-leaders|achievement-categories|achievement-subcategories|achievement-event-levels)$/.test(route))return ['GET'];
 if(/^(logout|recover|enrollment)$/.test(route))return ['POST'];
 if(/^(students|faculty|achievements)$/.test(route))return ['GET','POST'];
 if(/^(students|faculty)[/][1-9][0-9]*$/.test(route))return ['PUT','DELETE'];
 if(/^achievements[/][1-9][0-9]*$/.test(route))return ['GET','PUT','DELETE'];
 if(/^achievements[/][1-9][0-9]*[/]review$/.test(route))return ['POST'];
 if(/^achievements[/][1-9][0-9]*[/]evidence$/.test(route))return ['GET'];
}
async function handle(req:NextRequest,ctx:{params:Promise<{path:string[]}>}){
 try{
  const {path}=await ctx.params;const [group,key,action]=path;const method=req.method;
  if(method!=='GET'){
   const configuredOrigin=process.env.NEXT_PUBLIC_SITE_URL?new URL(process.env.NEXT_PUBLIC_SITE_URL).origin:new URL(req.url).origin;
   const allowedOrigins=process.env.NODE_ENV==='development'?[configuredOrigin,'http://127.0.0.1:3000','http://localhost:3000']:[configuredOrigin];
   if(!allowedOrigins.includes(req.headers.get('origin')||''))throw new ApiError(403,'Invalid request origin');
   if(Number(req.headers.get('content-length')||0)>65536)throw new ApiError(413,'Request too large');
  }
  const methods=routeMethods(path.join('/'));
  if(!methods)throw new ApiError(404,'Not found');
  if(!methods.includes(method)){
   const response=json({detail:'Method not allowed'},405);
   response.headers.set('Allow',methods.join(', '));
   return response;
  }
  const db=await database();
  if(group==='recover')throw new ApiError(403,'Contact the HOD to reset your student or faculty password.');
  const {data:{user}}=await db.auth.getUser();if(!user)throw new ApiError(401,'Please sign in');
  if(group==='logout'){
   const {error}=await db.auth.signOut({scope:'local'});
   if(error)throw new ApiError(503,'Could not sign out. Try again.');
   const response=json({ok:true});
   response.cookies.delete('skill-idle');
   response.cookies.delete('skill-until');
   return response;
  }
  const claims=await db.auth.getClaims();
  const exception=!allowedEmail(user.email)&&(await db.rpc('allowed_google_session')).data===true;
  const pending=!!claims.data&&passwordSession(user,claims.data.claims)&&user.app_metadata?.must_change_password===true;
  if(claims.error||!claims.data||(!allowedAppSession(user,claims.data.claims,exception)&&!(pending&&group==='me')))throw new ApiError(403,'Sign in with an approved account and complete any required password change.');
  const me=result(await db.from('profiles').select('*').eq('auth_id',user.id).single());
  if(!me)throw new ApiError(403,'Account is not provisioned');
  if(group==='me'){
   const enrollment=me.role==='student'?result(await db.rpc('student_enrollment')):null;
   const profile={...me,requires_password_change:pending,can_change_password:me.role!=='hod'&&passwordSession(user,claims.data.claims),requires_semester:me.role==='student'&&enrollment?.semester===null,academic_year:enrollment?.academic_year};
   // Reuse the authenticated client instead of repeating authentication for each list.
   const scope=req.nextUrl.searchParams.get('workspace');
   if(!profile.requires_password_change&&!profile.requires_semester&&(scope==='full'||(scope==='1'&&me.role!=='hod'))){
    const roster=db.from('students').select('*,profile:profiles!students_user_id_fkey(id,name,email),mentor:profiles!students_mentor_id_fkey(name),secondary_mentor:profiles!students_secondary_mentor_id_fkey(name)').order('semester');
    const achievements=db.from('achievements').select('*,student:students(roll,mentor_id,profile:profiles!students_user_id_fkey(name))').order('updated_at',{ascending:false});
    if(me.role==='student'){roster.eq('user_id',me.id);achievements.eq('student_id',me.id)}
    const facultyQuery=db.from('profiles').select('id,name,email,role').eq('role','faculty');
    if(me.role==='faculty')facultyQuery.eq('id',me.id);
    const [students,items,faculty]=await Promise.all([roster,achievements,me.role==='student'?Promise.resolve({data:[],error:null}):facultyQuery]);
    return json({...profile,workspace:{students:result(students),items:result(items),faculty:result(faculty)}});
   }
   return json(profile);
  }
  if(group==='monthly-leaders'){
   if(me.role!=='student')throw new ApiError(403,'Student access required');
   const leaders=result(await db.rpc('student_monthly_leaders'));
   return json(z.array(z.object({
    academic_year:z.number().int().min(1).max(4),
    student_name:z.string(),score:z.number().positive(),year_rank:z.number().int().min(1).max(5)
   })).max(20).parse(leaders));
  }
  if(group==='enrollment'&&method==='POST'){
   if(me.role!=='student')throw new ApiError(403,'Student access required');
   const b=z.object({semester:z.number().int().min(1).max(8)}).parse(await req.json());
   const saved=await db.rpc('complete_student_enrollment',{selected_semester:b.semester});
   if(saved.error)throw new ApiError(422,'Choose a semester in your enrolled academic year.');
   return json({ok:true});
  }
  if(group==='achievement-categories')return json(Object.keys(taxonomy));
  if(group==='achievement-subcategories')return json(taxonomy);
  if(group==='achievement-event-levels')return json(levels);
  const id=key?z.coerce.number().int().positive().parse(key):null;
  if(group==='students'||group==='faculty'){
   const role=group==='students'?'student':'faculty';
   if(method==='GET'){
    if(role==='faculty'&&me.role==='student')throw new ApiError(403,'Access denied');
    if(role==='faculty')return json(result(await db.from('profiles').select('id,name,email,role').eq('role','faculty')).filter(p=>me.role==='hod'||p.id===me.id));
    const roster=db.from('students').select('*,profile:profiles!students_user_id_fkey(id,name,email),mentor:profiles!students_mentor_id_fkey(name),secondary_mentor:profiles!students_secondary_mentor_id_fkey(name)').order('semester');
    return json(result(await (me.role==='student'?roster.eq('user_id',me.id):roster)));
   }
   if(me.role!=='hod')throw new ApiError(403,'HOD access required');
   if(method==='DELETE'&&id){
    const target=result(await db.from('profiles').select('auth_id').eq('id',id).eq('role',role).single());
    result(await db.from('profiles').delete().eq('id',id).eq('role',role));
    if(target.auth_id)result(await admin().auth.admin.deleteUser(target.auth_id));return json({ok:true});
   }
   const b=person.parse(await req.json());b.email=b.email.trim().toLowerCase();
   if(!allowedEmail(b.email))throw new ApiError(422,'Use a valid @ksrce.ac.in email');
   if(role==='student'&&(!b.roll||(!b.semester&&!b.academic_year)))throw new ApiError(422,'Roll and semester or academic year required');
   if(id){
    const old=result(await db.from('profiles').select('email,auth_id').eq('id',id).eq('role',role).single());
    if(old.email!==b.email)result(await admin().auth.admin.updateUserById(old.auth_id,{email:b.email,email_confirm:false}));
    try{result(await db.rpc('save_person',{payload:{...b,role},target_id:id}));}
    catch(e){if(old.email!==b.email)await admin().auth.admin.updateUserById(old.auth_id,{email:old.email});throw e}return json({id});
   }
   const password=role==='faculty'?randomFacultyPassword():undefined;
   const root=admin();const account=await getOrCreateAccount(root,b.email,b.name,password,role==='faculty').catch(e=>{throw new ApiError(e instanceof ProvisionError?e.status:500,e instanceof Error?e.message:'Account provisioning failed')});
   try{
    const linked=result(await db.from('profiles').select('id').eq('auth_id',account.user.id));
    if(linked.length)throw new ApiError(409,'This Google account already has a Skill360 profile. Edit it from the directory.');
    if(password&&!account.created){
     const enabled=await root.auth.admin.updateUserById(account.user.id,{password,email_confirm:true,app_metadata:{...account.user.app_metadata,password_enabled:true,must_change_password:true}});
     if(enabled.error)throw new ApiError(400,'Unable to initialize faculty credentials. Check Auth settings.');
    }
    const saved=await db.rpc('save_person',{payload:{...b,auth_id:account.user.id,role}});
    if(saved.error){const failure=personDatabaseError(saved.error.code);throw new ApiError(failure.status,failure.detail)}
    return json({id:saved.data,existing_account:!account.created,...(password?{temporaryPassword:password,email:b.email}:{})},201);
   }catch(e){if(account.created)await cleanupUnlinkedAccounts(root,[account.user.id]);throw e}
  }
  if(group==='achievements'){
   if(method==='GET'){
    const q=db.from('achievements').select('*,student:students(roll,mentor_id,profile:profiles!students_user_id_fkey(name))').order('updated_at',{ascending:false});
    if(me.role==='student')q.eq('student_id',me.id);
    if(!id)return json(result(await q));
    const a=result(await q.eq('id',id).single());
    if(action==='evidence'){
     if(!a.evidence_path)throw new ApiError(404,'No evidence file');
     const signed=result(await db.storage.from('evidence').createSignedUrl(a.evidence_path,60,{download:a.evidence_name||'evidence'}));
     return new NextResponse(null,{status:303,headers:{Location:signed.signedUrl,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
    }
    return json({...a,history:result(await db.from('achievement_history').select('*').eq('achievement_id',id).order('id',{ascending:false}))});
   }
   if(action==='review'&&method==='POST'&&id){
    if(me.role!=='faculty')throw new ApiError(403,'Faculty access required');const b=review.parse(await req.json());
    return json(result(await db.from('achievements').update({status:b.status,review_note:b.note}).eq('id',id).eq('status','pending').select().single()));
   }
   if(me.role!=='student')throw new ApiError(403,'Student access required');
   if(method==='DELETE'&&id){result(await db.from('achievements').delete().eq('id',id).select().single());return json({ok:true})}
   const b=achievement.parse(await req.json());
   return json(result(id?await db.from('achievements').update(b).eq('id',id).select().single():await db.from('achievements').insert({...b,student_id:me.id}).select().single()),id?200:201);
  }
  throw new ApiError(404,'Not found');
 }catch(e){if(e instanceof SyntaxError)return json({detail:'Invalid JSON body'},400);if(e instanceof z.ZodError)return json({detail:e.issues.map(i=>i.message).join('; ')},422);if(e instanceof ApiError)return json({detail:e.message},e.status);if(e instanceof Error&&e.message==='CONFIGURATION_MISSING')return json({detail:'Supabase is not configured. Follow README setup instructions.'},503);console.error('API request failed',e instanceof Error?e.name:'Unknown');return json({detail:'Unable to complete request'},500)}
}
export {handle as GET,handle as POST,handle as PUT,handle as DELETE};
