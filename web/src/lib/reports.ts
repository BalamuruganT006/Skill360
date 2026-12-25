import {z} from './zod';
export const reportKinds=['students','achievements','assessments','self-study','github'] as const;
const optionalInt=(max?:number)=>z.preprocess(v=>v===null||v===''||v===undefined?undefined:v,max?z.coerce.number().int().positive().max(max).optional():z.coerce.number().int().positive().optional());
export const analyticsFilters=z.object({year:optionalInt(4),semester:optionalInt(8),mentor:optionalInt(),student:optionalInt(),search:z.string().trim().max(100).default(''),page:z.coerce.number().int().min(1).max(100000).default(1)});
export const columns:Record<typeof reportKinds[number],string[]>={
 students:['student_id','name','email','roll','year','semester','section','mentor','approved','pending','rejected','verified_categories','practice_minutes_30d','problems_30d','github_events_30d'],
 achievements:['student_id','name','roll','semester','category','subcategory','event_level','title','organization','activity_date','status','review_note'],
 assessments:['student_id','name','roll','semester','cgpa','sgpa','gpa_scale','ia1','ia1_max','ia2','ia2_max','score','classification','note'],
 'self-study':['student_id','name','roll','platform','activity_date','minutes','problems','topic','note','source'],
 github:['student_id','name','roll','username','public_repos','followers','last_synced_at','cached_public_events_30d','source'],
};
export function csvCell(value:unknown){
 if(value===null||value===undefined)return '""';
 let text=String(value);
 if(typeof value!=='number'&&(/^[\s\u0000-\u001f]*[=+@-]/.test(text)||/^[\t\r\n]/.test(text)))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
export function createCsv(kind:typeof reportKinds[number],rows:Record<string,unknown>[]){
 if(rows.length>5000)throw new Error('REPORT_TOO_LARGE');
 const csv='\ufeff'+[columns[kind].map(csvCell).join(','),...rows.map(row=>columns[kind].map(k=>csvCell(row[k])).join(','))].join('\r\n')+'\r\n';
 if(new TextEncoder().encode(csv).length>3*1024*1024)throw new Error('REPORT_TOO_LARGE');return csv;
}
