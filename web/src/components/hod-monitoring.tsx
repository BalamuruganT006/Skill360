'use client';
import {useEffect,useMemo,useState} from 'react';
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
 return <div className="hod-monitoring">
  <section className="card hod-heading">
   <div><span className="eyebrow">CSE Department</span><h2>Department monitoring</h2><p>Welcome, {name.split(' ')[0]}. Track student progress and prioritize support.</p></div>
   <button className="primary" onClick={()=>navigate('Analytics & reports')}>Open full reports</button>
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
   <section className="hod-kpis" aria-label="Department summary">
    {[
     ['Students',n(total),year?'Selected year':data.facultyCount===undefined?'All academic years':n(data.facultyCount)+' faculty in department'],
     ['Academic average',avg===null?'--':avg.toFixed(1)+'%',n(academic.length)+' scored students'],
     ['Verified achievements',n(sum(r=>r.approved)),n(pending)+' awaiting review'],
     ['Priority follow-up',n(priority),n(unassessed)+' unassessed']
    ].map(([label,value,caption])=><article className="card hod-kpi" key={label}><p>{label}</p><strong>{value}</strong><small>{caption}</small></article>)}
   </section>
   <div className="hod-chart-grid">
    <section className="card">
     <div className="hod-card-heading"><h2>Academic classification</h2><span className="badge">{n(total)} students</span></div>
     <p>Based on the configured academic marks and scoring policy. Select a category to view its students.</p>
     {!data.policyConfigured&&<p className="hod-note">Scoring is not configured. <button onClick={()=>navigate('Assessments')}>Configure in Assessments</button></p>}
     <div className="hod-bands">{bands.map(b=>{
      const amount=count(r=>r.band===b.key);
      return <button key={b.key} className={'hod-band '+b.tone} aria-pressed={band===b.key} onClick={()=>changeBand(b.key)}>
       <span className="hod-letter">{b.key==='U'?'?':b.key}</span>
       <span className="hod-band-text"><strong>{b.name}</strong><small>{b.description}</small><progress aria-label={b.name+' student share'} value={amount} max={total||1}/></span>
       <strong>{n(amount)}<small>{total?Math.round(amount/total*100):0}%</small></strong>
      </button>
     })}</div>
     <p className="hod-note">These bands describe academics. Overall industry readiness needs separate skills, attendance and communication assessment.</p>
    </section>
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
   </div>
   <section className="card">
    <div className="hod-card-heading"><h2>Skills and evidence coverage</h2><button className="text-link" onClick={()=>navigate('Achievements')}>Review achievements</button></div>
    <p>Students with at least one approved item or an item awaiting review in each area. An absent record does not establish a lack of skill.</p>
    <div className="hod-evidence-grid">{evidenceGroups.map(group=>{
     const verified=count(r=>r.evidence[group.key]==='verified');
     const waiting=count(r=>r.evidence[group.key]==='pending');
     const none=total-verified-waiting;
     return <article className="hod-evidence" key={group.key}><h3>{group.label}</h3><strong>{n(verified)} <small>/ {n(total)} verified</small></strong><progress aria-label={group.label+' verified'} value={verified} max={total||1}/><div><span>{n(waiting)} pending</span><span>{n(none)} no record</span></div></article>;
    })}</div>
   </section>
   <div className="hod-chart-grid">
    <section className="card"><h2>Mentoring and activity</h2>
     <div className="hod-chart-row"><span>Mentor assigned</span><progress aria-label="Mentor assigned" value={total-withoutMentor} max={total||1}/><strong>{n(total-withoutMentor)}</strong></div>
     <div className="hod-chart-row"><span>Without mentor</span><progress aria-label="Without mentor" value={withoutMentor} max={total||1}/><strong>{n(withoutMentor)}</strong></div>
     <div className="hod-chart-row"><span>GitHub activity (30d)</span><progress aria-label="Students with observed GitHub activity" value={count(r=>r.githubEvents>0)} max={total||1}/><strong>{n(count(r=>r.githubEvents>0))}</strong></div>
     <div className="hod-chart-row"><span>Practice reported (30d)</span><progress aria-label="Students with reported practice" value={count(r=>r.practiceMinutes>0||r.practiceProblems>0)} max={total||1}/><strong>{n(count(r=>r.practiceMinutes>0||r.practiceProblems>0))}</strong></div>
     <div className="hod-note">{n(pending)} pending achievements; {n(sum(r=>r.rejected))} returned for revision.</div>
     <button className="text-link" onClick={()=>navigate('Students')}>Manage mentor assignments</button>
    </section>
    <section className="card"><h2>Monitoring checklist</h2><p>Suggested review cadence and sources.</p>
     {[
      ['Academic marks','After each assessment','Faculty / HOD'],
      ['Coding and GitHub','Monthly','Student / mentor'],
      ['Projects and certificates','On submission','Faculty'],
      ['Mentor follow-up','Weekly review suggested','Mentor / HOD'],
      ['Attendance & placement readiness','Not tracked','Assessment required'],
      ['Communication competency & project completion','Evidence only','Assessment required']
     ].map(([label,frequency,owner])=><div className="hod-check" key={label}><strong>{label}</strong><small>{frequency} · {owner}</small></div>)}
    </section>
   </div>
   <section className="card">
    <div className="hod-card-heading"><h2>Student follow-up list</h2><button className="text-link" onClick={()=>navigate('Students')}>Open directory</button></div>
    <label className="hod-select">Academic category<select value={band} onChange={e=>changeBand(e.target.value as Band|'all')}><option value="all">All categories</option>{bands.map(b=><option value={b.key} key={b.key}>{b.name}</option>)}</select></label>
    <div className="tablewrap"><table><thead><tr><th>Student</th><th>Year</th><th>Academic</th><th>Coding score</th><th>Mentor</th><th>Pending</th></tr></thead><tbody>
     {filtered.slice((page-1)*10,page*10).map(r=><tr key={r.id}><td><strong>{r.name}</strong><p>{r.roll}</p></td><td>{r.year}</td><td><span className={'hod-band-badge '+bands.find(b=>b.key===r.band)?.tone}>{bands.find(b=>b.key===r.band)?.name}</span><p>{r.academicScore===null?'Unassessed':r.academicScore.toFixed(1)+'%'}</p></td><td>{r.codingScore===null?'No score':r.codingScore.toFixed(1)}</td><td>{r.mentor||'Unassigned'}</td><td>{r.pending}</td></tr>)}
    </tbody></table></div>
    {!filtered.length&&<p className="blank">No students in this selection.</p>}
    <div className="toolbar"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>{n(filtered.length)} students · Page {page} of {pages}</span><button disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Next</button></div>
   </section>
  </>}
 </div>;
}
