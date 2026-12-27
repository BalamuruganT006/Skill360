import {NextRequest,NextResponse} from 'next/server';
import {database} from '@/lib/supabase';
import {syncDueGitHub} from '@/lib/github-sync';
import {timingSafeEqual} from 'node:crypto';
export const maxDuration=60;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==new URL(process.env.NEXT_PUBLIC_SITE_URL||req.url).origin)return json({detail:'Invalid origin'},403);
 try{
  const db=await database(),{data:{user}}=await db.auth.getUser();if(!user)return json({detail:'Please sign in'},401);
  const [gate,profile]=await Promise.all([db.rpc('allowed_google_session'),db.from('profiles').select('id,role').eq('auth_id',user.id).single()]);
  if(gate.data!==true||profile.error||profile.data.role!=='student')return json({detail:'Student account required'},403);
  return json({status:await syncDueGitHub(profile.data.id)});
 }catch{return json({detail:'Unable to sync GitHub'},503)}
}
export async function GET(req:NextRequest){
 const secret=process.env.CRON_SECRET,provided=req.headers.get('authorization')||'',expected=`Bearer ${secret}`;
 if(!secret||Buffer.byteLength(provided)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(provided),Buffer.from(expected)))return json({detail:'Unauthorized'},401);
 // Scheduled department-wide imports need a token to avoid exhausting shared anonymous limits.
 if(!process.env.GITHUB_TOKEN)return json({status:'token_required'},503);
 try{
  let synced=0,failed=0;
  for(let i=0;i<3;i++){
   const status=await syncDueGitHub(null);
   if(status==='not_due')break;
   if(status==='failed'){failed++;break;}
   synced++;
  }
  return json({synced,failed});
 }catch{return json({detail:'GitHub sync job failed'},503)}
}
