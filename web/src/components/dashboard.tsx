'use client';
import VisualSummary from './visual-summary';
import {groupTotals,reviewTotals} from '@/lib/distribution';
import {useCallback,useEffect,useRef,useState,FormEvent} from 'react';
import {Brand,Icon,Summit} from './workspace';
import StudyBoundary from './study-boundary';
import IdleGuard from './idle-guard';
import Overview from './overview';
import FacultyCredentials,{type FacultyCredential} from './faculty-credentials';
import SectionMentors from './section-mentors';
import taxonomy from '@/lib/taxonomy.json';
import {levels,isDriveCertificate,driveLinkError} from '@/lib/validation';
import dynamic from 'next/dynamic';
const Assessments=dynamic(()=>import('./assessments'));
const StudentImport=dynamic(()=>import('./student-import'));
const SelfStudy=dynamic(()=>import('./self-study'));
const CodingContests=dynamic(()=>import('./coding-contests'));
const Analytics=dynamic(()=>import('./analytics'));
type Person={id:number;name:string;email:string;role:string;requires_password_change?:boolean;can_change_password?:boolean;requires_semester?:boolean;academic_year?:number};
type Student={user_id:number;roll:string;semester:number|null;academic_year?:number;section:string;mentor_id:number|null;profile:Person;mentor:{name:string}|null;secondary_mentor_id?:number|null;secondary_mentor?:{name:string}|null};
type Achievement={id:number;student_id:number;category:string;subcategory:string;event_level:string;title:string;organization:string;activity_date:string;semester:number;description:string;evidence_url:string;evidence_path:string|null;evidence_name:string|null;evidence_type:string|null;status:string;review_note:string;student?:{roll:string;profile:{name:string}};history?:{id:number;actor_name:string;action:string;note:string;created_at:string}[]};
async function api(path:string,method='GET',body?:unknown){const r=await fetch('/api/'+path,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error(data.detail||'Request failed');return data}
const field=(f:FormData,k:string)=>String(f.get(k)||'');
export default function Dashboard(){
 const [me,setMe]=useState<Person|null>(null),[students,setStudents]=useState<Student[]>([]),[faculty,setFaculty]=useState<Person[]>([]),[items,setItems]=useState<Achievement[]>([]),[tab,setTab]=useState('Overview'),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[dialog,setDialog]=useState<'achievement'|'student'|'faculty'|null>(null),[edit,setEdit]=useState<Achievement|null>(null),[person,setPerson]=useState<Student|Person|null>(null),[detail,setDetail]=useState<Achievement|null>(null),[category,setCategory]=useState(''),[filterCategory,setFilterCategory]=useState(''),[sub,setSub]=useState(''),[level,setLevel]=useState(''),[status,setStatus]=useState(''),[semester,setSemester]=useState(''),[search,setSearch]=useState(''),[profile,setProfile]=useState<number|null>(null),[passwordNotice,setPasswordNotice]=useState('');
 useEffect(()=>{if(!dialog&&!detail)return;const previous=document.activeElement as HTMLElement|null,modal=document.querySelector<HTMLElement>('[role="dialog"]');if(!modal)return;const focusable=()=>Array.from(modal.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]'));focusable()[0]?.focus();const trap=(e:KeyboardEvent)=>{if(e.key!=='Tab')return;const all=focusable(),first=all[0],last=all[all.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}};modal.addEventListener('keydown',trap);return()=>{modal.removeEventListener('keydown',trap);previous?.focus()}},[dialog,detail]);
 const [directoryState,setDirectoryState]=useState<'idle'|'loading'|'ready'|'error'>('idle');
 const [facultyCredentials,setFacultyCredentials]=useState<FacultyCredential[]>([]);
 const directoryLoaded=useRef(false);
 const load=useCallback(async(full=false)=>{
  const expanded=full||directoryLoaded.current;
  const u:Person&{workspace?:{students:Student[];items:Achievement[];faculty:Person[]}}=await api('me?workspace='+(expanded?'full':'1'));
  if(u.requires_password_change||u.requires_semester){directoryLoaded.current=false;setDirectoryState('idle');setStudents([]);setItems([]);setFaculty([]);setMe(u);return;}
  // HOD monitoring has its own endpoint and does not need the bulk lists.
  if(u.role==='hod'&&!expanded){setMe(u);return;}
  // Keep compatibility with an older API during a rolling deployment.
  const [s,a,f]=u.workspace?[u.workspace.students,u.workspace.items,u.workspace.faculty]:await Promise.all([api('students'),api('achievements'),u.role==='student'?Promise.resolve([]):api('faculty')]);
  setStudents(u.role==='student'?s.filter((row:Student)=>row.user_id===u.id):s);
  setItems(u.role==='student'?a.filter((row:Achievement)=>row.student_id===u.id):a);
  setFaculty(u.role==='student'?[]:f);setMe(u);
  if(u.role==='hod'){directoryLoaded.current=true;setDirectoryState('ready');}
 },[]);
 const needsDirectory=me?.role==='hod'&&!['Overview','Coding contests','Change password'].includes(tab);
 useEffect(()=>{
  if(!needsDirectory||directoryState!=='idle')return;
  setDirectoryState('loading');
  load(true).catch(()=>setDirectoryState('error'));
 },[needsDirectory,directoryState,load]);
 const waitingForDirectory=needsDirectory&&directoryState!=='ready';
 useEffect(()=>{const query=new URLSearchParams(location.search);if(query.has('expired'))setError('Your session expired after inactivity. Please sign in again.');if(query.has('auth_error'))setError(query.get('auth_error')==='email_not_allowed'?'Use an approved @ksrce.ac.in Google account.':query.get('auth_error')==='google_required'?'Use Google sign-in or your HOD-provided email credentials.':query.get('auth_error')==='not_provisioned'?'Your Google account is not provisioned for Skill360. Contact the HOD.':'Sign-in could not be completed. Please try again.');load().catch(e=>{if(e.message!=='Please sign in')setError(e.message)}).finally(()=>setLoading(false))},[]);
 async function googleLogin(){await run(async()=>{const response=await fetch('/auth/google',{method:'POST'});const body=await response.json();if(!response.ok)throw new Error(body.detail||'Google sign-in is unavailable');window.location.assign(body.url)})}
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(e){setError(e instanceof Error?e.message:'Request failed')}finally{setBusy(false)}}
 function close(){setDialog(null);setDetail(null);setEdit(null);setPerson(null);setError('')}
 function openAchievement(a:Achievement|null=null){setEdit(a);setCategory(a?.category||'');setDialog('achievement')}
 async function saveAchievement(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,f=new FormData(form);await run(async()=>{
  if(!isDriveCertificate(field(f,'evidence_url').trim()))throw new Error(driveLinkError);
  const b={...Object.fromEntries(['category','subcategory','event_level','title','organization','activity_date','description','evidence_url'].map(k=>[k,field(f,k)])),semester:Number(f.get('semester'))};
  await api('achievements'+(edit?'/'+edit.id:''),edit?'PUT':'POST',b);close();navigate('Achievements');await load();
 })}
 async function savePerson(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);await run(async()=>{
  const id=person?('user_id'in person?person.user_id:person.id):null;
  const saved=await api((dialog==='student'?'students':'faculty')+(id?'/'+id:''),id?'PUT':'POST',{name:field(f,'name'),email:field(f,'email'),...(dialog==='student'?{roll:field(f,'roll'),semester:field(f,'semester')?Number(f.get('semester')):null,...(field(f,'academic_year')?{academic_year:Number(f.get('academic_year'))}:{}),section:field(f,'section'),mentor_id:Number(f.get('mentor_id'))||null}:{})});
  let credential=saved;
  if(dialog==='student'&&field(f,'dob')||dialog==='faculty'&&id&&f.has('reset_password')){
   try{credential=await api(`accounts/${id||saved.id}/credentials`,'POST',dialog==='faculty'?{mode:'random'}:{dob:field(f,'dob')})}
   catch(e){await load();throw new Error(`Profile saved. Password setup failed: ${e instanceof Error?e.message:'Edit this account to retry credential setup.'}`)}
  }
  if(dialog==='faculty'&&typeof credential.temporaryPassword==='string')setFacultyCredentials(previous=>[...previous.filter(c=>c.email!==credential.email),{email:credential.email,temporaryPassword:credential.temporaryPassword}]);
  close();await load();
 })}
 async function passwordLogin(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);await run(async()=>{await api('login','POST',{email:field(f,'email'),password:field(f,'password')});await load()})}
 async function changePassword(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,f=new FormData(form);await run(async()=>{if(field(f,'password')!==field(f,'confirm'))throw new Error('New passwords must match.');await api('password','POST',{current_password:field(f,'current_password'),password:field(f,'password')});await load();setPasswordNotice('Password changed successfully.');form.reset()})}
 const names=Object.keys(taxonomy),options=(values:readonly string[])=>values.map(v=><option key={v} value={v}>{v}</option>);
 const select=(label:string,value:string,set:(s:string)=>void,values:readonly string[])=><label>{label}<select value={value} onChange={e=>set(e.target.value)}><option value="">All {label.toLowerCase()}</option>{options(values)}</select></label>;
 const visible=items.filter(a=>(!filterCategory||a.category===filterCategory)&&(!sub||a.subcategory===sub)&&(!level||a.event_level===level)&&(!status||a.status===status)&&(!semester||a.semester===Number(semester))&&(!profile||a.student_id===profile)&&[a.title,a.category,a.subcategory,a.student?.profile.name,a.student?.roll,a.organization].join(' ').toLowerCase().includes(search.toLowerCase()));
 function navigate(next:string,filter=''){
  setTab(next);setProfile(next==='Verified profiles'&&me?.role==='student'?me.id:null);setSearch('');setSemester('');setStatus(filter);
  setFilterCategory('');setSub('');setLevel('');setError('');setPasswordNotice('');
 }
 const directory: (Student|Person)[] = tab==='Students'||tab==='Faculty' ? (tab==='Students'?students:faculty).filter(p=>JSON.stringify(p).toLowerCase().includes(search.toLowerCase())&&(!('semester'in p)||!semester||p.semester===Number(semester))) : [];
 const enrolled = directory.filter((person):person is Student=>'user_id' in person);
 const mentors = directory.filter((person):person is Person=>!('user_id' in person));
 const workloads = new Map<number,number>();
 if(tab==='Faculty') for(const student of students){
   for(const id of new Set([student.mentor_id,student.secondary_mentor_id])){
     if(id!=null) workloads.set(id,(workloads.get(id)??0)+1);
   }
 }
 const portfolio = tab==='Verified profiles'?visible.filter(a=>a.status==='approved'):visible;
 if(loading)return <main className="center" aria-busy="true">Loading Skill360…</main>;
 if(!me)return <main className="login"><section className="brand"><Brand/><div><span className="eyebrow">Computer Science &amp; Engineering</span><h1>Every skill.<br/>Every milestone.</h1><p>Build your portfolio, track progress and get feedback from your mentor.</p></div><Summit/></section><section className="center"><section className="card w-full max-w-md"><span className="eyebrow">SKILL360 / CSE</span><h2>Sign in to your workspace</h2><p>Use your @ksrce.ac.in account. HODs sign in with Google.</p><p role="alert" className="error">{error}</p><form onSubmit={passwordLogin}><label>Email<input name="email" type="email" autoComplete="username" required maxLength={150}/></label><label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={128}/></label><button className="primary w-full" disabled={busy}>{busy?'Signing in…':'Sign in with email'}</button></form><p className="divider">or</p><button type="button" disabled={busy} onClick={googleLogin} className="w-full">{busy?'Connecting...':'Continue with Google'}</button></section></section></main>;
 if(me.requires_password_change)return <IdleGuard><main className="center"><section className="card w-full max-w-md"><h1>Choose your new password</h1><p>Replace your temporary password before accessing Skill360.</p><p role="alert" className="error">{error}</p><form onSubmit={changePassword}><label>Current password<input name="current_password" type="password" autoComplete="current-password" required maxLength={128}/></label><label>New password (at least 12 characters)<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label><label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label><button className="primary" disabled={busy}>Change password</button></form><button disabled={busy} onClick={()=>run(async()=>{await api('logout','POST');window.location.replace('/')})}>Sign out</button></section></main></IdleGuard>;
 if(me.requires_semester)return <IdleGuard><main className="center"><section className="card w-full max-w-md"><h1>Welcome, {me.name}</h1><p>Select your current semester for academic year {me.academic_year} to finish setting up your profile.</p><p role="alert" className="error">{error}</p><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(async()=>{await api('enrollment','POST',{semester:Number(f.get('semester'))});await load()})}}><label>Current semester<select name="semester" required defaultValue=""><option value="">Choose semester</option>{[Number(me.academic_year)*2-1,Number(me.academic_year)*2].map(n=><option key={n} value={n}>Semester {n}</option>)}</select></label><button className="primary" disabled={busy}>Continue to dashboard</button></form><button disabled={busy} onClick={()=>run(async()=>{await api('logout','POST');window.location.replace('/')})}>Sign out</button></section></main></IdleGuard>;
 return <IdleGuard><div className="shell"><aside><Brand/><p className="department">CSE Department</p><nav aria-label="Main navigation">{['Overview',...(me.role!=='student'?['Students','Faculty']:[]),'Analytics & reports','Self-study','Coding contests','Assessments','Achievements','Verified profiles',...(me.can_change_password?['Change password']:[])].map(t=><button aria-current={tab===t?'page':undefined} key={t} className={tab===t?'active':''} onClick={()=>navigate(t)}><Icon name={t}/>{t==='Verified profiles'&&me.role==='student'?'My profile':t}</button>)}</nav><p className="mt-10">{me.name}<br/><span className="capitalize text-slate-300">{me.role}</span></p><button onClick={()=>run(async()=>{await api('logout','POST');window.location.replace('/')})}>Sign out</button></aside><main className="workspace" data-page={tab}><header><div className="page-title"><span className="page-icon"><Icon name={tab}/></span><div><span className="eyebrow">{me.role} / CSE</span><h1>{tab==='Verified profiles'&&me.role==='student'?'My profile':tab}</h1></div></div><span className="identity">{me.name}</span></header><p role="alert" className="error">{error}</p>
 {tab==='Change password'&&me.can_change_password&&<section className="card security-panel"><div><h2>Change your password</h2><ul><li>Use at least 12 characters.</li><li>Choose a different password from your current one.</li><li>Enter it twice to confirm.</li></ul></div><div><p role="status">{passwordNotice}</p><form onSubmit={changePassword}><label>Current password<input name="current_password" type="password" autoComplete="current-password" required maxLength={128}/></label><label>New password (at least 12 characters)<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label><label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label><button className="primary" disabled={busy}>Change password</button></form></div></section>}
 {tab==='Overview'&&<Overview user={me} students={students} entries={items} facultyCount={faculty.length}
   submit={()=>openAchievement()} navigate={navigate}
   inspect={id=>run(async()=>setDetail(await api('achievements/'+id)))}/>}
 {me.role==='hod'&&tab==='Faculty'&&<FacultyCredentials credentials={facultyCredentials} onDismiss={()=>setFacultyCredentials([])}/>}
 {waitingForDirectory&&<section className="card" role="status" aria-busy={directoryState!=='error'}>{directoryState==='error'?<>Unable to load workspace data. <button onClick={()=>setDirectoryState('idle')}>Retry</button></>:'Loading workspace data...'}</section>}
 {!waitingForDirectory&&<>{(tab==='Students'||tab==='Faculty')&&<><section className="card"><div className="toolbar"><h2>{tab==='Students'?'Student directory':'Faculty mentors'}</h2>{me.role==='hod'&&<button className="primary" onClick={()=>{setPerson(null);setDialog(tab==='Students'?'student':'faculty')}}>Add {tab==='Students'?'student':'faculty'}</button>}</div><label>Search directory<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name, email or roll"/></label>{tab==='Students'&&select('Semesters',semester,setSemester,['1','2','3','4','5','6','7','8'])}</section>
 <div className="visual-grid">
 {tab==='Students'?<>
  <VisualSummary title="Enrollment by year" unit="students" values={groupTotals(enrolled,s=>{
    const year=s.academic_year??Math.ceil((s.semester??0)/2);
    return year?'Year '+year:'Year pending';
  })}/>
  <VisualSummary title="Mentor coverage" unit="students" variant="bars" palette="review" values={[
   ['Two mentors',enrolled.filter(s=>s.mentor_id&&s.secondary_mentor_id).length],
   ['One mentor',enrolled.filter(s=>Boolean(s.mentor_id)!==Boolean(s.secondary_mentor_id)).length],
   ['Unassigned',enrolled.filter(s=>!s.mentor_id&&!s.secondary_mentor_id).length]
  ]}/>
 </>:<>
  <VisualSummary title="Mentor assignments" unit="faculty" values={[
   ['With students',mentors.filter(m=>workloads.has(m.id)).length],
   ['Without students',mentors.filter(m=>!workloads.has(m.id)).length]
  ]}/>
  <VisualSummary title="Students per mentor" unit="faculty" variant="bars" values={groupTotals(mentors,m=>{
    const size=workloads.get(m.id)??0;
    return size===0?'No students':size<=20?'1–20 students':size<=40?'21–40 students':'41+ students';
  })}/>
 </>}
 </div>
 <section className="card"><div className="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>{tab==='Students'?'Academic details':'Assigned students'}</th><th>Actions</th></tr></thead><tbody>{directory.map(p=>{const s='user_id'in p?p:null,u=s?s.profile:p as Person,id=s?s.user_id:u.id;return <tr key={id}><td>{u.name}</td><td>{u.email}</td><td>{s?`${s.roll} · Year ${(s.academic_year??Math.ceil((s.semester??0)/2))} · Semester ${s.semester??'Not selected'} · ${s.section} · ${[s.mentor?.name,s.secondary_mentor?.name].filter(Boolean).join(' / ')||'Unassigned'}`:(workloads.get(id)??0)}</td><td><button onClick={()=>{setSearch('');setSemester('');setProfile(id);setTab('Verified profiles')}}>Profile</button>{me.role==='hod'&&<><button onClick={()=>{setPerson(p);setDialog(s?'student':'faculty')}}>Edit</button><button disabled={busy} onClick={()=>{if(confirm('Delete this account and its dependent records?'))run(async()=>{await api((s?'students':'faculty')+'/'+id,'DELETE');await load()})}}>Delete</button></>}</td></tr>})}</tbody></table></div></section></>}
 {(tab==='Achievements'||tab==='Verified profiles')&&<section className="card"><div className="toolbar"><div><h2>{tab==='Verified profiles'?(me.role==='student'?'My verified achievements':'Verified achievement profiles'):'Achievement portfolio'}</h2><p>Document progress. Verify evidence. Recognize growth.</p></div>{me.role==='student'&&tab==='Achievements'&&<button className="primary" onClick={()=>openAchievement()}>Submit achievement</button>}</div>{tab==='Verified profiles'&&students.filter(s=>s.user_id===profile).map(s=><article key={s.user_id} className="card mb-4"><h3>{s.profile.name}</h3><p>{s.profile.email} · {s.roll}</p><p>CSE · Year {(s.academic_year??Math.ceil((s.semester??0)/2))} · Semester {s.semester??'Not selected'} · Section {s.section}</p><p>Faculty mentors: {[s.mentor?.name,s.secondary_mentor?.name].filter(Boolean).join(' / ')||'Unassigned'}</p></article>)}<div className="filters"><label>Search<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Title, student or roll"/></label>{select('Categories',filterCategory,v=>{setFilterCategory(v);setSub('')},names)}{select('Subcategories',sub,setSub,(taxonomy as Record<string,string[]>)[filterCategory]||[])}{select('Event levels',level,setLevel,levels)}{select('Statuses',status,setStatus,['pending','approved','rejected'])}{select('Semesters',semester,setSemester,['1','2','3','4','5','6','7','8'])}{tab==='Verified profiles'&&me.role!=='student'&&<label>Student<select value={profile||''} onChange={e=>setProfile(Number(e.target.value)||null)}><option value="">All visible students</option>{students.map(s=><option key={s.user_id} value={s.user_id}>{s.profile.name} · {s.roll}</option>)}</select></label>}</div>
 <div className="visual-grid">
  {tab==='Verified profiles'?
   <VisualSummary title="Verified event levels" unit="achievements" values={groupTotals(portfolio,a=>a.event_level)}/>:
   <VisualSummary title="Review status" unit="submissions" palette="review" values={reviewTotals(
    portfolio.filter(a=>a.status==='approved').length,
    portfolio.filter(a=>a.status==='pending').length,
    portfolio.filter(a=>a.status==='rejected').length
   )}/>}
  <VisualSummary title="Achievement categories" unit="achievements" variant="bars" values={groupTotals(portfolio,a=>a.category)}/>
 </div>
 <div className="tablewrap"><table><thead><tr><th>Achievement</th><th>Student</th><th>Level / semester</th><th>Status</th><th>Actions</th></tr></thead><tbody>{portfolio.map(a=><tr key={a.id}><td><strong>{a.title}</strong><p>{a.category} / {a.subcategory||'Not specified'}</p><small>{a.organization} · {a.activity_date}</small></td><td>{a.student?.profile.name}<p>{a.student?.roll}</p></td><td>{a.event_level||'Not specified'}<p>Semester {a.semester}</p></td><td><span className={'badge '+a.status}>{a.status}</span></td><td><button onClick={()=>run(async()=>setDetail(await api('achievements/'+a.id)))}>{me.role==='faculty'&&a.status==='pending'?'Review':'View'}</button>{me.role==='student'&&a.status!=='approved'&&<><button onClick={()=>openAchievement(a)}>{a.status==='rejected'?'Resubmit':'Edit'}</button><button disabled={busy} onClick={()=>{if(confirm('Delete this submission?'))run(async()=>{await api('achievements/'+a.id,'DELETE');await load()})}}>Delete</button></>}</td></tr>)}</tbody></table>{!portfolio.length&&<p className="p-8 text-center">No matching submissions. Adjust filters or submit a new activity.</p>}</div></section>}
 {(dialog||detail)&&<div className="overlay"><section role="dialog" aria-modal="true" aria-labelledby="dialog-title" className="modal" onKeyDown={e=>{if(e.key==='Escape')close()}}><div className="toolbar"><h2 id="dialog-title">{detail?detail.title:dialog==='achievement'?(edit?'Edit and resubmit':'Submit achievement'):`${person?'Edit':'Add'} ${dialog}`}</h2><button onClick={close}>Close</button></div><p role="alert" className="error">{error}</p>
 {dialog==='achievement'&&<form onSubmit={saveAchievement}>{edit?.review_note&&<p className="feedback">{edit.review_note}</p>}<label>Category<select name="category" value={category} required onChange={e=>setCategory(e.target.value)}><option value="">Choose category</option>{options(names)}</select></label><label>Subcategory<select key={category} name="subcategory" disabled={!category} defaultValue={edit?.category===category?edit.subcategory:''} required><option value="">Choose subcategory</option>{options((taxonomy as Record<string,string[]>)[category]||[])}</select></label><label>Event level<select name="event_level" defaultValue={edit?.event_level||''} required><option value="">Choose event level</option>{options(levels)}</select></label>{[['title','Title'],['organization','Organization'],['activity_date','Activity date']].map(([k,l])=><label key={k}>{l}<input name={k} type={k==='activity_date'?'date':'text'} defaultValue={edit?.[k as 'title']||''} required maxLength={150}/></label>)}<label>Semester<select name="semester" defaultValue={edit?.semester||students[0]?.semester||1}>{Array.from({length:students[0]?.semester||8},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}</select></label><label>Description<textarea name="description" defaultValue={edit?.description} required minLength={5} maxLength={2000}/></label><label>Drive link for certificate<input name="evidence_url" type="url" required aria-describedby="evidence-help" placeholder="https://drive.google.com/file/d/.../view" defaultValue={edit?.evidence_url} maxLength={2048}/></label><p id="evidence-help">Share the certificate with your reviewer as a Viewer, then paste the Google Drive file link.</p><button className="primary" disabled={busy}>{busy?'Submitting…':'Submit for review'}</button></form>}
 {(dialog==='student'||dialog==='faculty')&&<form onSubmit={savePerson}>{[['name','Name'],['email','Email']].map(([k,l])=><label key={k}>{l}<input name={k} type={k==='email'?'email':'text'} defaultValue={person?('profile'in person?person.profile:person)[k as 'name']:''} required/></label>)}{dialog==='student'&&<>{['roll','section'].map(k=><label key={k}>{k}<input required name={k} defaultValue={person&&'roll'in person?person[k as 'roll']:k==='section'?'A':''}/></label>)}<label>Semester<select name="semester" defaultValue={person&&'semester'in person?(person.semester??''):1}>{person&&'semester'in person&&person.semester===null&&<option value="">Student will select at first login</option>}{Array.from({length:8},(_,i)=><option key={i} value={i+1}>Semester {i+1} · Year {Math.ceil((i+1)/2)}</option>)}</select></label>{person&&'semester'in person&&person.academic_year&&<input type="hidden" name="academic_year" value={person.academic_year}/>}<label>Individual mentor (used only for sections without a mentor pair)<select name="mentor_id" defaultValue={person&&'mentor_id'in person?person.mentor_id||'':''}><option value="">Unassigned</option>{faculty.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label></>}{dialog==='student'?<><label>DOB for initial password {person?'(optional: entering this resets the password)':'(optional: leave blank for Google only)'}<input name="dob" type="date" max={new Date().toISOString().slice(0,10)}/></label><p>Initial password: first four name letters in lowercase + DDMM. Example: Bala, 20 January → bala2001. Share credentials privately. Users may change their password whenever they wish. DOB is not stored. Only approved CSE college emails are accepted.</p></>:<>{person?<label><input type="checkbox" name="reset_password"/> Generate a new temporary password (replaces the existing password)</label>:<p>A secure random temporary password will be generated automatically. No date of birth is required.</p>}<p>Share the generated password privately. Faculty must change it after their first password sign-in.</p></>}<button className="primary" disabled={busy}>Save {dialog}</button></form>}
 {detail&&<><p>{detail.category} / {detail.subcategory||'Not specified'} · {detail.event_level||'Not specified'}</p><p>{detail.organization} · {detail.activity_date} · Semester {detail.semester}</p><span className={'badge '+detail.status}>{detail.status}</span><p className="whitespace-pre-wrap mt-4">{detail.description}</p>{detail.evidence_path&&<a className="button" href={`/api/achievements/${detail.id}/evidence`}>Download {detail.evidence_name}</a>}{detail.evidence_url&&<a className="button" href={detail.evidence_url} target="_blank" rel="noopener noreferrer">Open evidence link</a>}{detail.review_note&&<p className="feedback">Faculty feedback: {detail.review_note}</p>}{me.role==='faculty'&&detail.status==='pending'&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),decision=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');run(async()=>{await api(`achievements/${detail.id}/review`,'POST',{status:decision,note:field(f,'note')});close();await load()})}}><label>Review feedback<textarea name="note" maxLength={1000}/></label><button value="rejected" disabled={busy}>Reject</button><button className="primary" value="approved" disabled={busy}>Approve</button></form>}<h3 className="mt-6">Achievement history</h3>{detail.history?.map(h=><article key={h.id} className="history"><strong>{h.action}</strong><p>{h.actor_name} · {new Date(h.created_at).toLocaleString()}</p><p>{h.note}</p></article>)}</>}
 </section></div>}
 {tab==='Students'&&me.role==='hod'&&<StudentImport onImported={()=>load()}/>}
 {tab==='Faculty'&&me.role==='hod'&&<SectionMentors faculty={faculty} students={students} onSaved={()=>load()}/>}
 {tab==='Faculty'&&me.role==='hod'&&<StudentImport kind="faculty" onImported={()=>load()}/>}
 {tab==='Assessments'&&<Assessments role={me.role} students={students}/>}
 {tab==='Self-study'&&<StudyBoundary><SelfStudy role={me.role} students={students}/></StudyBoundary>} 
 {tab==='Coding contests'&&<CodingContests role={me.role}/>}
 {tab==='Analytics & reports'&&<Analytics faculty={faculty} studentId={me.role==='student'?me.id:undefined}/>} </>}
 </main></div></IdleGuard>
}




