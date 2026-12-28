import { renewIdle } from '@/lib/idle-server';
import {NextRequest,NextResponse} from 'next/server';
import {database} from '@/lib/supabase';
import {allowedEmail,allowedGoogleSession} from '@/lib/access';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const configuredOrigin=process.env.NEXT_PUBLIC_SITE_URL?new URL(process.env.NEXT_PUBLIC_SITE_URL).origin:new URL(req.url).origin;
 const host=req.headers.get('host');
 const origin=process.env.NODE_ENV==='development'&&['localhost:3000','127.0.0.1:3000'].includes(host||'')?`http://${host}`:configuredOrigin;
 const redirect=(path:string)=>{const response=NextResponse.redirect(new URL(path,origin));response.headers.set('Cache-Control','private, no-store');return response};
 const code=req.nextUrl.searchParams.get('code');
 if(!code||req.nextUrl.searchParams.has('error'))return redirect('/?auth_error=google_failed');
 try{
  const db=await database();const exchanged=await db.auth.exchangeCodeForSession(code);
  if(exchanged.error)return redirect('/?auth_error=google_failed');
  const {data:{user},error}=await db.auth.getUser();
  if(error||!user){await db.auth.signOut();return redirect('/?auth_error=google_failed')}
  const claims=await db.auth.getClaims();
  const exception=!allowedEmail(user.email)&&(await db.rpc('allowed_google_session')).data===true;
  if(claims.error||!claims.data||!allowedGoogleSession(user,claims.data.claims,exception)){await db.auth.signOut();return redirect('/?auth_error=email_not_allowed')}
  const profile=await db.from('profiles').select('id,role').eq('auth_id',user.id).single();
  if(profile.error||!profile.data||!['hod','faculty','student'].includes(profile.data.role)){
   await db.auth.signOut();return redirect('/?auth_error=not_provisioned');
  }
  return renewIdle(redirect('/'));
 }catch{return redirect('/?auth_error=google_failed')}
}
