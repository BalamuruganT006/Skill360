import {z} from './zod';

export const metrics=['cgpa','sgpa','ia1','ia2'] as const;
export type Metric=typeof metrics[number];
const optionalMark=z.preprocess(v=>v===''||v===undefined?null:v,z.number().finite().min(0).nullable());
export const assessmentSchema=z.object({
 student_id:z.number().int().positive(),semester:z.number().int().min(1).max(8),
 cgpa:optionalMark,sgpa:optionalMark,ia1:optionalMark,ia2:optionalMark,
 gpa_scale:z.literal(10).default(10),
 ia1_max:z.number().finite().positive().max(1000).default(50),
 ia2_max:z.number().finite().positive().max(1000).default(50),
 note:z.string().trim().max(1000).default(''),
}).superRefine((v,ctx)=>{
 for(const key of metrics){const max=key==='cgpa'||key==='sgpa'?v.gpa_scale:v[`${key}_max`];if(v[key]!==null&&v[key]>max)ctx.addIssue({code:'custom',path:[key],message:`${key.toUpperCase()} exceeds its maximum`})}
 if(metrics.every(k=>v[k]===null))ctx.addIssue({code:'custom',message:'Enter at least one assessment mark'});
});
export const policySchema=z.object({
 cgpa_weight:z.number().finite().min(0).max(100),sgpa_weight:z.number().finite().min(0).max(100),
 ia1_weight:z.number().finite().min(0).max(100),ia2_weight:z.number().finite().min(0).max(100),
 developing_min:z.number().finite().min(0).max(100),proficient_min:z.number().finite().min(0).max(100),advanced_min:z.number().finite().min(0).max(100),
}).refine(v=>Math.abs(metrics.reduce((n,k)=>n+v[`${k}_weight`],0)-100)<0.000001,'Weights must total 100%')
 .refine(v=>v.developing_min<v.proficient_min&&v.proficient_min<v.advanced_min,'Thresholds must be strictly increasing');
export type AssessmentInput=z.infer<typeof assessmentSchema>;
export type ScoringPolicy=z.infer<typeof policySchema>;
export type Assessment=AssessmentInput&{id:number;version:number;updated_at:string;student?:{roll:string;profile:{name:string}}};
export function scoreAssessment(a:AssessmentInput,policy:ScoringPolicy|null){
 if(!policy)return {score:null,classification:'Not configured',missing:[] as Metric[]};
 const missing=metrics.filter(k=>policy[`${k}_weight`]>0&&a[k]===null);
 if(missing.length)return {score:null,classification:'Incomplete',missing};
 const raw=metrics.reduce((sum,k)=>{const maximum=k==='cgpa'||k==='sgpa'?a.gpa_scale:a[`${k}_max`];return sum+(a[k]??0)/maximum*policy[`${k}_weight`]},0);
 const score=Math.round((raw+Number.EPSILON)*100)/100;
 // Compare the unrounded value so display rounding cannot promote a classification.
 const classification=raw>=policy.advanced_min?'Advanced':raw>=policy.proficient_min?'Proficient':raw>=policy.developing_min?'Developing':'Needs support';
 return {score,classification,missing};
}
export const importHeaders=['roll','semester','cgpa','sgpa','ia1','ia2','gpa_scale','ia1_max','ia2_max','note'] as const;
export type ImportStudent={user_id:number;roll:string;semester:number|null};
export type PreviewRow={row:number;roll:string;values:AssessmentInput|null;errors:string[]};
export function validateImport(rows:Record<string,string>[],students:ImportStudent[],existing:{student_id:number;semester:number}[],defaults={ia1_max:50,ia2_max:50}):PreviewRow[]{
 const byRoll=new Map(students.map(s=>[s.roll.toLowerCase(),s]));
 const counts=new Map<string,number>();
 for(const row of rows){const key=`${row.roll?.trim().toLowerCase()}/${Number(row.semester)}`;counts.set(key,(counts.get(key)||0)+1)}
 const keys=new Set(existing.map(a=>`${a.student_id}/${a.semester}`));
 return rows.map((row,index)=>{
  const roll=(row.roll||'').trim(),student=byRoll.get(roll.toLowerCase()),errors:string[]=[];
  if(!student)errors.push('Student roll not found in your permitted scope');
  const key=`${roll.toLowerCase()}/${Number(row.semester)}`;
  if((counts.get(key)||0)>1)errors.push('Duplicate roll and semester within file');
  if(student&&keys.has(`${student.user_id}/${Number(row.semester)}`))errors.push('Assessment already exists; edit it explicitly');
  const number=(key:string,fallback?:number)=>row[key]?.trim()?Number(row[key]):fallback??null;
  const parsed=assessmentSchema.safeParse({student_id:student?.user_id||1,semester:number('semester'),cgpa:number('cgpa'),sgpa:number('sgpa'),ia1:number('ia1'),ia2:number('ia2'),gpa_scale:number('gpa_scale',10),ia1_max:number('ia1_max',defaults.ia1_max),ia2_max:number('ia2_max',defaults.ia2_max),note:row.note||''});
  if(!parsed.success)errors.push(...parsed.error.issues.map(i=>`${i.path.join('.')||'Row'}: ${i.message}`));
  if(student&&(student.semester===null||Number(row.semester)>student.semester))errors.push('Semester exceeds student current semester');
  return {row:index+2,roll,values:parsed.success&&student?parsed.data:null,errors};
 });
}
