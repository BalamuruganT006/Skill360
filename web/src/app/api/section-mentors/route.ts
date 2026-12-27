import {NextRequest,NextResponse} from 'next/server';
import {database} from '@/lib/supabase';
import {z} from '@/lib/zod';

const input=z.object({academic_year:z.number().int().min(1).max(4),section:z.string().trim().min(1).max(10).transform(s=>s.toUpperCase()),mentor_one_id:z.number().int().positive(),mentor_two_id:z.number().int().positive()}).refine(v=>v.mentor_one_id!==v.mentor_two_id,'Choose two different faculty members.');
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function handle(req:NextRequest){
 try{
  if(req.method==='POST'){
   const origin=new URL(process.env.NEXT_PUBLIC_SITE_URL||req.url).origin;
   const allowed=process.env.NODE_ENV==='development'?[origin,'http://localhost:3000','http://127.0.0.1:3000']:[origin];
   if(!allowed.includes(req.headers.get('origin')||''))return json({detail:'Invalid request origin'},403);
   if(Number(req.headers.get('content-length')||0)>4096)return json({detail:'Request too large'},413);
  }
  const db=await database(),{data:{user}}=await db.auth.getUser();
  if(!user)return json({detail:'Please sign in'},401);
  const [gate,profile]=await Promise.all([db.rpc('allowed_google_session'),db.from('profiles').select('role').eq('auth_id',user.id).single()]);
  if(gate.error||gate.data!==true||profile.error||profile.data?.role!=='hod')return json({detail:'HOD access required'},403);
  if(req.method==='GET'){
   const rows=await db.from('section_mentor_assignments').select('*').order('academic_year').order('section');
   if(rows.error)return json({detail:'Unable to load section assignments'},503);
   return json(rows.data);
  }
  const value=input.parse(await req.json());
  const saved=await db.from('section_mentor_assignments').upsert(value,{onConflict:'academic_year,section'}).select().single();
  if(saved.error)return json({detail:'Unable to assign mentors. Select two eligible faculty members and try again.'},400);
  return json(saved.data);
 }catch(error){return json({detail:error instanceof z.ZodError?error.issues.map(i=>i.message).join('; '):'Unable to save section mentors'},error instanceof z.ZodError?422:503)}
}
export {handle as GET,handle as POST};
