export const allowedEmailPattern=/^[a-z0-9._%+-]+@ksrce\.ac\.in$/i;
export function allowedEmail(email:string|undefined){return !!email&&allowedEmailPattern.test(email)}
export function allowedGoogleSession(user:{email?:string;email_confirmed_at?:string;identities?:{provider?:string}[]},claims:{amr?:unknown},databaseApprovedException=false){
 return (allowedEmail(user.email)||databaseApprovedException)&&!!user.email_confirmed_at&&!!user.identities?.some(i=>i.provider==='google')&&Array.isArray(claims.amr)&&claims.amr.some(a=>a&&typeof a==='object'&&'method' in a&&a.method==='oauth');
}
type Account={email?:string;email_confirmed_at?:string;identities?:{provider?:string}[];app_metadata?:Record<string,unknown>};
export function passwordSession(user:Account,claims:{amr?:unknown}){return allowedEmail(user.email)&&!!user.email_confirmed_at&&user.app_metadata?.password_enabled===true&&Array.isArray(claims.amr)&&claims.amr.some(a=>a&&typeof a==='object'&&a.method==='password')}
export function allowedAppSession(user:Account,claims:{amr?:unknown},exception=false){return allowedGoogleSession(user,claims,exception)||(passwordSession(user,claims)&&user.app_metadata?.must_change_password!==true)}
