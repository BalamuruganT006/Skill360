import {z} from './zod';
import taxonomy from './taxonomy.json';
export const levels=['Intra-college','State level','National level','International level'] as const;
export const person=z.object({name:z.string().trim().min(2).max(100),email:z.email().max(150),roll:z.string().trim().max(40).optional(),semester:z.coerce.number().int().min(1).max(8).nullable().optional(),academic_year:z.coerce.number().int().min(1).max(4).optional(),section:z.string().trim().min(1).max(10).default('A'),mentor_id:z.number().int().positive().nullable().optional()});
export const driveLinkError='Paste a Google Drive file link, such as https://drive.google.com/file/d/FILE_ID/view';
export function isDriveCertificate(value:string){
 try{
  const url=new URL(value);
  if(url.origin!=='https://drive.google.com'||url.username||url.password||
     !/^https:\/\/drive[.]google[.]com\//i.test(value)||/[\s\\]/.test(value))return false;
  if(url.pathname==='/open'||url.pathname==='/uc'){
   const ids=url.searchParams.getAll('id');
   return ids.length===1&&/^[a-zA-Z0-9_-]+$/.test(ids[0]);
  }
  return /^[/]file[/](?:u[/][0-9]+[/])?d[/][a-zA-Z0-9_-]+(?:[/](?:view|preview|edit))?[/]?$/.test(url.pathname);
 }catch{return false}
}
export const achievement=z.object({category:z.string(),subcategory:z.string(),event_level:z.enum(levels),title:z.string().trim().min(2).max(150),organization:z.string().trim().min(1).max(150),activity_date:z.iso.date(),semester:z.coerce.number().int().min(1).max(8),description:z.string().trim().min(5).max(2000),evidence_url:z.string().trim().max(2048).refine(isDriveCertificate,driveLinkError)}).refine(v=>(taxonomy as Record<string,string[]>)[v.category]?.includes(v.subcategory),'Choose a matching category and subcategory');
export const review=z.object({status:z.enum(['approved','rejected']),note:z.string().trim().max(1000).default('')}).refine(v=>v.status!=='rejected'||v.note,'Rejection feedback is required');
