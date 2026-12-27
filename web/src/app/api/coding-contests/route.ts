import {NextRequest,NextResponse} from 'next/server';
import {database} from '@/lib/supabase';
import {z} from '@/lib/zod';
import {contestSchema,monthlySchema,monthSchema,scoringSchema} from '@/lib/coding-contests';
import {indiaDate} from '@/lib/self-study';
import {leetcodeConfigured,leetcodeCommunityConfigured} from '@/lib/leetcode-sync';
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function allRows<T>(page:(start:number,end:number)=>PromiseLike<{data:T[]|null;error:unknown}>){
 const data:T[]=[];
 for(let start=0;;start+=500){
  const result=await page(start,start+499);
  if(result.error)return {data:null,error:result.error};
  data.push(...(result.data||[]));
  if((result.data?.length||0)<500)return {data,error:null};
 }
}
export async function GET(req:NextRequest){return handle(req)}
export async function POST(req:NextRequest){return handle(req)}
async function handle(req:NextRequest){
 try{
  if(req.method==='POST'&&(req.headers.get('origin')!==new URL(process.env.NEXT_PUBLIC_SITE_URL||req.url).origin))return json({detail:'Invalid origin'},403);
  if(Number(req.headers.get('content-length')||0)>20000)return json({detail:'Request too large'},413);
  const db=await database(),{data:{user}}=await db.auth.getUser();if(!user)return json({detail:'Please sign in'},401);
  const gate=await db.rpc('allowed_google_session'),me=await db.from('profiles').select('id,role').eq('auth_id',user.id).single();
  if(gate.data!==true||me.error)return json({detail:'Approved account required'},403);
  const role=me.data.role,id=me.data.id;
  if(req.method==='GET'){
   const month=monthSchema.parse(req.nextUrl.searchParams.get('month')||indiaDate().slice(0,7)+'-01');
   const prev=new Date(month+'T00:00:00Z');prev.setUTCMonth(prev.getUTCMonth()-1);
   const [rows,previous,contests,attendance,monthly,policy,lc,lcState,account,session,snapshot]=await Promise.all([
    allRows((a,b)=>db.rpc('coding_leaderboard',{period:month}).range(a,b)),allRows((a,b)=>db.rpc('coding_leaderboard',{period:prev.toISOString().slice(0,10)}).range(a,b)),allRows((a,b)=>db.from('coding_contests').select('*').order('contest_date').order('id').range(a,b)),allRows((a,b)=>db.from('coding_attendance').select('*').eq('student_id',id).order('contest_id').range(a,b)),db.from('coding_monthly').select('*').eq('student_id',id).eq('month',month),db.from('coding_scoring').select('*').single(),db.from('leetcode_monthly').select('*').eq('student_id',id).eq('month',month).maybeSingle(),db.from('leetcode_sync_state').select('username,status,last_attempt_at,last_synced_at').eq('student_id',id).maybeSingle(),db.from('study_accounts').select('username').eq('student_id',id).eq('platform','LeetCode').maybeSingle(),db.auth.getSession(),leetcodeCommunityConfigured()?db.from('leetcode_community_snapshots').select('username,lifetime_easy,lifetime_medium,lifetime_hard,baseline_at,synced_at').eq('student_id',id).eq('month',month).maybeSingle():Promise.resolve({data:null,error:null})
   ]);
   if([rows,previous,contests,attendance,monthly,policy,lc,lcState,account,session,snapshot].some(r=>r.error))return json({detail:'Unable to load coding contest data'},500);
   return json({rows:rows.data,previous:previous.data,contests:contests.data,attendance:attendance.data,monthly:monthly.data,policy:policy.data,leetcode:lc.data,leetcode_state:lcState.data,leetcode_username:account.data?.username??null,leetcode_configured:leetcodeConfigured(),leetcode_community:leetcodeCommunityConfigured(),leetcode_snapshot:snapshot.data,realtime_token:session.data.session?.access_token??null});
  }
  const body=await req.json();let result;
  if(body.action==='contest'&&role==='hod'){
   const values=contestSchema.parse(body.values);result=body.id?await db.from('coding_contests').update(values).eq('id',z.number().int().positive().parse(body.id)).select():await db.from('coding_contests').insert(values).select();
  }else if(body.action==='policy'&&role==='hod')result=await db.from('coding_scoring').update(scoringSchema.parse(body.values)).eq('id',1).select();
  else if(body.action==='monthly'&&role==='student')result=await db.from('coding_monthly').upsert({...monthlySchema.parse(body.values),student_id:id}).select();
  else if(body.action==='attendance'&&role==='student'){
   const contest_id=z.number().int().positive().parse(body.id);result=body.attended===true?await db.from('coding_attendance').upsert({contest_id,student_id:id},{ignoreDuplicates:true}).select():await db.from('coding_attendance').delete().eq('contest_id',contest_id).eq('student_id',id);
  }else return json({detail:'Access denied'},403);
  if(result.error)return json({detail:'Unable to save. Check values, permissions and contest dates.'},400);
  return json({ok:true});
 }catch(e){return json({detail:e instanceof z.ZodError?e.issues.map(i=>i.message).join('; '):'Unable to complete coding contest request'},e instanceof z.ZodError?422:500)}
}

