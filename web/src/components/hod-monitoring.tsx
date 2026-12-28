'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {bands,evidenceGroups,type MonitoringData,type Band} from '@/lib/hod-monitoring';

type Props={name:string;navigate:(tab:string,status?:string)=>void};
const levels=['L4 - Advanced','L3 - Intermediate','L2 - Developing','L1 - Beginner'];
const n=(value:number)=>value.toLocaleString('en-IN');

export default function HodMonitoring({name,navigate}:Props){
 const [data,setData]=useState<MonitoringData|null>(null);
 const [error,setError]=useState('');
 const [loading,setLoading]=useState(true);
 const [refresh,setRefresh]=useState(0);
 const [year,setYear]=useState(0);
 const [band,setBand]=useState<Band|'all'>('all');
 const details=useRef<HTMLDetailsElement>(null);
 const [page,setPage]=useState(1);
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/hod-monitoring',{cache:'no-store',signal:controller.signal}).then(async r=>{
   const value=await r.json();
   if(!r.ok||!Array.isArray(value.rows))throw new Error(value.detail||'Monitoring data unavailable');
   return value as MonitoringData;
  }).then(value=>{if(!controller.signal.aborted){setData(value);setError('')}})
  .catch(e=>{if(!controller.signal.aborted)setError(e.message)})
  .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return ()=>controller.abort();
 },[refresh]);
 const rows=useMemo(()=>data?.rows.filter(r=>!year||r.year===year)??[],[data,year]);
 const total=rows.length;
 const count=(filter:(row:MonitoringData['rows'][number])=>boolean)=>rows.filter(filter).length;
 const sum=(get:(row:MonitoringData['rows'][number])=>number)=>rows.reduce((s,row)=>s+get(row),0);
 const pending=sum(r=>r.pending);
 const priority=count(r=>r.band==='D');
 const unassessed=count(r=>r.band==='U');
 const withoutMentor=count(r=>!r.mentor);
 const academic=rows.filter(r=>r.academicScore!==null);
 const avg=academic.length?sum(r=>r.academicScore??0)/academic.length:null;
 const coding=rows.filter(r=>r.codingScore!==null);
 const filtered=rows.filter(r=>band==='all'||r.band===band).sort((a,b)=>{
  const order={D:0,U:1,C:2,B:3,A:4};return order[a.band]-order[b.band]||a.name.localeCompare(b.name);
 });
 const pages=Math.max(1,Math.ceil(filtered.length/10));
 const changeYear=(value:number)=>{setYear(value);setPage(1)};
 const changeBand=(value:Band|'all')=>{setBand(value);setPage(1)};
 const reload=()=>{setLoading(true);setError('');setRefresh(v=>v+1)};

 const approved=sum(r=>r.approved);
 const returned=sum(r=>r.rejected);
 const submissions=approved+pending+returned;
 const segments=bands.map(b=>({...b,value:count(r=>r.band===b.key)}));
 function inspect(key:Band){
  changeBand(key);
  if(details.current){
   details.current.open=true;
   details.current.querySelector('summary')?.focus();
   details.current.scrollIntoView({block:'start'});
  }
 }
 return <div className="hod-monitoring executive">
  <section className="hod-heading">
   <div><span className="eyebrow">CSE / Executive overview</span>
   <h2>Department performance</h2><p>Welcome, {name}</p></div>
   <button onClick={()=>navigate('Analytics & reports')}>Open full reports ↗</button>
  </section>
  <section className="card hod-controls" aria-label="Dashboard filters">
   <div role="group" aria-label="Academic year" className="hod-year-filter">
    {[0,1,2,3,4].map(y=><button key={y} aria-pressed={year===y} className={year===y?'primary':''} onClick={()=>changeYear(y)}>{y?'Year '+y:'All years'}</button>)}
   </div>
   <div className="hod-refresh"><small>{data?'Updated '+new Date(data.generatedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):''}</small><button onClick={reload} disabled={loading}>{loading?'Loading...':'Refresh'}</button></div>
  </section>
  {error&&<section className="card error" role="alert">{error} <button onClick={reload}>Retry</button></section>}
  {loading&&!data&&<p role="status" className="card">Loading department monitoring...</p>}
  {data&&<>

   {!total?<p className="card" role="status">No students enrolled in this selection. <button onClick={()=>navigate('Students')}>Manage students</button></p>:<>
   <section className="hod-kpis" aria-label="Department summary">
    {[
     {title:'Students',value:n(total),note:year?'Year '+year:data.facultyCount===undefined?'All years':n(data.facultyCount)+' faculty',ratio:total/data.rows.length},
     {title:'Academic average',value:avg===null?'—':avg.toFixed(1)+'%',note:n(academic.length)+' assessed',ratio:(avg??0)/100},
     {title:'Verified achievements',value:n(approved),note:n(pending)+' pending review',ratio:approved/(submissions||1)},
     {title:'At risk',value:n(priority),note:n(unassessed)+' unassessed',ratio:priority/total}
    ].map(k=><article className="card hod-kpi" key={k.title}>
      <p>{k.title}</p><strong>{k.value}</strong><small>{k.note}</small>
      <progress aria-hidden="true" value={k.ratio} max={1}/>
    </article>)}
   </section>
   <div className="hod-chart-grid">
    <section className="card">
     <h2>Academic classification</h2>
     <small>Select a category to see students</small>
     <div className="exec-split">
      <div className="exec-ring" aria-hidden="true">
       <svg viewBox="0 0 120 120">
        {segments.map((b,i)=><circle key={b.key} cx="60" cy="60" r="50" fill="none" stroke={'var(--band-'+b.key+')'} strokeWidth="14" pathLength="100"
         strokeDasharray={100*b.value/total+' 100'} strokeDashoffset={-100*segments.slice(0,i).reduce((a,v)=>a+v.value,0)/total}/>)}
       </svg>
       <div><strong>{Math.round(academic.length*100/total)}%</strong><small>Assessed</small></div>
      </div>
      <div>{segments.map(b=><button className="exec-key" key={b.key} onClick={()=>inspect(b.key)} aria-pressed={band===b.key}>
       <i style={{background:'var(--band-'+b.key+')'}}/>{b.key==='U'?'':b.key+' · '}{b.name}<b>{n(b.value)}</b><small>{Math.round(100*b.value/total)}%</small>
      </button>)}</div>
     </div>
     {!data.policyConfigured&&<p className="hod-note">No scoring policy. <button onClick={()=>navigate('Assessments')}>Configure in Assessments</button></p>}
    </section>
    <section className="card">
     <div className="hod-card-heading"><h2>Achievement reviews</h2><span className="badge">{n(submissions)} total</span></div>
     {submissions?<><div className="exec-stack" aria-hidden="true"><i style={{flex:approved}}/><i style={{flex:pending}}/><i style={{flex:returned}}/></div>
     {(['Verified','Pending review','Returned for revision'] as const).map((label,i)=>{
      const value=[approved,pending,returned][i];
      return <div className="exec-key" key={label}><i style={{background:['var(--band-A)','var(--band-C)','var(--band-D)'][i]}}/>{label}<b>{n(value)}</b><small>{Math.round(value*100/submissions)}%</small></div>
     })}</>:<p className="hod-note">No achievements submitted yet.</p>}
     <button className="text-link" onClick={()=>navigate('Achievements',pending?'pending':'')}>{pending?'Review pending submissions':'View achievements'} →</button>
    </section>
   </div>
   <div className="hod-chart-grid">
    <section className="card">
     <div className="hod-card-heading"><h2>Monthly coding performance</h2><span className="badge">{new Date(data.month+'T00:00:00').toLocaleDateString('en-IN',{month:'short',year:'numeric'})}</span></div>
     <p>Existing coding scores and reported contest activity.</p>
     <div className="hod-mini-kpis"><div><strong>{n(sum(r=>r.codingProblems))}</strong><small>Problems solved</small></div><div><strong>{n(sum(r=>r.contests))}</strong><small>Contest entries</small></div></div>
     {[...levels,'No positive score'].map(level=>{
      const value=count(r=>level==='No positive score'?r.codingScore===null:r.codingLevel===level);
      return <div className="hod-chart-row" key={level}><span>{level}</span><progress aria-label={level} value={value} max={total||1}/><strong>{n(value)}</strong></div>
     })}
     <p className="hod-note">{n(coding.length)} of {n(total)} students recorded a positive coding score this month.</p>
     <button className="text-link" onClick={()=>navigate('Coding contests')}>View coding contests</button>
    </section>
    <section className="card"><h2>Mentoring and activity</h2>
     <div className="hod-chart-row"><span>Mentor assigned</span><progress aria-label="Mentor assigned" value={total-withoutMentor} max={total||1}/><strong>{n(total-withoutMentor)}</strong></div>
     <div className="hod-chart-row"><span>Without mentor</span><progress aria-label="Without mentor" value={withoutMentor} max={total||1}/><strong>{n(withoutMentor)}</strong></div>
     <div className="hod-chart-row"><span>GitHub activity (30d)</span><progress aria-label="Students with observed GitHub activity" value={count(r=>r.githubEvents>0)} max={total||1}/><strong>{n(count(r=>r.githubEvents>0))}</strong></div>
     <div className="hod-chart-row"><span>Practice reported (30d)</span><progress aria-label="Students with reported practice" value={count(r=>r.practiceMinutes>0||r.practiceProblems>0)} max={total||1}/><strong>{n(count(r=>r.practiceMinutes>0||r.practiceProblems>0))}</strong></div>
     <div className="hod-note">{n(pending)} pending achievements; {n(sum(r=>r.rejected))} returned for revision.</div>
     <button className="text-link" onClick={()=>navigate('Students')}>Manage mentor assignments</button>
    </section>
   </div>
   <section className="card">
    <div className="hod-card-heading"><h2>Skills and evidence coverage</h2><button className="text-link" onClick={()=>navigate('Achievements')}>Review achievements</button></div>
    <p>Students with at least one approved item or an item awaiting review in each area. An absent record does not establish a lack of skill.</p>
    <div className="hod-evidence-grid">{evidenceGroups.map(group=>{
     const verified=count(r=>r.evidence[group.key]==='verified');
     const waiting=count(r=>r.evidence[group.key]==='pending');
     const none=total-verified-waiting;
     return <article className="hod-evidence" key={group.key}><h3>{group.label}</h3><strong>{n(verified)} <small>/ {n(total)} verified</small></strong><div className="exec-stack" aria-hidden="true"><i style={{flex:verified}}/><i style={{flex:waiting}}/><i style={{flex:none,background:'var(--line)'}}/></div><div><span>{n(waiting)} pending</span><span>{n(none)} no record</span></div></article>;
    })}</div>
   </section>

   <details className="card" ref={details}>
    <summary>Student follow-up list · {n(filtered.length)}</summary>
    <div className="hod-card-heading"><button className="text-link" onClick={()=>navigate('Students')}>Open directory</button></div>
    <label className="hod-select">Academic category<select value={band} onChange={e=>changeBand(e.target.value as Band|'all')}><option value="all">All categories</option>{bands.map(b=><option value={b.key} key={b.key}>{b.name}</option>)}</select></label>
    <div className="tablewrap"><table><thead><tr><th>Student</th><th>Year</th><th>Academic</th><th>Coding score</th><th>Mentor</th><th>Pending</th></tr></thead><tbody>
     {filtered.slice((page-1)*10,page*10).map(r=><tr key={r.id}><td><strong>{r.name}</strong><p>{r.roll}</p></td><td>{r.year}</td><td><span className={'hod-band-badge '+bands.find(b=>b.key===r.band)?.tone}>{bands.find(b=>b.key===r.band)?.name}</span><p>{r.academicScore===null?'Unassessed':r.academicScore.toFixed(1)+'%'}</p></td><td>{r.codingScore===null?'No score':r.codingScore.toFixed(1)}</td><td>{r.mentor||'Unassigned'}</td><td>{r.pending}</td></tr>)}
    </tbody></table></div>
    {!filtered.length&&<p className="blank">No students in this selection.</p>}
    <div className="toolbar"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>{n(filtered.length)} students · Page {page} of {pages}</span><button disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Next</button></div>
   </details>
   <details className="card"><summary>Monitoring checklist</summary>
    <section><p>Suggested review cadence and sources.</p>
     {[
      ['Academic marks','After each assessment','Faculty / HOD'],
      ['Coding and GitHub','Monthly','Student / mentor'],
      ['Projects and certificates','On submission','Faculty'],
      ['Mentor follow-up','Weekly review suggested','Mentor / HOD'],
      ['Attendance & placement readiness','Not tracked','Assessment required'],
      ['Communication competency & project completion','Evidence only','Assessment required']
     ].map(([label,frequency,owner])=><div className="hod-check" key={label}><strong>{label}</strong><small>{frequency} · {owner}</small></div>)}
    </section>
   </details>
   </>}
  </>}
 </div>;
}
