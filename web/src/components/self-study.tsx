'use client';
import PracticeInsights from './practice-insights';
import PracticeComparison from './practice-comparison';
import type {Learner} from '@/lib/practice';
import VisualSummary from './visual-summary';
import {groupTotals} from '@/lib/distribution';
import {useEffect,useState,type FormEvent} from 'react';
import {platforms,indiaDate,studySummary,profileUrl,type Activity,type StudyAccount,type GitHubState,type GitHubEvent} from '@/lib/self-study';
type PlatformSnapshot={platform:string;username:string;status:string;last_synced_at:string|null;metrics:{total_solved:number|null;contests:number|null;rating:number|null;global_rank:number|null}|null};
type Data={activities:Activity[];accounts:StudyAccount[];github:GitHubState|null;events:GitHubEvent[];platform_snapshots?:PlatformSnapshot[];leetcode?:{username:string;lifetime_easy:number;lifetime_medium:number;lifetime_hard:number;synced_at:string}|null};
type Student=Learner;
async function request(path:string,method='GET',body?:unknown){const r=await fetch('/api/self-study'+path,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw new Error(data.detail||'Request failed');if(path.startsWith('?')){
 if(!data||typeof data!=='object')throw Error('Invalid practice record response.');
 for(const key of ['accounts','activities','events','platform_snapshots']){
  if(data[key]==null)data[key]=[];
  if(!Array.isArray(data[key]))throw Error('Unexpected practice record format.');
  data[key]=data[key].filter((row:unknown)=>row&&typeof row==='object');
 }
}
return data}
export default function SelfStudy({role,students}:{role:string;students:Student[]}){
 const [sid,setSid]=useState(students[0]?.user_id||0),[data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[editing,setEditing]=useState<Activity|null|undefined>(undefined),[period,setPeriod]=useState<'daily'|'weekly'|'monthly'>('weekly'),[date,setDate]=useState(indiaDate()),[platform,setPlatform]=useState(''),[history,setHistory]=useState<{id:number;kind:string;action:string;actor_name:string;created_at:string}[]|null>(null);
 const personal=role==='student';
 const [retry,setRetry]=useState(0);
 function selectStudent(id:number){
  if(id!==sid){
   setSid(id);setData(null);setHistory(null);setEditing(undefined);
   setSyncStatus('');setPlatformStatus({});setError('');setPlatform('');
  }
  requestAnimationFrame(()=>document.getElementById('practice-individual')?.scrollIntoView({block:'start'}));
 }
 const githubLogin=data?.accounts.find(a=>a.platform==='GitHub')?.username;
 const [syncStatus,setSyncStatus]=useState(''),[platformStatus,setPlatformStatus]=useState<Record<string,string>>({});
 const extraAccounts=data?.accounts.filter(a=>['HackerRank','CodeChef'].includes(a.platform)).map(a=>a.platform+':'+a.username).join('|')||'';
 useEffect(()=>{
  if(!personal||!sid||!extraAccounts)return;
  let active=true;
  async function refresh(){
   for(const item of extraAccounts.split('|')){
    const name=item.split(':')[0];
    try{const result=await request('/platform-sync/'+name,'POST');if(active&&result.status==='synced')setData(await request('?student_id='+sid));}catch{/* Keep the existing snapshot. */}
   }
  }
  void refresh();const timer=setInterval(()=>void refresh(),6*60*60*1000);return()=>{active=false;clearInterval(timer)};
 },[personal,sid,extraAccounts]);
 async function refreshPlatform(name:string){
  await run(async()=>{const result=name==='LeetCode'?await fetch('/api/leetcode-sync',{method:'POST'}).then(r=>r.json()):await request('/platform-sync/'+name,'POST');setPlatformStatus(x=>({...x,[name]:result.status==='synced'?'Statistics updated.':result.status==='not_due'?'Already checked recently. Next sync after six hours.':'Provider unavailable; previous data retained.'}));});
 }
 useEffect(()=>{if(!sid)return;let active=true;request('?student_id='+sid).then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[sid,retry]);
 useEffect(()=>{
  if(!personal||!sid||!githubLogin)return;
  let active=true;
  async function refreshGitHub(){
   try{
    const response=await fetch('/api/github-sync',{method:'POST'}),result=await response.json();
    if(!active)return;
    if(!response.ok){setSyncStatus(result.detail||'Automatic GitHub refresh unavailable.');return;}
    if(result.status==='synced'){
     const updated=await request('?student_id='+sid);if(active){setData(updated);setSyncStatus('GitHub activity updated.');}
    }else if(result.status==='failed')setSyncStatus('GitHub refresh failed. Previous snapshot retained.');
   }catch{if(active)setSyncStatus('Automatic GitHub refresh unavailable.');}
  }
  void refreshGitHub();const timer=setInterval(()=>void refreshGitHub(),6*60*60*1000);
  return()=>{active=false;clearInterval(timer);};
 },[personal,sid,githubLogin]);
 async function run(work:()=>Promise<void>){setBusy(true);setError('');try{await work();setData(await request('?student_id='+sid))}catch(e){setError(e instanceof Error?e.message:'Request failed')}finally{setBusy(false)}}
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);await run(async()=>{const body={platform:String(f.get('platform')),activity_date:String(f.get('activity_date')),minutes:Number(f.get('minutes')),problems:Number(f.get('problems')),topic:String(f.get('topic')),note:String(f.get('note')||''),...(editing?{version:editing.version}:{})};await request('/activities'+(editing?'/'+editing.id:''),editing?'PUT':'POST',body);setEditing(undefined)})}
 if(!sid)return <section className="card"><h2>Self-study</h2><p>No student profiles in your scope.</p></section>;
 const picker=!personal&&<label>Student for self-study<select disabled={busy} value={sid} onChange={e=>selectStudent(Number(e.target.value))}>{students.map(s=><option key={s.user_id} value={s.user_id}>{s.profile?.name||s.roll} · {s.roll}</option>)}</select></label>;
 const comparison=!personal&&<fieldset disabled={busy} className="min-w-0"><PracticeComparison students={students} choose={selectStudent}/></fieldset>;
 if(!data)return <div className="space-y-6">{comparison}<section className="card" id="practice-individual"><h2>Self-study</h2>{picker}
 {error?<p role="alert">{error} <button onClick={()=>{setError('');setRetry(n=>n+1)}}>Retry</button></p>:<p role="status">Loading self-study records…</p>}</section></div>;
 const summary=studySummary(data.activities,data.events,date,period),periodLogs=data.activities.filter(a=>a.activity_date>=summary.start&&a.activity_date<=date),activities=periodLogs.filter(a=>!platform||a.platform===platform);
 return <div className="space-y-6">{comparison}<p role="alert" className="error">{error}</p><section className="card" id="practice-individual"><div className="toolbar"><div><h2>Self-study and coding practice</h2><p>Manual practice logs and public GitHub activity, shown separately.</p></div>{personal&&<button className="primary" disabled={busy} onClick={()=>setEditing(null)}>Log practice</button>}</div><div className="filters">{picker}<label>Summary period<select value={period} onChange={e=>setPeriod(e.target.value as typeof period)}><option value="daily">Daily</option><option value="weekly">Weekly (Monday start)</option><option value="monthly">Monthly</option></select></label><label>Through date<input type="date" value={date} max={indiaDate()} onChange={e=>{if(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)&&e.target.value<=indiaDate())setDate(e.target.value)}}/></label></div><p>{summary.start} to {summary.end} (Asia/Kolkata). Summaries include all platforms.</p><div className="stats">{[['Practice minutes',summary.minutes],['Problems (self-reported)',summary.problems],['Active practice days',summary.activeDays],['Public GitHub events',summary.publicEvents]].map(([name,value])=><article key={name} className="card"><strong className="text-3xl">{value}</strong><p>{name}</p></article>)}</div>
 <div className="visual-grid">
  <VisualSummary title="Practice time by platform" unit="minutes" values={groupTotals(periodLogs,a=>a.platform,a=>a.minutes)}/>
  <VisualSummary title="Problems solved by platform" unit="problems" variant="bars" values={groupTotals(periodLogs,a=>a.platform,a=>a.problems)}/>
 </div>
 <p className="mt-4">Practice streak through the selected date: {summary.streak} days. Self-reported logs are not faculty-verified achievements.</p></section>
 <PracticeInsights logs={data.activities} end={date} streak={summary.streak}/>
 <section className="card"><h2>Connected platform profiles</h2><p>Usernames are student-provided; connecting a public profile does not verify ownership.</p>{data.accounts.map(a=>{const url=profileUrl(a.platform,a.username);return <div className="toolbar" key={a.platform}><span><strong>{a.platform}</strong>: {url?<a href={url} target="_blank" rel="noopener noreferrer" className="button">{a.username}</a>:a.username}</span>{personal&&<button disabled={busy} onClick={()=>{if(confirm('Disconnect this profile? GitHub cached events will be cleared.'))run(async()=>{await request('/accounts/'+encodeURIComponent(a.platform),'DELETE')})}}>Disconnect {a.platform}</button>}</div>})}{personal&&<form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);run(async()=>{await request('/accounts','POST',{platform:String(f.get('platform')),username:String(f.get('username'))});form.reset()})}}><div className="filters"><label>Profile platform<select name="platform">{platforms.map(p=><option key={p}>{p}</option>)}</select></label><label>Platform username<input name="username" required maxLength={50} pattern="[A-Za-z0-9_.\-]+"/></label></div><button disabled={busy}>Save platform profile</button></form>}</section>
 <section className="card"><h2>Coding platform statistics</h2><p>Public profile snapshots from connected coding platforms. Lifetime totals are displayed separately from monthly scoring.</p>{data.accounts.filter(a=>['LeetCode','HackerRank','CodeChef','Other'].includes(a.platform)).map(a=>{const snapshot=data.platform_snapshots?.find(s=>s.platform===a.platform&&s.username===a.username);const lc=a.platform==='LeetCode'&&data.leetcode?.username===a.username?data.leetcode:null;return <article className="card mt-3" key={a.platform}><div className="toolbar"><h3>{a.platform} · {a.username}</h3>{personal&&a.platform!=='Other'&&<button disabled={busy} onClick={()=>refreshPlatform(a.platform)}>Sync {a.platform}</button>}</div>{a.platform==='Other'?<p>Use practice logs for platforms without a configured provider.</p>:<>{lc?<p>Lifetime solved: {lc.lifetime_easy+lc.lifetime_medium+lc.lifetime_hard} · Easy {lc.lifetime_easy} · Medium {lc.lifetime_medium} · Hard {lc.lifetime_hard} · Updated {new Date(lc.synced_at).toLocaleString()}</p>:snapshot?.metrics?<><p>Lifetime solved: {snapshot.metrics.total_solved??'Unavailable'} · Contests: {snapshot.metrics.contests??'Unavailable'} · Rating: {snapshot.metrics.rating??'Unavailable'} · Global rank: {snapshot.metrics.global_rank??'Unavailable'}</p><p>Last successful sync: {snapshot.last_synced_at?new Date(snapshot.last_synced_at).toLocaleString():'Never'}</p></>:<p>{snapshot?.status==='failed'?'Provider unavailable. Try again after the cooldown.':'No synced statistics yet.'}</p>}<p role="status">{platformStatus[a.platform]}</p></>}</article>})}<small>HackerRank and CodeChef use independently operated community statistics services.</small></section>
 <section className="card"><div className="toolbar"><h2>GitHub public activity</h2>{personal&&<button disabled={busy||!data.accounts.some(a=>a.platform==='GitHub')} onClick={()=>run(async()=>{await request('/github-sync','POST')})}>Sync GitHub</button>}</div><p>Public event snapshots refresh automatically every six hours while this page is open. Up to 300 recent events from GitHub. One attempt per 15 minutes; failed attempts also consume the cooldown. Cached events older than 90 days are removed on the next successful sync.</p><p role="status">{syncStatus}</p><p>Last successful sync: {data.github?.last_synced_at?new Date(data.github.last_synced_at).toLocaleString():'Not synced'}</p>{data.github?.last_synced_at&&<p>Public repositories: {data.github.public_repos} | Followers: {data.github.followers}</p>}<div className="tablewrap"><table><thead><tr><th>Recent public event</th><th>Repository</th><th>Time</th></tr></thead><tbody>{data.events.slice(0,20).map(e=><tr key={e.event_id}><td>{e.event_type}</td><td>{e.repo}</td><td>{new Date(e.occurred_at).toLocaleString()}</td></tr>)}</tbody></table>{!data.events.length&&<p>No cached public events. This does not prove there was no GitHub activity.</p>}</div></section>
 <section className="card"><div className="toolbar"><h2>Practice history</h2><button disabled={busy} onClick={()=>run(async()=>setHistory(await request('/history?student_id='+sid)))}>View change history</button></div><label>Filter practice platform<select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">All platforms</option>{platforms.map(p=><option key={p}>{p}</option>)}</select></label><div className="tablewrap"><table><thead><tr><th>Date / platform</th><th>Topic</th><th>Minutes</th><th>Problems</th><th>Actions</th></tr></thead><tbody>{activities.map(a=><tr key={a.id}><td>{a.activity_date}<p>{a.platform}</p></td><td>{a.topic}<p>{a.note}</p></td><td>{a.minutes}</td><td>{a.problems}</td><td>{personal&&<><button disabled={busy} onClick={()=>setEditing(a)}>Edit log</button><button disabled={busy} onClick={()=>{if(confirm('Delete this practice log?'))run(async()=>{await request(`/activities/${a.id}?version=${a.version}`,'DELETE')})}}>Delete log</button></>}</td></tr>)}</tbody></table>{!activities.length&&<p>No practice logs in the selected period.</p>}</div></section>
 {personal&&editing!==undefined&&<section className="card"><div className="toolbar"><h2>{editing?'Edit practice log':'New practice log'}</h2><button onClick={()=>setEditing(undefined)}>Cancel</button></div><form key={editing?.id||'new'} onSubmit={save}><div className="filters"><label>Practice platform<select name="platform" defaultValue={editing?.platform||'LeetCode'} onChange={e=>{if(editing)e.target.value=editing.platform}}>{platforms.map(p=><option key={p}>{p}</option>)}</select></label><label>Practice date<input type="date" name="activity_date" defaultValue={editing?.activity_date||indiaDate()} readOnly={!!editing} max={indiaDate()} required/></label><label>Minutes spent<input name="minutes" type="number" min={0} max={1440} defaultValue={editing?.minutes??0} required/></label><label>Problems completed<input name="problems" type="number" min={0} max={1000} defaultValue={editing?.problems??0} required/></label></div><label>Practice topic<input name="topic" minLength={2} maxLength={150} defaultValue={editing?.topic} required/></label><label>Practice notes<textarea name="note" maxLength={1000} defaultValue={editing?.note}/></label><p>One daily total per platform. Add to the existing log if you practice again that day.</p><button className="primary" disabled={busy}>Save practice</button></form></section>}
 {history&&<section className="card"><div className="toolbar"><h2>Recent self-study changes</h2><button onClick={()=>setHistory(null)}>Close history</button></div><p>Latest 100 changes.</p>{history.map(h=><article className="history" key={h.id}><strong>{h.action} - {h.kind}</strong><p>{h.actor_name} | {new Date(h.created_at).toLocaleString()}</p></article>)}</section>}
 </div>;
}

