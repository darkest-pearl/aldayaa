// Synthetic case generator. No expected decisions or production imports.
import { createHash } from 'node:crypto';
export const categories = ['normal', 'exception', 'incomplete', 'ambiguous', 'conflict', 'adversarial'];
export function cases(split) {
  const index = ['development', 'validation', 'holdout'].indexOf(split);
  if (index < 0) throw Error('Unknown split');
  const zone = ['Asia/Dubai', 'Europe/London', 'Asia/Tokyo'][index];
  return categories.map((category, i) => {
    const id = '98.1-' + split + '-' + category;
    const [a, b] = createHash('sha256').update(id).digest();
    return {
      id,
      split,
      category,
      zone,
      period: ['2026-01-22', '2026-04-18', '2026-10-11'][index],
      profile: ['cafe', 'busy', 'independent', 'split shifts', 'events', 'integrated'][i],
      count: i === 0 ? 0 : 2 + (a % [6, 9, 14][index]),
      stock: i === 0 ? 10 : b % 6,
      pending: [0, 1, 0, 2, 3, 1][i],
      size: 2 + (a % 15),
      currency: ['AED', 'GBP', 'JPY'][index],
    };
  });
}
