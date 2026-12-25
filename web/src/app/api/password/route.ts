import {NextRequest,NextResponse} from 'next/server';
import {database,admin} from '@/lib/supabase';
import {z} from '@/lib/zod';
export async function POST(req:NextRequest){
 const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(req.headers.get('origin')!==new URL(process.env.NEXT_PUBLIC_SITE_URL||req.url).origin)return json({detail:'Invalid request origin'},403);
 try{
  if(Number(req.headers.get('content-length')||0)>4096)return json({detail:'Request too large'},413);
  const input=z.object({password:z.string().min(12).max(128),current_password:z.string().min(1).max(128)}).refine(v=>v.password!==v.current_password,'Choose a different password').parse(await req.json());
  const db=await database();const {data:{user}}=await db.auth.getUser();
  if(!user)return json({detail:'Please sign in'},401);
  const gate=await db.rpc('password_identity_session');
  if(gate.error||gate.data!==true)return json({detail:'Password account required'},403);
  const updated=await db.auth.updateUser(input);
  if(updated.error)return json({detail:'Password could not be changed. Check your current password and use a stronger new password.'},400);
  const cleared=await admin().auth.admin.updateUserById(user.id,{app_metadata:{...user.app_metadata,must_change_password:false}});
  if(cleared.error)return json({detail:'Password changed but account activation failed. Sign in with your new password and retry, or contact the HOD.'},503);
  await db.auth.refreshSession();return json({ok:true});
 }catch(e){return json({detail:e instanceof z.ZodError?'Use a different password with 12–128 characters.':'Unable to change password.'},e instanceof z.ZodError?422:503)}
}
