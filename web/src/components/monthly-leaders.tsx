import {useEffect,useState} from 'react';

type Leader={academic_year:number;student_name:string;year_rank:number;score:number};
const monthFormat=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'Asia/Kolkata'});

export default function MonthlyLeaders(){
 const [rows,setRows]=useState<Leader[]|null>(null);
 const [month,setMonth]=useState('');
 const [failed,setFailed]=useState(false);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  let pending=false;
  async function refresh(){
   if(pending||document.hidden)return;
   pending=true;
   try{
    const response=await fetch('/api/monthly-leaders',{cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(!Array.isArray(data))throw Error();
    setMonth(monthFormat.format(new Date(response.headers.get('date')||Date.now())));
    setRows(data);
    setFailed(false);
   }catch{
    if(!controller.signal.aborted)setFailed(true);
   }finally{pending=false}
  }
  void refresh();
  const timer=setInterval(refresh,60000);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{
   clearInterval(timer);
   controller.abort();
   document.removeEventListener('visibilitychange',refresh);
  };
 },[attempt]);

 return <section className="card leaders" aria-labelledby="leader-title">
  <div className="toolbar">
   <div><h2 id="leader-title">Monthly coding leaders</h2>
    <p>Top 5 in each year by coding score. Only positive scores qualify.</p></div>
   {month&&<strong className="eyebrow">{month}</strong>}
  </div>
  {failed?<div role="alert">Unable to load rankings. <button onClick={()=>{
   setRows(null);setFailed(false);setAttempt(value=>value+1);
  }}>Try again</button></div>:rows===null?<p role="status">Loading rankings...</p>:
  <div className="year-groups">{[1,2,3,4].map(year=>{
   const group=rows.filter(row=>row.academic_year===year).slice(0,5);
   return <section key={year} aria-label={'Year '+year+' leaders'}>
    <h3>Year {year}</h3>
    {group.length?<ol>{group.map((row,index)=>
     <li key={index}><span className="place">#{row.year_rank}</span>
      <span>{row.student_name}</span><strong>{row.score.toFixed(2)}</strong></li>)}</ol>:
     <p>No scores yet</p>}
   </section>
  })}</div>}
 </section>
}
