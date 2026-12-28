'use client';
import {useEffect,useMemo,useState,type FormEvent} from 'react';

type Pair={academic_year:number;section:string;mentor_one_id:number;mentor_two_id:number};
type Student={academic_year?:number;semester:number|null;section:string};
export default function SectionMentors({faculty,students,onSaved}:{faculty:{id:number;name:string}[];students:Student[];onSaved:()=>Promise<void>}){
 const [pairs,setPairs]=useState<Pair[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[retry,setRetry]=useState(0);
 const [year,setYear]=useState(1),[section,setSection]=useState('A'),[one,setOne]=useState(''),[two,setTwo]=useState('');
 const normalize=(value:string)=>value.trim().toUpperCase();
 const sections=useMemo(()=>{
  const map=new Map<string,{year:number;section:string;count:number}>();
  for(const s of students){const year=s.academic_year??Math.ceil((s.semester??0)/2),section=s.section?.trim().toUpperCase();if(!year||!section||section==='UNASSIGNED')continue;const key=year+':'+section;const row=map.get(key);map.set(key,{year,section,count:(row?.count??0)+1})}
  for(const p of pairs){const key=p.academic_year+':'+p.section;if(!map.has(key))map.set(key,{year:p.academic_year,section:p.section,count:0})}
  return [...map.values()].sort((a,b)=>a.year-b.year||a.section.localeCompare(b.section));
 },[students,pairs]);
 useEffect(()=>{const controller=new AbortController();fetch('/api/section-mentors',{signal:controller.signal,cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok||!Array.isArray(d))throw Error(d.detail||'Unable to load section assignments');setPairs(d);setError('')}).catch(e=>{if(!controller.signal.aborted)setError(e.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});return()=>controller.abort()},[retry]);
 function edit(y:number,s:string){setYear(y);setSection(s);const pair=pairs.find(p=>p.academic_year===y&&p.section===normalize(s));setOne(pair?String(pair.mentor_one_id):'');setTwo(pair?String(pair.mentor_two_id):'');setNotice('')}
 async function save(e:FormEvent){e.preventDefault();if(!one||!two||one===two){setError('Choose two different faculty mentors.');return}setBusy(true);setError('');setNotice('');try{
  const r=await fetch('/api/section-mentors',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({academic_year:year,section:normalize(section),mentor_one_id:Number(one),mentor_two_id:Number(two)})});const saved=await r.json();if(!r.ok)throw Error(saved.detail||'Unable to assign mentors');
  setPairs(previous=>[...previous.filter(p=>p.academic_year!==saved.academic_year||p.section!==saved.section),saved]);setNotice(`Year ${saved.academic_year}, section ${saved.section}: both mentors assigned.`);await onSaved();
 }catch(e){setError(e instanceof Error?e.message:'Unable to save mentors')}finally{setBusy(false)}}
 const name=(id:number)=>faculty.find(f=>f.id===id)?.name??'Faculty #'+id;
 return <section className="card mt-6" aria-label="Section mentors"><h2>Section mentor assignments</h2><p>Assign two different faculty members to each year and section. Both can review the students in that section, including students added later.</p>
 {loading?<p role="status">Loading section assignments...</p>:<>
 <form onSubmit={save}><div className="filters"><label>Academic year<select value={year} onChange={e=>edit(Number(e.target.value),section)}>{[1,2,3,4].map(y=><option key={y} value={y}>Year {y}</option>)}</select></label><label>Section<input value={section} maxLength={10} required onChange={e=>edit(year,e.target.value)} list="known-sections"/><datalist id="known-sections">{sections.filter(s=>s.year===year).map(s=><option key={s.section} value={s.section}/>)}</datalist></label><label>First mentor<select aria-label="First mentor" required value={one} onChange={e=>setOne(e.target.value)}><option value="">Select faculty</option>{faculty.map(f=><option key={f.id} value={f.id} disabled={String(f.id)===two}>{f.name}</option>)}</select></label><label>Second mentor<select aria-label="Second mentor" required value={two} onChange={e=>setTwo(e.target.value)}><option value="">Select faculty</option>{faculty.map(f=><option key={f.id} value={f.id} disabled={String(f.id)===one}>{f.name}</option>)}</select></label></div><button className="primary" disabled={busy||faculty.length<2||!section.trim()||!one||!two||one===two}>{busy?'Assigning...':'Assign both mentors'}</button></form>
 {faculty.length<2&&<p>Add at least two faculty members before assigning a section.</p>}
 <div className="tablewrap mt-4"><table><thead><tr><th>Year / section</th><th>Students</th><th>First mentor</th><th>Second mentor</th><th>Status</th><th>Action</th></tr></thead><tbody>{sections.map(s=>{const p=pairs.find(p=>p.academic_year===s.year&&p.section===s.section);return <tr key={`${s.year}-${s.section}`}><td>Year {s.year} / {s.section}</td><td>{s.count}</td><td>{p?name(p.mentor_one_id):'—'}</td><td>{p?name(p.mentor_two_id):'—'}</td><td><span className={'badge '+(p?'approved':'pending')}>{p?'Assigned':'Needs assignment'}</span></td><td><button onClick={()=>edit(s.year,s.section)} disabled={busy}> {p?'Edit pair':'Assign pair'}</button></td></tr>})}</tbody></table>{!sections.length&&<p>No sections found yet. You can create a pair in advance using the form above.</p>}</div></>}
 <p role="status">{notice}</p>{error&&<p role="alert" className="error">{error} <button onClick={()=>{setLoading(true);setRetry(v=>v+1)}}>Retry</button></p>}</section>
}
