import { idleCookie, validDeadline } from '@/lib/idle-server';
import {NextRequest,NextResponse} from 'next/server';
export function proxy(req:NextRequest){
 const path=req.nextUrl.pathname.replace(/\/+$/, '');
 if(path.startsWith('/api/') && !['/api/login','/api/logout','/api/recover'].includes(path)
    && !validDeadline(req.cookies.get(idleCookie)?.value)){
   return NextResponse.json({detail:'Please sign in'},{status:401,headers:{'Cache-Control':'private, no-store'}});
 }
 const nonce=Buffer.from(crypto.randomUUID()).toString('base64'),production=process.env.NODE_ENV==='production';
 let supabase='';try{supabase=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL||'').origin}catch{}
 const script=production?`'self' 'nonce-${nonce}' 'strict-dynamic'`:`'self' 'unsafe-inline' 'unsafe-eval'`;
 const csp=["default-src 'self'",`script-src ${script}`,"style-src 'self' 'unsafe-inline'",`connect-src 'self' ${supabase} ${supabase.replace('https:','wss:')}`,"img-src 'self' data: blob:","font-src 'self'","object-src 'none'","base-uri 'self'","form-action 'self'","frame-ancestors 'none'"].join('; ');
 const headers=new Headers(req.headers);headers.set('Content-Security-Policy',csp);headers.set('x-nonce',nonce);
 const response=NextResponse.next({request:{headers}});response.headers.set('Content-Security-Policy',csp);response.headers.set('X-Request-ID',crypto.randomUUID());
 if(req.nextUrl.pathname==='/'||req.nextUrl.pathname.startsWith('/api/')||req.nextUrl.pathname.startsWith('/auth/'))response.headers.set('Cache-Control','private, no-store');
 return response;
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico).*)']};
