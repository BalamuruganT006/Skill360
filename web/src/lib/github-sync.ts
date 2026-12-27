import 'server-only';
import {admin} from './supabase';
import {z} from './zod';
import {fetchGitHub} from './github';
const claimSchema=z.object({student_id:z.number().int().positive(),username:z.string(),claim_id:z.uuid()});
export async function syncDueGitHub(studentId:number|null){
 const root=admin(),claim=await root.rpc('claim_due_github_sync',{sid:studentId});
 if(claim.error)throw new Error('Unable to claim GitHub sync');
 if(!claim.data)return 'not_due' as const;
 const {student_id,username,claim_id}=claimSchema.parse(claim.data);
 try{
  const snapshot=await fetchGitHub(username);
  const saved=await root.rpc('complete_github_sync',{sid:student_id,claim:claim_id,login:username,snapshot});
  if(saved.error)throw new Error('GitHub account changed or sync could not be saved');
  return 'synced' as const;
 }catch{
  await root.from('github_sync_state').update({claim_id:null}).eq('student_id',student_id).eq('claim_id',claim_id);
  return 'failed' as const;
 }
}
