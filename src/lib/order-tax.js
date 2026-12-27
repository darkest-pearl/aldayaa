import { taxQuote } from './book-core.js';
import { localDay } from './work-time.js';
import { databaseTime } from './database-time.js';
import { displayMinor } from './money.js';
export async function orderTax(tx, restaurantId, modules, currency, price, accepted) {
  if (!modules.has('TAX_REPORTS')) return;
  await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock_shared(hashtextextended(${'book:' + restaurantId},0))`;
  const book = await tx.bookRule.findFirst({ where: { restaurantId, kind: 'BOOK', state: 'APPROVED' } });
  if (!book) return;
  const day = localDay(await databaseTime(tx), book.data.zone);
  const policy = await tx.bookRule.findFirst({
    where: { restaurantId, kind: 'TAX', state: 'APPROVED', effective: { lte: day } },
    orderBy: { effective: 'desc' },
  });
  if (!policy) return;
  const result = taxQuote(price, policy.data);
  const quote = currency + ' ' + displayMinor(result.total, currency);
  if (result.total !== String(price) && accepted !== quote)
    throw Object.assign(Error('Confirm total including tax'), { status: 409, quote });
  return { ...result, policyId: policy.id, currency, day };
}
