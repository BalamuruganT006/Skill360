import {NextRequest,NextResponse} from 'next/server';
export async function GET(req:NextRequest){
 const response=NextResponse.redirect(new URL('/?auth_error=google_required',process.env.NEXT_PUBLIC_SITE_URL||req.url));response.headers.set('Cache-Control','private, no-store');return response;
}
