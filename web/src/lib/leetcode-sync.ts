import 'server-only';
import {z} from './zod';
import {monthlySchema} from './coding-contests';
import {indiaDate} from './self-study';
import {admin} from './supabase';
import {fetchCommunityLeetcode} from './leetcode-community';
const usernameSchema=z.string().trim().min(1).max(50).regex(/^[A-Za-z0-9_.-]+$/);
const claimSchema=z.object({student_id:z.number().int().positive(),username:usernameSchema,claim_id:z.uuid()});
const feedSchema=z.object({username:usernameSchema,month:z.iso.date(),easy:z.number().int().min(0).max(10000),medium:z.number().int().min(0).max(10000),hard:z.number().int().min(0).max(10000),rating:z.number().int().min(0).max(100000).nullable(),global_rank:z.number().int().positive().nullable(),ranked_users:z.number().int().positive().nullable(),active_days:z.number().int().min(0).max(31),contests:z.number().int().min(0).max(100)});
export function leetcodeCommunityConfigured(){return process.env.LEETCODE_SYNC_MODE==='community';}
export function leetcodeConfigured(){if(leetcodeCommunityConfigured())return true;try{const url=new URL(process.env.LEETCODE_STATS_URL||'');return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}}
export async function fetchLeetcode(username:string,month:string,request:typeof fetch=fetch){
 const login=usernameSchema.parse(username),url=new URL(process.env.LEETCODE_STATS_URL||'');
 if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid LeetCode feed configuration');
 url.searchParams.set('username',login);url.searchParams.set('month',month);
 const headers:Record<string,string>={Accept:'application/json'};
 if(process.env.LEETCODE_STATS_TOKEN)headers.Authorization=`Bearer ${process.env.LEETCODE_STATS_TOKEN}`;
 const response=await request(url,{headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('LeetCode data provider unavailable');
 const result=feedSchema.parse(await response.json());
 if(result.username.toLowerCase()!==login.toLowerCase()||result.month!==month)throw Error('Provider returned a different account or month');
 monthlySchema.parse({...result,platform:'LeetCode'});
 const days=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
 if(result.active_days>days)throw Error('Invalid activity day count');
 return result;
}
export async function syncLeetcode(studentId:number|null){
 if(!leetcodeConfigured())return 'unconfigured' as const;
 const root=admin(),claimed=await root.rpc('claim_leetcode_sync',{sid:studentId});
 if(claimed.error)throw Error('Unable to claim sync');
 if(!claimed.data)return 'not_due' as const;
 const claim=claimSchema.parse(claimed.data);
 try{
  const month=indiaDate().slice(0,7)+'-01',community=leetcodeCommunityConfigured();
  const metrics=community?await fetchCommunityLeetcode(claim.username,month):await fetchLeetcode(claim.username,month);
  const saved=await root.rpc(community?'complete_community_leetcode_sync':'complete_leetcode_sync',{sid:claim.student_id,claim:claim.claim_id,login:claim.username,metrics});
  if(saved.error||saved.data!==true)throw Error('Sync could not be saved');
  return 'synced' as const;
 }catch{
  await root.from('leetcode_sync_state').update({status:'failed',claim_id:null}).eq('student_id',claim.student_id).eq('claim_id',claim.claim_id);
  return 'failed' as const;
 }
}

