import 'server-only';
import type {SupabaseClient,User} from '@supabase/supabase-js';
export class ProvisionError extends Error{constructor(public status:number,message:string){super(message)}}
export async function getOrCreateAccount(root:SupabaseClient,email:string,name:string,password?:string,mustChangePassword=false):Promise<{user:User;created:boolean}>{
 const normalized=email.trim().toLowerCase();
 const made=await root.auth.admin.createUser({email:normalized,email_confirm:!!password,user_metadata:{name},...(password?{password,app_metadata:{password_enabled:true,must_change_password:mustChangePassword}}:{})});
 if(!made.error&&made.data.user)return {user:made.data.user,created:true};
 if(!['email_exists','user_already_exists'].includes(made.error?.code||''))throw new ProvisionError(400,'Unable to provision this account. Check the email and Supabase Auth configuration.');
 for(let page=1;;page++){
  const found=await root.auth.admin.listUsers({page,perPage:1000});
  if(found.error)throw new ProvisionError(503,'Unable to look up the existing Google account. Try again.');
  const user=found.data.users.find(u=>u.email?.toLowerCase()===normalized);
  if(user)return {user,created:false};
  if(found.data.users.length<1000)break;
 }
 throw new ProvisionError(409,'This email is registered but its account could not be resolved. Contact the administrator.');
}
export function personDatabaseError(code?:string){
 if(code==='23505')return {status:409,detail:'A student/faculty profile with this email or roll number already exists.'};
 if(code==='23503')return {status:422,detail:'The selected mentor or related account no longer exists. Refresh and try again.'};
 if(code==='42501')return {status:403,detail:'Your session cannot save this record. Sign out and sign in again with Google.'};
 return {status:400,detail:'Unable to save the account. Check the required fields and mentor assignment.'};
}
export async function cleanupUnlinkedAccounts(root:SupabaseClient,ids:string[]){
 for(const id of ids){
  // A lost RPC response may hide a committed transaction. Never delete its Auth user.
  const linked=await root.from('profiles').select('id').eq('auth_id',id).maybeSingle();
  if(!linked.error&&!linked.data)await root.auth.admin.deleteUser(id);
 }
}
