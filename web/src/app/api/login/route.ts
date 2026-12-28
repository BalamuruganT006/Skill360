import { renewIdle } from '@/lib/idle-server';
import {NextRequest,NextResponse} from 'next/server';
import {database} from '@/lib/supabase';
import {z} from '@/lib/zod';
export async function POST(req:NextRequest){
 const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(req.headers.get('origin')!==new URL(process.env.NEXT_PUBLIC_SITE_URL||req.url).origin)return json({detail:'Invalid request origin'},403);
 try{
  if(Number(req.headers.get('content-length')||0)>4096)return json({detail:'Request too large'},413);
  const input=z.object({email:z.email().max(150),password:z.string().min(1).max(128)}).parse(await req.json());
  const db=await database();const signed=await db.auth.signInWithPassword({email:input.email.trim().toLowerCase(),password:input.password});
  if(signed.error)return json({detail:signed.error.status===429?'Too many attempts. Try again later.':'Email or password is incorrect, or password sign-in is unavailable.'},signed.error.status===429?429:401);
  const gate=await db.rpc('can_authenticate_session');
  if(gate.error||gate.data!==true){await db.auth.signOut();return json({detail:'This account is not approved for password sign-in.'},403)}
  return renewIdle(json({ok:true}));
 }catch(e){return json({detail:e instanceof z.ZodError?'Enter a valid email and password.':'Unable to sign in. Check Supabase configuration.'},e instanceof z.ZodError?422:503)}
}
