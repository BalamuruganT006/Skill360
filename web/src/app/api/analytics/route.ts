import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {database} from '@/lib/supabase';
import {allowedEmail,allowedAppSession} from '@/lib/access';
import {analyticsFilters,reportKinds,createCsv} from '@/lib/reports';
import {scoreAssessment,type AssessmentInput,type ScoringPolicy} from '@/lib/assessments';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=30;
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(req:NextRequest){
 try{
  const filter=analyticsFilters.parse(Object.fromEntries(req.nextUrl.searchParams));
  const db=await database(),{data:{user}}=await db.auth.getUser();if(!user)return json({detail:'Please sign in'},401);
  const claims=await db.auth.getClaims(),exception=!allowedEmail(user.email)&&(await db.rpc('allowed_google_session')).data===true;
  if(claims.error||!claims.data||!allowedAppSession(user,claims.data.claims,exception))return json({detail:'Approved account required'},403);
  const profile=await db.from('profiles').select('role').eq('auth_id',user.id).single();if(profile.error)return json({detail:'Account not provisioned'},403);
  const quota=await db.rpc('consume_report_quota',{p_action:req.nextUrl.searchParams.has('report')?'report':'analytics'});
  if(quota.error)return json({detail:'Reporting quota check unavailable'},503);
  if(quota.data!==true)return json({detail:'Reporting request limit reached. Try again next minute.'},429);
  const params={p_year:filter.year??null,p_semester:filter.semester??null,p_mentor:filter.mentor??null,p_student:filter.student??null,p_search:filter.search};
  const policyResult=await db.from('scoring_policy').select('*').maybeSingle();if(policyResult.error)return json({detail:'Unable to read scoring configuration'},503);
  const policy=policyResult.data as ScoringPolicy|null;
  if(req.nextUrl.searchParams.has('report')){
   const kind=z.enum(reportKinds).parse(req.nextUrl.searchParams.get('report'));
   const result=await db.rpc('export_report',{...params,p_kind:kind});if(result.error)return json({detail:'Unable to generate report. Try narrower filters.'},503);
   let rows=result.data as Record<string,unknown>[];
   if(kind==='assessments')rows=rows.map(row=>({...row,...scoreAssessment(row as unknown as AssessmentInput,policy)}));
   const csv=createCsv(kind,rows);
   return new NextResponse(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="skill360-${kind}.csv"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  const result=await db.rpc('analytics_dashboard',{...params,p_offset:(filter.page-1)*25,p_limit:25});
  if(result.error)return json({detail:'Analytics are temporarily unavailable. Try narrower filters.'},503);
  const data=result.data;data.records=data.records.map((r:Record<string,unknown>)=>({...r,performance:r.latest_assessment?scoreAssessment(r.latest_assessment as AssessmentInput,policy):{score:null,classification:'No assessments',missing:[]}}));
  return json({...data,page:filter.page,pageSize:25,scoringConfigured:!!policy,generatedAt:new Date().toISOString()});
 }catch(e){if(e instanceof z.ZodError)return json({detail:'Invalid analytics filters'},422);if(e instanceof Error&&e.message==='REPORT_TOO_LARGE')return json({detail:'Report exceeds 5,000 rows or 3 MB. Narrow the filters and try again.'},413);if(e instanceof Error&&e.message==='CONFIGURATION_MISSING')return json({detail:'Supabase is not configured'},503);return json({detail:'Unable to load analytics'},500)}
}
