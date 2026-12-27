import 'server-only';
import {z} from './zod';
import {indiaDate} from './self-study';

const count=z.number().int().min(0).max(10000);
const envelope=z.object({status:z.literal('success'),username:z.string(),data:z.unknown()});
const statsSchema=z.object({byDifficulty:z.object({easy:count,medium:count,hard:count})});
const contestsSchema=z.object({rating:z.number().min(0).max(100000).nullable(),globalRanking:z.number().int().nonnegative().nullable(),history:z.array(z.object({timestamp:z.number().int().positive()}))});
const heatmapSchema=z.object({dailyContributions:z.array(z.object({date:z.iso.date(),count:z.number().int().nonnegative()}))});
export const communityUrl='https://leetcode-stats.tashif.codes';

export async function fetchCommunityLeetcode(username:string,month:string,request:typeof fetch=fetch){
 const login=z.string().regex(/^[A-Za-z0-9_.-]{1,50}$/).parse(username);
 const signal=AbortSignal.timeout(12000);
 async function get(path:string){
  const response=await request(`${communityUrl}/${encodeURIComponent(login)}/${path}`,{headers:{Accept:'application/json'},cache:'no-store',redirect:'error',signal});
  if(!response.ok)throw Error('Community statistics unavailable');
  const payload=await response.json(),parsed=envelope.parse(payload);
  if(parsed.username.toLowerCase()!==login.toLowerCase())throw Error('Incorrect account');
  return {payload,data:parsed.data};
 }
 const [stats,contests,heatmap]=await Promise.all([get('stats'),get('contests'),get('heatmap')]);
 const totals=statsSchema.parse(stats.data).byDifficulty,competition=contestsSchema.parse(contests.data),activity=heatmapSchema.parse(heatmap.data);
 const participants=z.number().int().positive().safeParse(contests.payload.totalParticipants);
 const rank=competition.globalRanking;
 const validRank=participants.success&&rank!==null&&rank>0&&rank<=participants.data;
 const prefix=month.slice(0,7),today=indiaDate();
 const activeDays=new Set(activity.dailyContributions.filter(day=>day.count>0&&day.date.startsWith(prefix)&&day.date<=today).map(day=>day.date)).size;
 const attended=competition.history.filter(item=>{const date=indiaDate(new Date(item.timestamp*1000));return date.startsWith(prefix)&&date<=today;}).length;
 return {month,...totals,rating:competition.rating&&competition.rating>0?Math.round(competition.rating):null,global_rank:validRank?rank:null,ranked_users:validRank?participants.data:null,active_days:activeDays,contests:attended};
}
