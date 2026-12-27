import {NextResponse} from 'next/server';
import {database} from '@/lib/supabase';
import {indiaDate} from '@/lib/self-study';
import {monitoringRows,type AnalyticsRow,type CodingRow,type EvidenceRow} from '@/lib/hod-monitoring';
import type {ScoringPolicy} from '@/lib/assessments';

export const dynamic='force-dynamic';
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function readAll<T>(query:(start:number,end:number)=>PromiseLike<{data:T[]|null;error:unknown}>){
 const rows:T[]=[];
 for(let start=0;;start+=500){
  const {data,error}=await query(start,start+499);
  if(error||!data)throw Error('Monitoring data unavailable');
  rows.push(...data);
  if(data.length<500)return rows;
 }
}
export async function GET(){
 try{
  const db=await database();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return json({detail:'Please sign in'},401);
  const [gate,profile]=await Promise.all([db.rpc('allowed_google_session'),db.from('profiles').select('role').eq('auth_id',user.id).single()]);
  if(gate.data!==true||profile.error||profile.data?.role!=='hod')return json({detail:'HOD access required'},403);
  const month=indiaDate().slice(0,7)+'-01';
  const [analytics,coding,evidence,policy,faculty]=await Promise.all([
   readAll<AnalyticsRow>((a,b)=>db.from('student_analytics').select('student_id,name,roll,year,semester,mentor,latest_assessment,approved,pending,rejected,practice_minutes_30d,problems_30d,github_events_30d').order('student_id').range(a,b)),
   readAll<CodingRow>((a,b)=>db.rpc('coding_leaderboard',{period:month}).order('student_id').range(a,b)),
   readAll<EvidenceRow>((a,b)=>db.from('achievements').select('student_id,category,subcategory,status').in('status',['approved','pending']).order('id').range(a,b)),
   db.from('scoring_policy').select('*').maybeSingle(),
   db.from('profiles').select('id',{count:'exact',head:true}).eq('role','faculty')
  ]);
  if(policy.error||faculty.error)throw Error('Monitoring configuration unavailable');
  return json({rows:monitoringRows(analytics,coding,evidence,policy.data as ScoringPolicy|null),month,generatedAt:new Date().toISOString(),policyConfigured:!!policy.data,facultyCount:faculty.count??0});
 }catch(error){
  console.error('HOD monitoring failed',error instanceof Error?error.name:'Unknown');
  return json({detail:'Unable to load department monitoring. Try again.'},503);
 }
}
