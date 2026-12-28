type Log = {activity_date:string; minutes:number; problems:number};
export function practiceDays(logs:Log[],end:string){
 const last=Date.parse(end+'T00:00:00Z');
 const totals=new Map<string,{minutes:number;problems:number}>();
 for(const log of logs){
  const entry=totals.get(log.activity_date)??{minutes:0,problems:0};
  entry.minutes+=Number(log.minutes)||0;
  entry.problems+=Number(log.problems)||0;
  totals.set(log.activity_date,entry);
 }
 return Array.from({length:84},(_,i)=>{
  const day=new Date(last-(83-i)*86400000).toISOString().slice(0,10);
  const {minutes,problems}=totals.get(day)??{minutes:0,problems:0};
  return {day,minutes,problems,active:minutes>0||problems>0};
 });
}

export function practiceMetrics(days:ReturnType<typeof practiceDays>,target:number){
 let active=0,minutes=0,met=0,run=0,best=0;
 for(const day of days){
  minutes+=day.minutes;
  if(day.active)active++;
  if(day.minutes>=target)met++;
  run=day.active?run+1:0;
  best=Math.max(best,run);
 }
 return {minutes,active,best,met,goal:target*days.length,consistency:days.length?Math.round(100*active/days.length):0};
}

export type PracticeRow={student_id:number;minutes:number;problems:number};
export type Learner={user_id:number;roll:string;profile:{name:string};academic_year?:number;semester:number|null;section:string};
export function practiceGroups(students:Learner[],stats:PracticeRow[]){
 const byId=new Map(stats.map(r=>[r.student_id,r]));
 return students.flatMap(s=>{
  const row=byId.get(s.user_id);
  if(!row)return [];
  const year=s.academic_year||Math.ceil((s.semester||0)/2);
  return [{...row,name:s.profile?.name||s.roll,roll:s.roll,year:year?'Year '+year:'Unknown year',section:s.section||'Unassigned'}];
 }).sort((a,b)=>b.minutes-a.minutes||b.problems-a.problems||a.roll.localeCompare(b.roll));
}
