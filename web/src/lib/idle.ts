export const idleMs = 15 * 60_000;
export const warningMs = 60_000;
export function idleState(remaining: number) {
  if (remaining <= 0) return 'expired';
  return remaining <= warningMs ? 'warning' : 'active';
}
