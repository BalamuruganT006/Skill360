import {z} from 'zod';
import {githubUsername,type GitHubEvent} from './self-study';
const event=z.object({id:z.string().max(100),type:z.string().max(100),repo:z.object({name:z.string().max(200)}),created_at:z.iso.datetime(),public:z.boolean()});
export async function fetchGitHub(username:string,request:typeof fetch=fetch){
 const login=githubUsername.parse(username),headers:Record<string,string>={Accept:'application/vnd.github+json','User-Agent':'Skill360','X-GitHub-Api-Version':'2026-03-10'};
 if(process.env.GITHUB_TOKEN)headers.Authorization=`Bearer ${process.env.GITHUB_TOKEN}`;
 const deadline=AbortSignal.timeout(12000);
 async function get(path:string){
  const response=await request(`https://api.github.com/users/${encodeURIComponent(login)}${path}`,{headers,redirect:'error',cache:'no-store',signal:deadline});
  if(response.status===404)throw new Error('GitHub user not found');
  if(response.status===429||(response.status===403&&(response.headers.get('x-ratelimit-remaining')==='0'||response.headers.has('retry-after'))))throw new Error('GitHub rate limit reached. Try again later.');
  if(response.status===401||response.status===403)throw new Error('GitHub API authorization unavailable. Contact the administrator.');
  if(!response.ok)throw new Error('GitHub is temporarily unavailable');
  return response.json();
 }
 const user=z.object({login:z.string(),public_repos:z.number().int().nonnegative(),followers:z.number().int().nonnegative(),type:z.string()}).parse(await get(''));
 if(user.type!=='User')throw new Error('Connect a personal GitHub account, not an organization');
 const events:GitHubEvent[]=[];
 for(let page=1;page<=3;page++){
  const entries=z.array(event).max(100).parse(await get(`/events/public?per_page=100&page=${page}`));
  for(const e of entries)if(e.public)events.push({event_id:e.id,event_type:e.type,repo:e.repo.name,occurred_at:e.created_at});
  if(entries.length<100)break;
 }
 return {username:user.login,public_repos:user.public_repos,followers:user.followers,events:Array.from(new Map(events.map(e=>[e.event_id,e])).values())};
}
