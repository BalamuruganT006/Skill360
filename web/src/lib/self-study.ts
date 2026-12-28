import {z} from './zod';
export const platforms=['LeetCode','HackerRank','CodeChef','GitHub','Other'] as const;
// India has a fixed UTC offset. Locale date order can vary across browsers.
export function indiaDate(date=new Date()){
 const local=new Date(date.getTime()+330*60_000);
 return Number.isFinite(local.getTime())?local.toISOString().slice(0,10):'';
}
export const githubUsername=z.string().trim().min(1).max(39).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i).refine(v=>!v.includes('--'),'Invalid GitHub username');
export const accountSchema=z.object({platform:z.enum(platforms),username:z.string().trim().min(1).max(50).regex(/^[a-z0-9_.-]+$/i)}).refine(v=>v.platform!=='GitHub'||githubUsername.safeParse(v.username).success,'Invalid GitHub username');
export const activitySchema=z.object({platform:z.enum(platforms),activity_date:z.iso.date().refine(d=>d<=indiaDate(),'Future dates are not allowed'),minutes:z.number().int().min(0).max(1440),problems:z.number().int().min(0).max(1000),topic:z.string().trim().min(2).max(150),note:z.string().trim().max(1000).default('')}).refine(v=>v.minutes>0||v.problems>0,'Enter minutes or problems completed');
export type Activity=z.infer<typeof activitySchema>&{id:number;student_id:number;version:number;student?:{roll:string;profile:{name:string}}};
export type StudyAccount={student_id:number;platform:string;username:string};
export type GitHubEvent={event_id:string;event_type:string;repo:string;occurred_at:string};
export type GitHubState={student_id:number;username:string|null;last_synced_at:string|null;last_attempt_at:string|null;public_repos:number|null;followers:number|null};
function addDays(date:string,days:number){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
export function periodStart(date:string,period:'daily'|'weekly'|'monthly'){
 if(period==='monthly')return date.slice(0,7)+'-01';
 if(period==='weekly'){const day=new Date(date+'T00:00:00Z').getUTCDay();return addDays(date,-((day+6)%7))}return date;
}
export function studySummary(activities:Activity[],events:GitHubEvent[],date=indiaDate(),period:'daily'|'weekly'|'monthly'='weekly'){
 const start=periodStart(date,period),rows=activities.filter(a=>a.activity_date>=start&&a.activity_date<=date);
 const publicEvents=events.filter(e=>{const day=indiaDate(new Date(e.occurred_at));return day>=start&&day<=date});
 const days=new Set(activities.filter(a=>a.activity_date<=date).map(a=>a.activity_date));
 let streak=0,cursor=days.has(date)?date:addDays(date,-1);while(days.has(cursor)){streak++;cursor=addDays(cursor,-1)}
 return {start,end:date,minutes:rows.reduce((n,a)=>n+a.minutes,0),problems:rows.reduce((n,a)=>n+a.problems,0),activeDays:new Set(rows.map(a=>a.activity_date)).size,publicEvents:publicEvents.length,streak};
}
export function profileUrl(platform:string,username:string){const hosts:Record<string,string>={LeetCode:'https://leetcode.com/u/',HackerRank:'https://www.hackerrank.com/profile/',CodeChef:'https://www.codechef.com/users/',GitHub:'https://github.com/'};return hosts[platform]?hosts[platform]+encodeURIComponent(username):null}
