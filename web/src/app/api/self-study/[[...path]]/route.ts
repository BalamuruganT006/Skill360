import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {database,admin} from '@/lib/supabase';
import {allowedEmail,allowedAppSession} from '@/lib/access';
import {activitySchema,accountSchema,platforms} from '@/lib/self-study';
import {fetchGitHub} from '@/lib/github';
import {syncPlatform,syncedPlatforms} from '@/lib/platform-sync';
import {leetcodeCommunityConfigured} from '@/lib/leetcode-sync';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
class Failure extends Error{constructor(public status:number,message:string){super(message)}}
function checked<T extends {data?:unknown;error:{message:string;code?:string}|null}>(r:T):NonNullable<T extends {data?:infer D}?D:unknown>{if(r.error)throw new Failure(r.error.code==='23505'?409:400,r.error.code==='23505'?'A log already exists for this platform and date. Edit it explicitly.':'Unable to save this record. Check your scope and the entered values.');return r.data as NonNullable<T extends {data?:infer D}?D:unknown>}
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function all<T>(page:(a:number,b:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>){const rows:T[]=[];for(let i=0;;i+=1000){const r=await page(i,i+999);checked(r);rows.push(...r.data||[]);if((r.data?.length||0)<1000)return rows}}
async function handle(req:NextRequest,ctx:{params:Promise<{path?:string[]}>}){
 try{
  const [group,key]=(await ctx.params).path||[],method=req.method;
  if(method!=='GET'){
   const origin=process.env.NEXT_PUBLIC_SITE_URL?new URL(process.env.NEXT_PUBLIC_SITE_URL).origin:new URL(req.url).origin;
   const allowed=process.env.NODE_ENV==='development'?[origin,'http://127.0.0.1:3000','http://localhost:3000']:[origin];
   if(!allowed.includes(req.headers.get('origin')||''))throw new Failure(403,'Invalid request origin');
   if(Number(req.headers.get('content-length')||0)>20000)throw new Failure(413,'Request too large');
  }
  const db=await database(),{data:{user}}=await db.auth.getUser();if(!user)throw new Failure(401,'Please sign in');
  const claims=await db.auth.getClaims(),exception=!allowedEmail(user.email)&&(await db.rpc('allowed_google_session')).data===true;
  if(claims.error||!claims.data||!allowedAppSession(user,claims.data.claims,exception))throw new Failure(403,'Approved account required');
  const me=checked(await db.from('profiles').select('id,role').eq('auth_id',user.id).single());
  if(method==='GET'&&group==='comparison'&&!key){
   if(me.role!=='faculty'&&me.role!=='hod')throw new Failure(403,'Staff access required');
   // Use the signed-in client and restrict both mentor slots before returning totals.
   const [directory,stats]=await Promise.all([
    all<{user_id:number}>((a,b)=>{
     const query=db.from('students').select('user_id');
     if(me.role==='faculty')query.or(`mentor_id.eq.${Number(me.id)},secondary_mentor_id.eq.${Number(me.id)}`);
     return query.order('user_id').range(a,b);
    }),
    all<{student_id:number;practice_minutes_30d:number;problems_30d:number}>((a,b)=>
     db.from('student_analytics').select('student_id,practice_minutes_30d,problems_30d').order('student_id').range(a,b))
   ]);
   const allowed=new Set(directory.map(s=>s.user_id));
   return json(stats.filter(r=>allowed.has(r.student_id)).map(r=>({
    student_id:r.student_id,minutes:Number(r.practice_minutes_30d)||0,problems:Number(r.problems_30d)||0
   })));
  }
  if(method==='GET'){
   const sid=z.coerce.number().int().positive().parse(req.nextUrl.searchParams.get('student_id')||(me.role==='student'?me.id:undefined));
   const student=await db.from('students').select('user_id').eq('user_id',sid).single();if(student.error)throw new Failure(404,'Student not found in your scope');
   if(group==='history')return json(checked(await db.from('study_audit').select('*').eq('student_id',sid).order('id',{ascending:false}).limit(100)));
   if(group)throw new Failure(404,'Not found');
   const [activities,accounts,state,events,snapshots,leetcode]=await Promise.all([
    all((a,b)=>db.from('study_activities').select('*').eq('student_id',sid).order('activity_date',{ascending:false}).order('id').range(a,b)),
    db.from('study_accounts').select('*').eq('student_id',sid),db.from('github_sync_state').select('student_id,username,last_synced_at,last_attempt_at,public_repos,followers').eq('student_id',sid).maybeSingle(),
    all((a,b)=>db.from('github_events').select('event_id,event_type,repo,occurred_at').eq('student_id',sid).order('occurred_at',{ascending:false}).order('event_id').range(a,b)),
    db.from('platform_sync_snapshots').select('platform,username,last_synced_at,status,metrics').eq('student_id',sid),
    leetcodeCommunityConfigured()?db.from('leetcode_community_snapshots').select('username,lifetime_easy,lifetime_medium,lifetime_hard,synced_at').eq('student_id',sid).order('month',{ascending:false}).limit(1).maybeSingle():Promise.resolve({data:null,error:null}),
   ]);
   return json({activities,accounts:checked(accounts),github:checked(state),events,platform_snapshots:checked(snapshots),leetcode:checked(leetcode)});
  }
  if(me.role!=='student')throw new Failure(403,'Students maintain their own self-study records. Staff have read-only monitoring access.');
  if(group==='accounts'){
   if(method==='DELETE'){const platform=z.enum(platforms).parse(key);checked(await db.from('study_accounts').delete().eq('student_id',me.id).eq('platform',platform));return json({ok:true})}
   if(method==='POST'){const body=accountSchema.parse(await req.json());return json(checked(await db.from('study_accounts').upsert({...body,student_id:me.id}).select().single()))}
  }
  if(group==='platform-sync'&&method==='POST'){
   const platform=z.enum(syncedPlatforms).parse(key);
   return json({status:await syncPlatform(me.id,platform)});
  }
  if(group==='github-sync'&&method==='POST'){
   const claim=await db.rpc('claim_github_sync');
   if(claim.error)throw new Failure(429,claim.error.message.includes('15 minutes')?'Wait 15 minutes between GitHub sync attempts.':'Connect your GitHub username before syncing.');
   const item=z.object({student_id:z.number(),username:z.string(),claim_id:z.uuid()}).parse(claim.data);
   let snapshot;try{snapshot=await fetchGitHub(item.username)}catch(e){throw new Failure(502,e instanceof z.ZodError?'GitHub returned an unsupported response. Try again later.':e instanceof Error?e.message:'GitHub sync failed')}
   const saved=await admin().rpc('complete_github_sync',{sid:item.student_id,claim:item.claim_id,login:item.username,snapshot});
   if(saved.error)throw new Failure(409,'Your connected GitHub account changed during syncing. Refresh and try again later.');return json({ok:true,events:snapshot.events.length});
  }
  if(group==='activities'){
   const id=key?z.coerce.number().int().positive().parse(key):null;
   if(method==='POST'&&!id){const body=activitySchema.parse(await req.json());return json(checked(await db.from('study_activities').insert({...body,student_id:me.id}).select().single()),201)}
   if(method==='PUT'&&id){const raw=await req.json(),version=z.number().int().positive().parse(raw.version),body=activitySchema.parse(raw);const rows=checked(await db.from('study_activities').update(body).eq('id',id).eq('student_id',me.id).eq('version',version).select());if(!rows.length)throw new Failure(409,'The activity changed. Refresh before editing.');return json(rows[0])}
   if(method==='DELETE'&&id){const version=z.coerce.number().int().positive().parse(req.nextUrl.searchParams.get('version'));const rows=checked(await db.from('study_activities').delete().eq('id',id).eq('student_id',me.id).eq('version',version).select('id'));if(!rows.length)throw new Failure(409,'The activity changed. Refresh before deleting.');return json({ok:true})}
  }
  throw new Failure(405,'Method not allowed');
 }catch(e){if(e instanceof Failure)return json({detail:e.message},e.status);if(e instanceof z.ZodError)return json({detail:e.issues.map(i=>i.message).join('; ')},422);if(e instanceof Error&&e.message==='CONFIGURATION_MISSING')return json({detail:'Supabase is not configured'},503);return json({detail:'Unable to complete the self-study request'},500)}
}
export {handle as GET,handle as POST,handle as PUT,handle as DELETE};

