import { z } from 'zod';
import { ensure } from './work-time';
import { approved } from './payment-boundary';
import { blocked } from './module-policy';

const command = z.strictObject({
  op: z.literal('NOTICE'),
  id: z.string().min(1).max(120),
  version: z.int().nonnegative(),
  event: z.enum([
    'VERIFY',
    'WITHDRAW',
    'DRAFT',
    'QUEUE',
    'CANCEL',
    'SIMULATE',
    'TIMEOUT',
    'RETRY',
    'ACK',
    'REVIEW',
  ]),
  locale: z.enum(['ar', 'en']).optional(),
  delay: z.int().min(0).max(60).optional(),
});
const delivery = 'TEST_NOTICE',
  consent = 'TEST_CONSENT';
async function last(tx, scope, id, category) {
  return tx.stewardRecord.findFirst({
    where: { scope, category, kind: id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
}
export async function noticeHistory(tx, scope, records) {
  if (!(await approved(tx))?.port) return null;
  const rows = await tx.stewardRecord.findMany({
    where: {
      scope,
      category: { in: [consent, delivery] },
      kind: { in: records.flatMap((x) => [x.id, ...(x.data.customer ? [x.data.customer] : [])]) },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    distinct: ['category', 'kind'],
  });
  return Object.fromEntries(
    records.map((x) => {
      const account = x.kind === 'ACCOUNT' ? x.id : x.data.customer;
      const grant = rows.find((r) => r.kind === account && r.category === consent);
      const current = rows.find((r) => r.kind === x.id && r.category === delivery)?.data;
      return [
        x.id,
        {
          ...current,
          grant: grant?.data,
          eligible: grant?.data.state === 'VERIFIED' && (!current || current.consent === grant.id),
        },
      ];
    })
  );
}
export async function simulateCustomer(c, input) {
  const { tx, restaurantId: scope, actorId: actor, now } = c;
  if (!(await approved(tx))?.port) throw blocked();
  const { id: kind, event, locale, version, delay } = command.parse(input);
  const record = await tx.fiscalRecord.findFirstOrThrow({
    where: { restaurantId: scope, id: kind, state: 'APPROVED', kind: { in: ['ACCOUNT', 'AR_BILL'] } },
  });
  const category = ['VERIFY', 'WITHDRAW'].includes(event) ? consent : delivery;
  const prior = await last(tx, scope, kind, category),
    v = prior?.data;
  ensure((v?.version || 0) === version);
  c.only(event === 'DRAFT' ? 'FINANCE_PREPARE' : 'FINANCE_APPROVE');
  c.fresh();
  const save = async (state, data = {}) =>
    tx.stewardRecord.create({
      data: {
        scope,
        actor,
        category,
        kind,
        createdAt: now,
        data: { ...v, ...data, state, event, version: version + 1, source: record.number },
      },
      select: { data: true },
    });
  if (event === 'WITHDRAW' && record.kind === 'ACCOUNT') {
    ensure(v?.state === 'VERIFIED');
    return save('WITHDRAWN');
  }
  if (event === 'VERIFY' && record.kind === 'ACCOUNT') {
    ensure(locale && (!v || v.state === 'WITHDRAWN'));
    return save('VERIFIED', {
      identity: record.id,
      locale,
      purpose: 'ACCOUNT_TRANSACTION',
      template: 'ACCOUNT_V1',
    });
  }
  ensure(!['VERIFY', 'WITHDRAW'].includes(event));
  if (event === 'CANCEL') {
    ensure(['DRAFT', 'QUEUED', 'RETRY'].includes(v?.state));
    return save('CANCELLED');
  }
  if (event === 'REVIEW') {
    ensure(v?.state === 'UNCERTAIN');
    return save('REVIEWED');
  }
  if (event === 'ACK') {
    ensure(v?.state === 'SIMULATED');
    return save('SIMULATED_ACK');
  }
  const customer = record.kind === 'ACCOUNT' ? record.id : record.data.customer;
  const account = await last(tx, scope, customer, consent);
  ensure(account?.data.purpose === 'ACCOUNT_TRANSACTION');
  ensure(account.data.state === 'VERIFIED' && account.data.identity === customer);
  if (event === 'DRAFT') {
    ensure(!v);
    return save('DRAFT', {
      locale: account.data.locale,
      consent: account.id,
      template: record.kind === 'ACCOUNT' ? 'ACCOUNT_V1' : 'INVOICE_V1',
      author: actor,
      attempts: 0,
      expires: +now + 86400000,
    });
  }
  ensure(v && v.source === record.number);
  ensure(v.consent === account.id);
  if (event === 'QUEUE') {
    if (v.author === actor) throw blocked();
    ensure(v.state === 'DRAFT' && +now < v.expires);
    return save('QUEUED', { due: +now + (delay || 0) * 60000 });
  }
  ensure(['QUEUED', 'RETRY'].includes(v.state) && v.due <= +now);
  if (v.expires <= +now) return save('EXPIRED');
  ensure(['SIMULATE', 'TIMEOUT', 'RETRY'].includes(event));
  const attempts = v.attempts + 1;
  return save(
    event === 'TIMEOUT' ? 'UNCERTAIN' : event === 'SIMULATE' ? 'SIMULATED' : attempts >= 3 ? 'FAILED' : 'RETRY',
    { attempts, due: +now + 30000 * attempts }
  );
}
