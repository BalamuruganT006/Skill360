import {useEffect,useState} from 'react';
import {practiceGroups,type Learner,type PracticeRow} from '@/lib/practice';

type Group=ReturnType<typeof practiceGroups>;
function Comparison({rows,by}:{rows:Group;by:'year'|'section'}){
 const groups=new Map<string,{count:number;minutes:number}>();
 for(const row of rows){
  const key=by==='year'?row.year:row.year+' · '+row.section;
  const group=groups.get(key)??{count:0,minutes:0};
  group.count++;
  group.minutes+=row.minutes;
  groups.set(key,group);
 }
 const bars=[...groups].sort(([a],[b])=>a.localeCompare(b));
 const max=Math.max(1,...bars.map(([,v])=>v.minutes/v.count));
 return <article className="card"><h3>{by==='year'?'By year':'By section'}</h3>
 {bars.map(([key,g])=><div key={key} className="score-line">
  <span>{key} ({g.count})</span><strong>{(g.minutes/g.count).toFixed(1)} min</strong>
  <progress aria-label={key+' average minutes'} value={g.minutes/g.count} max={max}/>
 </div>)}</article>;
}

export default function PracticeComparison({students,choose}:{students:Learner[];choose:(id:number)=>void}){
 const [data,setData]=useState<PracticeRow[]|null>(null);
 const [error,setError]=useState(false);
 const [retry,setRetry]=useState(0);
 const [year,setYear]=useState('');
 const [section,setSection]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/self-study/comparison',{signal:controller.signal,cache:'no-store'}).then(async r=>{
   if(!r.ok)throw Error();
   const result=await r.json();
   if(!Array.isArray(result))throw Error();
   if(!controller.signal.aborted)setData(result);
  }).catch(()=>{if(!controller.signal.aborted)setError(true)});
  return ()=>controller.abort();
 },[retry]);
 if(error)return <section className="card" role="alert">Could not load group comparisons. <button onClick={()=>{setError(false);setRetry(n=>n+1)}}>Retry</button></section>;
 if(!data)return <p role="status">Loading practice comparisons…</p>;
 const all=practiceGroups(students,data);
 const group=all.filter(r=>!year||year===r.year);
 const rows=group.filter(r=>!section||section===r.section);
 const active=rows.filter(r=>r.minutes||r.problems);
 const missing=rows.filter(r=>!r.minutes&&!r.problems);
 return <section className="card practice-panel">
  <div className="toolbar"><h2>Student practice overview</h2><span className="badge">Last 30 days · through today</span></div>
  <div className="filters">
   <label>Year<select value={year} onChange={e=>{setYear(e.target.value);setSection('')}}><option value="">All years</option>
    {[...new Set(all.map(r=>r.year))].sort().map(y=><option key={y}>{y}</option>)}</select></label>
   <label>Section<select value={section} onChange={e=>setSection(e.target.value)}><option value="">All sections</option>
    {[...new Set(group.map(r=>r.section))].sort().map(s=><option key={s}>{s}</option>)}</select></label>
  </div>
  {!rows.length?<p>No practice summaries available.</p>:<>
   <div className="score-line"><span>Students with practice logs</span><strong>{active.length} / {rows.length}</strong>
    <progress aria-label="Students with practice logs" max={rows.length} value={active.length}/></div>
   <p>Average minutes per student, including zero logs. Group size appears in brackets.</p>
   <div className="visual-grid"><Comparison rows={rows} by="year"/><Comparison rows={rows} by="section"/></div>
   <div className="visual-grid">
    <article><h3>Top 5 by logged minutes</h3><p>Problems solved break ties.</p>
     {!active.length&&<p>No practice logged.</p>}
     {active.slice(0,5).map((s,i)=><button className="activity" key={s.student_id} onClick={()=>choose(s.student_id)}>
      <span>{i+1}. {s.name}<small>{s.roll} · {s.problems} problems</small></span><strong>{s.minutes} min</strong></button>)}
    </article>
    <article><h3>No practice logged · {missing.length}</h3><p>Check with these students before assuming inactivity.</p>
     <div className="practice-follow">{missing.map(s=><button className="activity" key={s.student_id} onClick={()=>choose(s.student_id)}>
      <span>{s.name}<small>{s.roll} · {s.year} · {s.section}</small></span><span>View →</span></button>)}</div>
    </article>
   </div>
  </>}
 </section>;
}
