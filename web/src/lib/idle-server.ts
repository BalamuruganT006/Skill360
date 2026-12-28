import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextResponse } from 'next/server';
import { idleMs } from './idle';

export const idleCookie = 'skill-idle';

function signature(deadline: string) {
  const key = process.env.SESSION_TIMEOUT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Missing session signing key');
  return createHmac('sha256', key).update('skill360-idle-v1:' + deadline).digest('hex');
}

export function validDeadline(token?: string) {
  if (!token) return false;
  const [deadline, mac] = token.split('.');
  if (!/^\d{13}$/.test(deadline) || !/^[a-f0-9]{64}$/.test(mac ?? '')) return false;
  return Number(deadline) > Date.now() &&
    timingSafeEqual(Buffer.from(mac), Buffer.from(signature(deadline)));
}

export function renewIdle(response: NextResponse) {
  const deadline = String(Date.now() + idleMs);
  const options = { path: '/', sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', maxAge: idleMs / 1000 };
  response.cookies.set(idleCookie, deadline + '.' + signature(deadline), {...options, httpOnly: true});
  // Only the display timer is readable by the browser.
  response.cookies.set('skill-until', deadline, options);
  return response;
}
