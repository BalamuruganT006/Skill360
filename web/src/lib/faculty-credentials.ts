import 'server-only';
import {randomBytes} from 'node:crypto';

// 144 random bits, plus characters required by common Auth password policies.
export function randomFacultyPassword(){return randomBytes(18).toString('base64url')+'aA1!'}
