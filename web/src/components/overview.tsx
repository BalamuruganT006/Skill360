import VisualSummary from './visual-summary';
import {reviewTotals,groupTotals} from '@/lib/distribution';
import HodMonitoring from './hod-monitoring';
import MonthlyLeaders from './monthly-leaders';
import {Summit} from './workspace';

type Entry={id:number;title:string;category:string;status:string;student?:{profile:{name:string}}};
type Props={
 user:{name:string;role:string};
 students:{mentor_id:number|null;academic_year?:number;semester:number|null}[];
 entries:Entry[];
 facultyCount:number;
 submit:()=>void;
 navigate:(tab:string,status?:string)=>void;
 inspect:(id:number)=>void;
};

export default function Overview({user,students,entries,facultyCount,submit,navigate,inspect}:Props){
 if(user.role==='hod')return <HodMonitoring name={user.name} navigate={navigate}/>;
 const student=user.role==='student', faculty=user.role==='faculty';
 const pending=entries.filter(a=>a.status==='pending');
 const verified=entries.filter(a=>a.status==='approved');
 const corrections=entries.filter(a=>a.status==='rejected');
 const assigned=students.filter(s=>s.mentor_id).length;
 const stats=student?
  [['Submitted',entries.length],['Pending review',pending.length],['Verified',verified.length],['Needs revision',corrections.length]]:
  [['Students',students.length],faculty?['Pending review',pending.length]:['Faculty',facultyCount],['Verified',verified.length],faculty?['Needs revision',corrections.length]:['Without mentor',students.length-assigned]];
 const recent=faculty?pending:entries;
 const title=student?'Your skill portfolio':faculty?'Mentor workspace':'Department overview';
 const caption=student?(corrections.length?'Check your feedback and resubmit revised work.':'Add an achievement with evidence for your mentor to review.'):
  faculty?(pending.length?'Check student evidence and share your feedback.':'You have reviewed all submitted work.'):'Manage enrollment and mentor assignments across all four years.';
 return <>
  <section className="welcome">
   <div><span>{title}</span><h2>Welcome, {user.name.split(' ')[0]}</h2><p>{caption}</p>
   {student?<button onClick={submit}>Submit achievement</button>:
    faculty?<button onClick={()=>navigate('Achievements',pending.length?'pending':'')}>{pending.length?'Review submissions':'View achievements'}</button>:
    <button onClick={()=>navigate('Students')}>Manage students</button>}</div>
   <Summit/>
  </section>
  <section className="stats metrics" aria-label="Summary">{stats.map(([label,count])=>
   <article className="card" key={label}><p>{label}</p><strong>{count}</strong></article>)}</section>
  <div className="visual-grid">
   <VisualSummary title="Achievement reviews" unit="submissions" palette="review" values={reviewTotals(verified.length,pending.length,corrections.length)}/>
   <VisualSummary title={student?'Submitted work by category':'Review queue by category'} unit="submissions" variant="bars" values={groupTotals(recent,a=>a.category)}/>
  </div>
  {student&&<MonthlyLeaders/>}
  <div className="overview-grid">
   <section className="card"><div className="toolbar"><h2>{faculty?'Review queue':'Recent achievements'}</h2>
    <button className="text-link" onClick={()=>navigate('Achievements')}>View all</button></div>
    {recent.slice(0,5).map(entry=><button key={entry.id} className="activity" onClick={()=>inspect(entry.id)}>
     <span><strong>{entry.title}</strong><small>{student?entry.category:entry.student?.profile?.name||entry.category}</small></span>
     <span className={'badge '+entry.status}>{entry.status}</span></button>)}
    {!recent.length&&<p className="blank">{faculty?'No submissions are waiting for review.':student?'Your first submission will appear here.':'No achievements submitted yet.'}</p>}
   </section>
   <section className="card">
    {student?<><h2>Skills verified</h2><p>Categories with approved evidence</p>
     {verified.length===0?<p className="blank">Your mentor&rsquo;s approval adds a skill here.</p>:
      Array.from(new Set(verified.map(a=>a.category))).map(category=>
       <div className="breakdown" key={category}><span>{category}</span><strong>{verified.filter(a=>a.category===category).length}</strong></div>)}
     {corrections.length>0&&<button className="text-link" onClick={()=>navigate('Achievements','rejected')}>See feedback</button>}</>:
     <><h2>Students by year</h2>{[1,2,3,4].map(year=>{
      const count=students.filter(s=>(s.academic_year??Math.ceil((s.semester??0)/2))===year).length;
      return <div className="breakdown" key={year}>Year {year}<progress aria-label={'Year '+year} value={count} max={students.length||1}/><strong>{count}</strong></div>
     })}</>}
   </section>
  </div>
 </>
}
