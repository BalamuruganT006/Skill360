import {scoreAssessment,type AssessmentInput,type ScoringPolicy} from './assessments';

export const bands=[
 {key:'A',name:'Excellent',tone:'green',classification:'Advanced',description:'Strong academic results'},
 {key:'B',name:'Good',tone:'blue',classification:'Proficient',description:'Progressing well'},
 {key:'C',name:'Average',tone:'amber',classification:'Developing',description:'Additional academic support'},
 {key:'D',name:'At risk',tone:'red',classification:'Needs support',description:'Priority academic follow-up'},
 {key:'U',name:'Unassessed',tone:'neutral',classification:'',description:'Missing marks or scoring policy'}
] as const;
export type Band=typeof bands[number]['key'];
export type AnalyticsRow={student_id:number;name:string;roll:string;year:number;semester:number|null;mentor:string|null;latest_assessment:AssessmentInput|null;approved:number;pending:number;rejected:number;practice_minutes_30d:number;problems_30d:number;github_events_30d:number};
export type CodingRow={student_id:number;score:number;level:string;easy:number;medium:number;hard:number;contests:number};
export type EvidenceRow={student_id:number;category:string;subcategory:string;status:string};
export const evidenceGroups=[
 {key:'projects',label:'Projects'},
 {key:'certifications',label:'Certifications'},
 {key:'internships',label:'Internships'},
 {key:'communication',label:'Communication'},
 {key:'technical',label:'Technical skills'},
 {key:'placement',label:'Placement skills'},
 {key:'research',label:'Research & patents'},
 {key:'activities',label:'Co-curricular activities'}
] as const;
export type EvidenceKey=typeof evidenceGroups[number]['key'];
export type EvidenceState='verified'|'pending'|'none';
function evidenceKeys(row:EvidenceRow):EvidenceKey[]{
 const keys:EvidenceKey[]=[];
 if(row.category==='Projects')keys.push('projects');
 if(row.category==='Certifications')keys.push('certifications');
 if(row.category==='Internships')keys.push('internships');
 if(row.category==='Technical skills')keys.push('technical');
 if(row.category==='Placement skills'){
  keys.push('placement');
  if(['Communication skills','English proficiency','Group discussion','Presentation skills'].includes(row.subcategory))keys.push('communication');
 }
 if(row.category==='Publications'||['Research project','Research internship','Paper presentation','Research symposium'].includes(row.subcategory))keys.push('research');
 if(['Sports','Cultural activities','NSS','NCC','Volunteering','Leadership','Entrepreneurship','Competitions','Conferences','VAC','IOC'].includes(row.category))keys.push('activities');
 return keys;
}
export function monitoringRows(analytics:AnalyticsRow[],coding:CodingRow[],evidence:EvidenceRow[],policy:ScoringPolicy|null){
 const byCoding=new Map(coding.map(row=>[row.student_id,row]));
 const byEvidence=new Map<number,Partial<Record<EvidenceKey,EvidenceState>>>();
 for(const row of evidence){
  if(!['approved','pending'].includes(row.status))continue;
  const states=byEvidence.get(row.student_id)||{};
  for(const key of evidenceKeys(row)){
   if(row.status==='approved')states[key]='verified';
   else if(!states[key])states[key]='pending';
  }
  byEvidence.set(row.student_id,states);
 }
 return analytics.map(row=>{
  const academic=row.latest_assessment?scoreAssessment(row.latest_assessment,policy):null;
  const band=bands.find(b=>b.classification===academic?.classification)?.key??'U';
  const code=byCoding.get(row.student_id);
  const active=code&&Number(code.score)>0?code:null;
  return {id:row.student_id,name:row.name,roll:row.roll,year:row.year,semester:row.semester,mentor:row.mentor,
   band,academicScore:academic?.score??null,approved:row.approved,pending:row.pending,rejected:row.rejected,
   practiceMinutes:row.practice_minutes_30d,githubEvents:row.github_events_30d,practiceProblems:row.problems_30d,
   codingScore:active?Number(active.score):null,codingLevel:active?active.level:null,
   codingProblems:code?code.easy+code.medium+code.hard:0,contests:code?.contests??0,
   evidence:Object.fromEntries(evidenceGroups.map(g=>[g.key,byEvidence.get(row.student_id)?.[g.key]??'none'])) as Record<EvidenceKey,EvidenceState>};
 });
}
export type MonitoringRow=ReturnType<typeof monitoringRows>[number];
export type MonitoringData={rows:MonitoringRow[];month:string;generatedAt:string;policyConfigured:boolean;facultyCount?:number};
