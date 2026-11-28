import type { ScanStatus } from './types.js';

const transitions: Readonly<Record<ScanStatus, readonly ScanStatus[]>> = {
  queued: ['running', 'failed', 'cancelled'],
  running: ['completed', 'failed', 'cancelled'],
  completed: [],
  failed: [],
  cancelled: [],
};
export function canTransition(from: ScanStatus, to: ScanStatus): boolean {
  return transitions[from].includes(to);
}
