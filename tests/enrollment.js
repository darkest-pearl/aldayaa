import { setTimeout as delay } from 'node:timers/promises';

// Reserve the current code for the login assertion. Keep the previous step valid
// throughout the enrollment HTTP round trip, including the rejected replacement attempt.
export async function enrollmentCode(factor) {
  const remaining = 30000 - (Date.now() % 30000);
  if (remaining < 5000) await delay(remaining + 100);
  return factor.generate({ timestamp: Date.now() - 30000 });
}
