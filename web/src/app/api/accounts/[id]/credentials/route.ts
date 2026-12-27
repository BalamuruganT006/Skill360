import {NextRequest,NextResponse} from 'next/server';
import {database,admin} from '@/lib/supabase';
import {credentialInput,initialPassword} from '@/lib/password';
import {randomFacultyPassword} from '@/lib/faculty-credentials';
import {allowedEmail} from '@/lib/access';
import {z} from '@/lib/zod';
export async function POST(req:NextRequest,ctx:{params:Promise<{id:string}>}){
 const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 if(req.headers.get('origin')!==new URL(process.env.NEXT_PUBLIC_SITE_URL||req.url).origin)return json({detail:'Invalid request origin'},403);
 try{
  if(Number(req.headers.get('content-length')||0)>4096)return json({detail:'Request too large'},413);
  const db=await database();const {data:{user}}=await db.auth.getUser();if(!user)return json({detail:'Please sign in'},401);
  const gate=await db.rpc('allowed_google_session');const me=await db.from('profiles').select('role').eq('auth_id',user.id).single();
  if(gate.error||gate.data!==true||me.error||me.data.role!=='hod')return json({detail:'HOD access required'},403);
  const id=z.coerce.number().int().positive().parse((await ctx.params).id);
  const body=await req.json();
  const target=await db.from('profiles').select('name,email,role,auth_id').eq('id',id).single();
  if(target.error||!target.data||!['student','faculty'].includes(target.data.role)||!allowedEmail(target.data.email))return json({detail:'Eligible student or faculty account required'},422);
  const faculty=target.data.role==='faculty';
  const password=faculty?(z.object({mode:z.literal('random')}).parse(body),randomFacultyPassword()):initialPassword(target.data.name,credentialInput.parse(body).dob);
  const root=admin();const account=await root.auth.admin.getUserById(target.data.auth_id);
  if(account.error||!account.data.user||account.data.user.email?.toLowerCase()!==target.data.email.toLowerCase())return json({detail:'Account email does not match the approved directory.'},409);
  const saved=await root.auth.admin.updateUserById(target.data.auth_id,{password,email_confirm:true,app_metadata:{...account.data.user.app_metadata,password_enabled:true,must_change_password:faculty}});
  if(saved.error)return json({detail:'Unable to initialize password. Check Supabase Email provider settings and password policy.'},400);
  return json(faculty?{ok:true,temporaryPassword:password,email:target.data.email}:{ok:true});
 }catch(e){return json({detail:e instanceof z.ZodError?'Enter a valid date of birth for students or request a random faculty password.':e instanceof Error&&e.message.startsWith('Use a name')?e.message:'Unable to initialize credentials.'},422)}
}
