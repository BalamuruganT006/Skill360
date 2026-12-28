import { NextRequest, NextResponse } from 'next/server';
import { database } from '@/lib/supabase';
import { renewIdle } from '@/lib/idle-server';

export async function POST(request: NextRequest) {
  const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || request.url).origin;
  if (request.headers.get('origin') !== origin) return new NextResponse(null, {status: 403});
  const db = await database();
  const { data, error } = await db.auth.getClaims();
  if (error || !data) return new NextResponse(null, {status: 401});
  return renewIdle(new NextResponse(null, {status: 204, headers: {'Cache-Control': 'no-store'}}));
}
