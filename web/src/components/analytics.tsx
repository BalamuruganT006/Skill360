'use client';
import VisualSummary from './visual-summary';
import {reviewTotals,groupTotals} from '@/lib/distribution';
import {useEffect,useState,type FormEvent} from 'react';
import {reportKinds} from '@/lib/reports';
type Row={student_id:number;name:string;roll:string;year:number;semester:number;mentor:string|null;approved:number;pending:number;practice_minutes_30d:number;problems_30d:number;github_events_30d:number;rejected:number;performance:{score:number|null;classification:string}};
type Data={total:number;page:number;pageSize:number;summary:Record<string,number>;years:{year:number;students:number;approved:number}[];mentors:{mentor_id:number|null;mentor:string;students:number;approved:number;pending:number}[];categories:{category:string;approved:number}[];records:Row[];scoringConfigured:boolean;generatedAt:string};
export default function Analytics({faculty,studentId}:{studentId?:number;faculty:{id:number;name:string}[]}){
 const [retry,setRetry]=useState(0);
 const [params,setParams]=useState('page=1'),[data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[downloading,setDownloading]=useState(false),[kind,setKind]=useState<typeof reportKinds[number]>('students');
 useEffect(()=>{let active=true;fetch('/api/analytics?'+params).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.detail||'Analytics failed');return d}).then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[params,retry]);
 function filter(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget),query=new URLSearchParams();for(const [key,value] of f.entries())if(value)query.set(key,String(value));query.set('page','1');if(query.toString()!==params){setLoading(true);setError('');setParams(query.toString())}}
 function page(value:number){const query=new URLSearchParams(params);query.set('page',String(value));if(query.toString()!==params){setLoading(true);setError('');setParams(query.toString())}}
 async function download(){setDownloading(true);setError('');try{const query=new URLSearchParams(params);query.delete('page');query.set('report',kind);const r=await fetch('/api/analytics?'+query);if(!r.ok){const d=await r.json();throw new Error(d.detail||'Export failed')}const url=URL.createObjectURL(await r.blob()),link=document.createElement('a');link.href=url;link.download=`skill360-${kind}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){setError(e instanceof Error?e.message:'Export failed')}finally{setDownloading(false)}}
 if(studentId!==undefined){
  const own=data?.records.find(row=>row.student_id===studentId);
  return <div className="space-y-6">
   <section className="card">
    <h2>My progress report</h2>
    {loading?<p role="status">Loading your report...</p>:own?
     <p>{own.name} / {own.roll} / Year {own.year} / Semester {own.semester}</p>:
     !error&&<p>No report is available for your account yet.</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    {!loading&&!own&&<button onClick={()=>{setLoading(true);setError('');setRetry(n=>n+1)}}>Retry</button>}
   </section>
   {own&&<>
    <section className="stats metrics" aria-label="My results">
     {[
      ['Academic score',own.performance.score===null?'--':own.performance.score.toFixed(2)+'%'],
      ['Verified',own.approved],['Pending review',own.pending],['Needs revision',own.rejected]
     ].map(([title,value])=><article className="card" key={title}><p>{title}</p><strong>{value}</strong></article>)}
    </section>
    <VisualSummary title="My achievement reviews" unit="submissions" palette="review" values={reviewTotals(own.approved,own.pending,own.rejected)}/>
    <div className="overview-grid">
     <section className="card">
      <h2>My activity over the last 30 days</h2>
      <div className="breakdown">Practice time<strong>{own.practice_minutes_30d} min</strong></div>
      <div className="breakdown">Problems solved<strong>{own.problems_30d}</strong></div>
      <div className="breakdown">Public GitHub events<strong>{own.github_events_30d}</strong></div>
      <h3 className="mt-4">Latest assessment</h3><p>{own.performance.classification}</p>
     </section>
     <section className="card">
      <h2>Download my report</h2>
      <label>Report type<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>
       {reportKinds.map(k=><option key={k} value={k}>{({students:'My summary',achievements:'My achievements',assessments:'My assessments','self-study':'My self-study',github:'My GitHub activity'})[k]}</option>)}
      </select></label>
      <button className="primary" disabled={downloading} onClick={download}>{downloading?'Preparing report...':'Download CSV report'}</button>
     </section>
    </div>
   </>}
  </div>
 }
 return <div className="space-y-6"><section className="card"><h2>Analytics and reports</h2><p>Results respect your student/mentor/department scope. Year and semester filters refer to current student enrollment, not the semester of historical submissions.</p><form onSubmit={filter}><div className="filters"><label>Search analytics<input name="search" maxLength={100} placeholder="Student name, roll or email"/></label><label>Academic year<select name="year"><option value="">All years</option>{[1,2,3,4].map(y=><option key={y} value={y}>Year {y}</option>)}</select></label><label>Current semester<select name="semester"><option value="">All semesters</option>{[1,2,3,4,5,6,7,8].map(y=><option key={y}>{y}</option>)}</select></label><label>Faculty mentor<select name="mentor"><option value="">All visible mentors</option>{faculty.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label></div><button className="primary" disabled={loading}>Apply analytics filters</button></form><p role="alert" className="error">{error}</p><p role="status">{loading?'Loading analytics...':data?`Updated ${new Date(data.generatedAt).toLocaleString()}`:''}</p></section>
 {data&&<><section className="stats">{[['Students',data.summary.students],['Verified achievements',data.summary.approved],['Pending review',data.summary.pending],['Unassigned mentors',data.summary.unassigned]].map(([name,value])=><article className="card" key={name}><strong className="text-3xl">{value}</strong><p>{name}</p></article>)}</section><section className="card"><h2>Recent development activity</h2><p>Self-reported practice: {data.summary.practice_minutes_30d} minutes and {data.summary.problems_30d} problems in the current India calendar day and preceding 29 days. Observed public GitHub events over the last 30 days: {data.summary.github_events_30d}. These are different measures and are not combined into a skill score.</p></section>
 <div className="visual-grid">
  <VisualSummary title="Students by year" unit="students" values={data.years.map(y=>['Year '+y.year,y.students] as const)}/>
  <VisualSummary title="Verified achievement categories" unit="achievements" variant="bars" values={groupTotals(data.categories,c=>c.category,c=>c.approved)}/>
 </div>
 <section className="card"><h2>Verified achievements by year</h2>
 {data.years.map(y=><div key={y.year} className="score-line"><span>Year {y.year}</span><strong>{y.approved} verified</strong>
 <progress aria-label={'Year '+y.year+' verified achievements'} value={y.approved} max={Math.max(1,...data.years.map(r=>r.approved))}/></div>)}
 {!data.years.length&&<p>No results for this selection.</p>}</section>
 <section className="card"><h2>Mentor / section pair distribution</h2><p>Top 20 groups by student count, including unassigned students.</p><div className="tablewrap"><table><thead><tr><th>Mentor</th><th>Students</th><th>Verified</th><th>Pending</th></tr></thead><tbody>{data.mentors.map((m,i)=><tr key={`${m.mentor_id??'none'}-${m.mentor}-${i}`}><td>{m.mentor}</td><td>{m.students}</td><td>{m.approved}</td><td>{m.pending}</td></tr>)}</tbody></table></div></section>
 <section className="card"><h2>Student performance</h2><p>Academic classification uses the latest recorded assessment semester and the current HOD policy. Missing assessments and unconfigured/incomplete scores remain explicit.</p><div className="tablewrap"><table><thead><tr><th>Student</th><th>Year / semester</th><th>Mentor</th><th>Achievements</th><th>Academic score</th><th>Practice (30d)</th></tr></thead><tbody>{data.records.map(r=><tr key={r.student_id}><td>{r.name}<p>{r.roll}</p></td><td>{r.year} / {r.semester}</td><td>{r.mentor||'Unassigned'}</td><td>{r.approved} verified<p>{r.pending} pending</p></td><td>{r.performance.score===null?'--':`${r.performance.score.toFixed(2)}%`}<p>{r.performance.classification}</p></td><td>{r.practice_minutes_30d} min</td></tr>)}</tbody></table>{!data.records.length&&<p>No matching students.</p>}</div><div className="toolbar mt-4"><button disabled={loading||data.page<=1} onClick={()=>page(data.page-1)}>Previous analytics page</button><span>{data.total} students | Page {data.page}</span><button disabled={loading||data.page*data.pageSize>=data.total} onClick={()=>page(data.page+1)}>Next analytics page</button></div></section>
 <section className="card"><h2>Download reports</h2><p>CSV exports use the applied filters and your current permissions. Limit: 5,000 rows or 3 MB; narrow filters for larger datasets. Assessment exports include all recorded semesters for matching students. Evidence files and private download URLs are excluded.</p><label>Report type<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{reportKinds.map(k=><option key={k}>{k}</option>)}</select></label><button className="primary" disabled={loading||downloading} onClick={download}>{downloading?'Preparing report...':'Download CSV report'}</button><p>Reports contain personal/academic information. Share only with authorized recipients.</p></section></>}
 </div>;
}
