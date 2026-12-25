import {NextRequest,NextResponse} from 'next/server';
import {database} from '@/lib/supabase';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
 const respond=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
 try{
  const origin=process.env.NEXT_PUBLIC_SITE_URL?new URL(process.env.NEXT_PUBLIC_SITE_URL).origin:new URL(req.url).origin;
  const allowed=process.env.NODE_ENV==='development'?[origin,'http://127.0.0.1:3000','http://localhost:3000']:[origin];
  const requestOrigin=req.headers.get('origin')||'';
  if(!allowed.includes(requestOrigin))return respond({detail:'Invalid request origin'},403);
  const db=await database();
  const {data,error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:`${requestOrigin}/auth/callback`,skipBrowserRedirect:true,queryParams:{prompt:'select_account'}}});
  if(error||!data.url)return respond({detail:'Google sign-in is unavailable. Check the Supabase Google provider settings.'},400);
  return respond({url:data.url});
 }catch{return respond({detail:'Google sign-in is not configured or is temporarily unavailable.'},503)}
}
