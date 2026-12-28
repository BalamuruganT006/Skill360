import {useMemo,useState} from 'react';
import {practiceDays,practiceMetrics} from '@/lib/practice';
import type {Activity} from '@/lib/self-study';

function label(day:string){
 return new Date(day+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
}

export default function PracticeInsights({logs,end,streak}:{logs:Activity[];end:string;streak:number}){
 const [goal,setGoal]=useState('30');
 const [selected,setSelected]=useState(83);
 const all=useMemo(()=>practiceDays(logs,end),[logs,end]);
 const days=all.slice(-30);
 const target=Number(goal);
 const valid=Number.isInteger(target)&&target>0&&target<=1440;
 const metrics=practiceMetrics(days,valid?target:30);
 const max=Math.max(1,...days.map(d=>d.minutes),valid?target:0);
 const y=(value:number)=>116-104*value/max;
 const points=days.map((d,i)=>(8+i*14)+','+y(d.minutes)).join(' ');
 const chosen=all[selected];
 return <section className="card practice-panel">
  <div className="toolbar"><h2>Practice consistency</h2><span className="badge">30 days through {label(end)}</span></div>
  <div className="stats">
   {[[metrics.consistency+'%','Consistency'],[metrics.active+' / 30','Days active'],[streak,'Current streak · days'],[metrics.best,'Best streak · last 30 days']].map(([v,k])=>
    <div key={k}><strong className="text-3xl">{v}</strong><p>{k}</p></div>)}
  </div>
  <p className="mt-4">A day counts once when you log minutes or problems. The current streak can end today or yesterday relative to the selected date.</p>
  <div className="visual-grid">
   <article className="card">
    <h3>Daily practice · minutes</h3>
    <svg viewBox="0 0 422 130" role="img" aria-label={'Minutes per day, peak '+Math.max(...days.map(d=>d.minutes))+' minutes. Daily values below.'}>
     {[12,64,116].map(v=><path key={v} d={'M8 '+v+' H414'} stroke="var(--line)"/>)}
     <polygon points={'8,116 '+points+' 414,116'} fill="var(--violet)" opacity=".1"/>
     {valid&&<line x1="8" x2="414" y1={y(target)} y2={y(target)} stroke="#955112" strokeDasharray="6 4"/>}
     <polyline points={points} stroke="var(--violet)" strokeWidth="3" strokeLinejoin="round" fill="none"/>
     {days.map((d,i)=><circle key={d.day} cx={8+i*14} cy={y(d.minutes)} r="3" fill="var(--violet)"><title>{d.day} · {d.minutes} min</title></circle>)}
    </svg>
    <div className="flex justify-between text-sm"><span>{label(days[0].day)}</span><span>{label(end)}</span></div>
    <p className="mt-4">Peak {Math.max(...days.map(d=>d.minutes))} min {valid&&' · Dashed line shows daily target'}</p>
    <details><summary>Daily values</summary>{days.map(d=><div className="breakdown" key={d.day}>{label(d.day)}<b>{d.minutes} min · {d.problems} problems</b></div>)}</details>
   </article>
   <article className="card"><h3>Target vs actual</h3>
    <label>Daily target in minutes<input type="number" min="1" max="1440" value={goal} aria-invalid={!valid} onChange={e=>setGoal(e.target.value)}/></label>
    {valid?<><div className="score-line"><span>Last 30 days</span><strong>{metrics.minutes} / {metrics.goal} min</strong>
     <progress aria-label="Minutes toward target" value={Math.min(metrics.minutes,metrics.goal)} max={metrics.goal}/></div>
     <p>{Math.round(metrics.minutes*100/metrics.goal)}% of target · Daily goal met on {metrics.met} days</p></>:<p role="alert">Enter a whole number from 1 to 1440.</p>}
    <small>Adjust this comparison for the current view. It does not change grades.</small>
   </article>
  </div>
  <h3>Activity heatmap · 12 weeks</h3>
  <p>{label(all[0].day)} – {label(end)} · Read down each column, oldest first.</p>
  <div className="practice-map" role="group" aria-label="Select a day for practice details">
   {all.map((d,i)=>{
    const intensity=!d.active?0:d.minutes<15?1:d.minutes<30?2:d.minutes<60?3:4;
    const info=d.day+' · '+d.minutes+' min · '+d.problems+' problems';
    return <button key={d.day} type="button" title={info} aria-label={info} aria-pressed={selected===i}
      data-intensity={intensity} onClick={()=>setSelected(i)}/>;
   })}
  </div>
  <p role="status" className="mt-4"><strong>{chosen.day}</strong> · {chosen.minutes} min · {chosen.problems} problems</p>
  <small>Grey means no log. Green gets darker at 15, 30 and 60 minutes. Problem-only days count as active.</small>
 </section>;
}
