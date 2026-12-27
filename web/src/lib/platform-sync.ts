import 'server-only';
import {z} from './zod';
import {admin} from './supabase';
export const syncedPlatforms=['HackerRank','CodeChef'] as const;
export type SyncedPlatform=typeof syncedPlatforms[number];
const hosts={HackerRank:'https://hackerrank-stats.tashif.codes',CodeChef:'https://codechef-stats.tashif.codes'};
const nonnegative=z.number().finite().nonnegative();
const envelope=z.object({status:z.literal('success'),username:z.string(),platform:z.string(),data:z.unknown()});
const statsSchema=z.object({totalSolved:nonnegative.int().nullable().optional()});
const contestSchema=z.object({count:nonnegative.int().nullable().optional(),rating:nonnegative.nullable().optional(),globalRanking:nonnegative.int().nullable().optional()});
const claimSchema=z.object({username:z.string(),claim_id:z.uuid()});
export async function fetchPlatformMetrics(platform:SyncedPlatform,username:string,request:typeof fetch=fetch){
 const handle=z.string().regex(/^[A-Za-z0-9_.-]{1,50}$/).parse(username);
 const signal=AbortSignal.timeout(25000);
 async function read(endpoint:string){
  const response=await request(hosts[platform]+'/'+encodeURIComponent(handle)+'/'+endpoint,{headers:{Accept:'application/json'},cache:'no-store',redirect:'error',signal});
  if(!response.ok)throw Error('Public statistics provider unavailable');
  const body=envelope.parse(await response.json());
  if(body.username.toLowerCase()!==handle.toLowerCase()||body.platform!==platform.toLowerCase())throw Error('Incorrect account');
  return body.data;
 }
 const stats=statsSchema.parse(await read('stats'));
 // HackerRank's practice-track rank is not a global contest rank.
 const contests=await read('contests').then(data=>contestSchema.parse(data)).catch(()=>null);
 return {total_solved:stats.totalSolved??null,contests:contests?.count??null,rating:platform==='CodeChef'?contests?.rating??null:null,global_rank:platform==='CodeChef'?contests?.globalRanking??null:null};
}
export async function syncPlatform(studentId:number,platform:SyncedPlatform){
 const root=admin(),claim=await root.rpc('claim_platform_sync',{sid:studentId,selected_platform:platform});
 if(claim.error)throw Error('Unable to claim platform sync');
 if(!claim.data)return 'not_due' as const;
 const {username,claim_id}=claimSchema.parse(claim.data);
 try{
  const snapshot=await fetchPlatformMetrics(platform,username);
  const saved=await root.rpc('complete_platform_sync',{sid:studentId,selected_platform:platform,login:username,claim:claim_id,snapshot});
  if(saved.error||saved.data!==true)throw Error('Unable to save platform sync');
  return 'synced' as const;
 }catch{
  await root.from('platform_sync_snapshots').update({status:'failed',claim_id:null}).eq('student_id',studentId).eq('platform',platform).eq('claim_id',claim_id);
  return 'failed' as const;
 }
}
