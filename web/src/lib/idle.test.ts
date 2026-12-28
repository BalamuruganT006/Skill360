import {describe, expect, it} from 'vitest';
import {idleMs, idleState, warningMs} from './idle';

describe('inactivity deadline',()=>{
  it('allows 15 minutes and warns during the last minute',()=>{
    expect(idleMs).toBe(900000);
    expect(warningMs).toBe(60000);
    expect(idleState(idleMs)).toBe('active');
    expect(idleState(60001)).toBe('active');
    expect(idleState(60000)).toBe('warning');
    expect(idleState(1)).toBe('warning');
  });
  it('locks at expiry and after a suspended tab wakes',()=>{
    expect(idleState(0)).toBe('expired');
    expect(idleState(-500000)).toBe('expired');
  });
});
