import {z} from './zod';
export const credentialInput=z.object({dob:z.iso.date().refine(v=>v<new Date().toISOString().slice(0,10),'DOB must be in the past')});
export function normalizeDob(value:string){
 const text=value.trim(),match=/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
 const dob=match?`${match[3]}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`:text;
 return credentialInput.parse({dob}).dob;
}
export function importDob(name:string,value:string|undefined,errors:string[]){
 if(!value?.trim())return undefined;
 try{const dob=normalizeDob(value);initialPassword(name,dob);return dob;}
 catch{errors.push('DOB must be a valid past date (YYYY-MM-DD or DD-MM-YYYY), and name must contain at least four letters');return undefined;}
}
export function initialPassword(name:string,dob:string){
 const date=credentialInput.parse({dob}).dob;
 const letters=Array.from(name.toLowerCase().replace(/[^\p{L}]/gu,''));
 if(letters.length<4)throw new Error('Use a name with at least four letters to initialize credentials.');
 return letters.slice(0,4).join('')+date.slice(8,10)+date.slice(5,7);
}
