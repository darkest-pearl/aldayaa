import { noticeHistory, simulateCustomer } from './customer-notice';
import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { currencies, minor, bounded } from './money.js';
import { creditLines, lineTaxes } from './order-tax.js';
import { ensure, nextDay } from './work-time.js';
import { blocked } from './module-policy.js';

const id = z.string().min(1).max(120),
  text = z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[^<>\u0000-\u001f]+$/),
  code = z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,47}$/),
  money = z.string().regex(/^\d{1,15}(\.\d{1,3})?$/),
  date = z.iso.date().regex(/^20/),
  currency = z.enum(currencies);
const line = z.strictObject({
  type: z.enum(['SERVICE', 'PRODUCT']),
  label: text,
  quantity: z.int().positive().max(100000),
  unit: money,
  discount: money,
  item: id.optional(),
});
const specs = {
  ACCOUNT: {
    type: z.enum(['INDIVIDUAL', 'BUSINESS']),
    name: text,
    terms: z.int().min(0).max(3650),
    contract: code,
  },
  ORDER_COPY: { customer: id, orderId: id },
  AR_BILL: { customer: id, department: text, lines: z.array(line).min(1).max(30) },
  AR_CASH: { customer: id, amount: money },
  AR_APPLY: { invoice: id, receipt: id, amount: money },
  AR_CREDIT: { invoice: id, amount: money, reason: text },
  AR_UNAPPLY: { allocation: id, reason: text },
  AR_REFUND: { receipt: id, amount: money, reason: text },
  DISPUTE: { invoice: id, reason: text },
  RELEASE: { invoice: id, reason: text },
  BUDGET: {
    periodId: id,
    department: text,
    version: z.int().min(1),
    revenue: money,
    expense: money,
    capital: money,
    capitalCode: code.optional(),
    forecast: money,
    explanation: text,
    proposal: text,
  },
};
export const arKinds = Object.keys(specs).filter((x) => x.startsWith('AR_'));
const draftSchema = z.strictObject({
  op: z.literal('CREATE'),
  kind: z.enum(Object.keys(specs)),
  day: date,
  currency,
  reference: code,
  input: z.unknown(),
});
const query = z.strictObject({
  view: z.literal('CUSTOMERS'),
  currency: currency.optional(),
  day: date.optional(),
  customer: id.optional(),
  periodId: id.optional(),
  page: z.coerce.number().int().min(0).max(5000).default(0),
});
const find = async (c, kind, id, currency, day) => {
  const r = await c.tx.fiscalRecord.findFirstOrThrow({
    where: { restaurantId: c.restaurantId, id, kind, currency, state: 'APPROVED', day: { lte: day } },
  });
  return r;
};
async function payload(c, b) {
  const { tx, restaurantId: r } = c,
    { kind, day, currency: cc } = b;
  const x = z.strictObject(specs[kind]).parse(b.input);
  const value = (v, required = true) => minor(v, cc, required);
  ensure(day <= c.today && day >= c.book.effective);
  if (kind === 'ACCOUNT') return x;
  if (kind === 'BUDGET') {
    const p = await tx.bookPeriod.findFirstOrThrow({
      where: { id: x.periodId, restaurantId: r, state: 'OPEN', adjustment: false },
    });
    const n = await tx.fiscalRecord.count({
      where: {
        restaurantId: r,
        kind,
        state: 'APPROVED',
        currency: cc,
        AND: [
          { data: { path: ['periodId'], equals: p.id } },
          { data: { path: ['department'], equals: x.department } },
        ],
      },
    });
    ensure(x.version === n + 1);
    if (x.capitalCode)
      await tx.bookAccount.findFirstOrThrow({
        where: {
          restaurantId: r,
          code: x.capitalCode,
          category: 'ASSET',
          active: true,
          NOT: { code: { in: ['100', '101', '102', '103', '110', '111', '120', '130', '131'] } },
        },
      });
    else ensure(!value(x.capital, false));
    return {
      ...x,
      ...Object.fromEntries(
        ['revenue', 'expense', 'capital', 'forecast'].map((k) => [k, String(value(x[k], false))])
      ),
    };
  }
  if (x.customer) {
    const account = await find(c, 'ACCOUNT', x.customer, cc, day);
    if (kind === 'ORDER_COPY') {
      if (!c.modules.has('ONLINE_ORDERING')) throw blocked();
      const j = await tx.bookJournal.findFirstOrThrow({
        where: {
          restaurantId: r,
          sourceKey: 'SALE:' + x.orderId,
          state: 'POSTED',
          currency: cc,
          day: { lte: day },
        },
      });
      return { ...x, source: j.id, amount: j.snapshot.meta.amount };
    }
    if (kind === 'AR_BILL') {
      const policy = await tx.bookRule.findFirstOrThrow({
        where: { restaurantId: r, kind: 'TAX', state: 'APPROVED', effective: { lte: day } },
        orderBy: { effective: 'desc' },
      });
      const lines = [];
      for (const [i, l] of x.lines.entries()) {
        if (l.item) {
          if (l.type !== 'PRODUCT' || !c.modules.has('MENU')) throw blocked();
          await tx.menuItem.findFirstOrThrow({ where: { restaurantId: r, id: l.item }, select: { id: true } });
        }
        const net = bounded(value(l.unit) * BigInt(l.quantity) - value(l.discount, false));
        ensure(net > 0n);
        lines.push({ itemId: l.item || 'generic:' + i, quantity: 1, unitMinor: String(net) });
      }
      const tax = lineTaxes(lines, cc, policy, day);
      return { ...x, tax, amount: tax.total, due: nextDay(day, account.data.terms), terms: account.data.terms };
    }
    return { ...x, amount: String(value(x.amount)) };
  }
  if (kind === 'AR_UNAPPLY') {
    const prior = await find(c, 'AR_APPLY', x.allocation, cc, day);
    await tx.bookJournal.findFirstOrThrow({
      where: { restaurantId: r, sourceKey: prior.kind + ':' + prior.id, state: 'POSTED', day: { lte: day } },
    });
    ensure(
      !(await tx.fiscalRecord.count({
        where: { restaurantId: r, kind, state: 'APPROVED', data: { path: ['allocation'], equals: x.allocation } },
      }))
    );
    const { input, ...origin } = prior.data;
    return { ...origin, ...x };
  }
  const balances =
    await tx.$queryRaw`SELECT id,outstanding::text,customer,disputed FROM fiscal_balances(${r},${c.today},${cc}) WHERE day<=${day} AND posted AND (id=${x.invoice || null} OR id=${x.receipt || null})`;
  const invoice = balances.find((f) => f.id === x.invoice),
    receipt = balances.find((f) => f.id === x.receipt);
  if (x.invoice) await find(c, 'AR_BILL', x.invoice, cc, day);
  if (x.receipt) await find(c, 'AR_CASH', x.receipt, cc, day);
  ensure(
    (!x.invoice || invoice) &&
      (!x.receipt || receipt) &&
      (!invoice || !receipt || invoice.customer === receipt.customer)
  );
  const customer = (invoice || receipt).customer;
  if (['DISPUTE', 'RELEASE'].includes(kind)) {
    ensure(invoice.disputed === (kind === 'RELEASE') && day === c.today);
    return { ...x, customer };
  }
  ensure(!invoice?.disputed);
  const amount = value(x.amount);
  for (const target of [invoice, receipt].filter(Boolean)) {
    ensure(amount <= BigInt(target.outstanding));
    const [check] =
      await tx.$queryRaw`SELECT 1 FROM "FiscalRecord" f WHERE f."restaurantId"=${r} AND state='APPROVED' AND left(kind,3)='AR_'
 AND (data->>'invoice'=${target.id} OR data->>'receipt'=${target.id})
 AND (day>${day} OR NOT EXISTS(SELECT FROM "BookJournal" j WHERE j."restaurantId"=${r} AND j."sourceKey"=f.kind||':'||f.id AND j.state='POSTED')) LIMIT 1`;
    ensure(!check);
  }
  const data = { ...x, customer, amount: String(amount) };
  if (kind === 'AR_CREDIT') {
    const bill = await find(c, 'AR_BILL', x.invoice, cc, day);
    const [{ used }] =
      await tx.$queryRaw`SELECT coalesce(sum((data->>'amount')::numeric),0)::text used FROM "FiscalRecord" WHERE "restaurantId"=${r} AND kind='AR_CREDIT' AND state='APPROVED' AND data->>'invoice'=${x.invoice}`;
    const source = bill.data.tax,
      lines = creditLines(source, BigInt(used), BigInt(used) + amount);
    const tax = lines.reduce((s, l) => s + BigInt(l.tax), 0n);
    ensure(lines.reduce((s, l) => s + BigInt(l.total), 0n) === amount);
    data.department = bill.data.department;
    data.tax = {
      policyId: source.policyId,
      lines,
      tax: String(tax),
      total: String(amount),
      base: String(amount - tax),
      currency: cc,
    };
  }
  return data;
}
export async function fiscalJournal(c, b) {
  const { kind, currency, day } = b;
  const row = await find(c, kind, b.reference, currency, day);
  ensure(row.day === day && arKinds.includes(kind));
  const d = row.data,
    m = BigInt(d.amount),
    tax = BigInt(d.tax?.tax || 0);
  const raw = {
    AR_BILL: [
      ['110', m],
      ['400', tax - m],
      ['220', -tax],
    ],
    AR_CASH: [
      ['100', m],
      ['203', -m],
    ],
    AR_APPLY: [
      ['203', m],
      ['110', -m],
    ],
    AR_UNAPPLY: [
      ['110', m],
      ['203', -m],
    ],
    AR_CREDIT: [
      ['401', m - tax],
      ['220', tax],
      ['110', -m],
    ],
    AR_REFUND: [
      ['203', m],
      ['100', -m],
    ],
  }[kind];
  if (kind === 'AR_APPLY') {
    const [balance] = await c.tx
      .$queryRaw`SELECT disputed FROM fiscal_balances(${c.restaurantId},${c.today},${currency}) WHERE id=${d.invoice}`;
    ensure(balance && !balance.disputed);
  }
  c.only('TAX_ADMIN');
  return {
    raw,
    meta: {
      record: row.id,
      customer: d.customer,
      amount: d.amount,
      invoice: d.invoice,
      receipt: d.receipt,
      department: d.department,
      due: d.due,
      tax: d.tax,
    },
  };
}

async function read(c, input) {
  const q = query.parse(input),
    { tx, restaurantId: r } = c,
    cut = q.day || c.today,
    cc = q.currency || (await tx.restaurantProfile.findUniqueOrThrow({ where: { restaurantId: r } })).currency;
  ensure(cut <= c.today);
  if (q.customer) await find(c, 'ACCOUNT', q.customer, cc, cut);
  if (q.periodId) await tx.bookPeriod.findFirstOrThrow({ where: { id: q.periodId, restaurantId: r } });
  const records = await tx.fiscalRecord.findMany({
    where: {
      restaurantId: r,
      currency: cc,
      day: { lte: cut },
      ...(q.customer && { OR: [{ id: q.customer }, { data: { path: ['customer'], equals: q.customer } }] }),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: q.page * 50,
    take: 51,
  });
  const postings = await tx.bookJournal.findMany({
    where: {
      restaurantId: r,
      sourceKey: { in: records.map((f) => f.kind + ':' + f.id) },
      state: { not: 'REJECTED' },
      day: { lte: cut },
    },
    select: { id: true, sourceKey: true, state: true },
  });
  const balances =
    await tx.$queryRaw`SELECT id,customer,kind,day,due,posted,disputed,amount::text,outstanding::text, greatest(0,${cut}::date-due::date) overdue
 FROM fiscal_balances(${r},${cut},${cc}) WHERE (${q.customer || null}::text IS NULL OR customer=${q.customer || null}) ORDER BY day,id LIMIT 501`;
  const periods = await tx.bookPeriod.findMany({
    where: { restaurantId: r },
    orderBy: { fromDay: 'desc' },
    take: 60,
  });
  const period = q.periodId || periods.find((p) => !p.adjustment)?.id;
  const [summary] = q.customer
    ? [{ integrity: {} }]
    : await tx.$queryRaw`SELECT ar_integrity(${r},${cc},${cut}) integrity`;
  if (
    !q.customer &&
    period &&
    c.pay &&
    ['INVENTORY', 'ONLINE_ORDERING', 'INVOICE_TRACKING', 'RECIPE_CONSUMPTION'].every((k) => c.modules.has(k))
  ) {
    const [p] = await tx.$queryRaw`SELECT plan_actuals(${r},${period},${cc}) budgets`;
    summary.budgets = p.budgets;
  }
  if (!q.customer && c.modules.has('SUPPLIER_REQUESTS'))
    summary.commitments = (await tx.$queryRaw`SELECT plan_commitments(${r},${cc}) v`)[0].v;
  return {
    notices: await noticeHistory(tx, r, records),
    actor: c.actorId,
    prepare: c.has('FINANCE_PREPARE'),
    approve: c.has('FINANCE_APPROVE'),
    today: c.today,
    cut,
    currency: cc,
    periods,
    period,
    summary,
    more: records.length > 50,
    limited: balances.length > 500,
    balances: balances.slice(0, 500),
    records: records
      .slice(0, 50)
      .map((f) => ({ ...f, posting: postings.find((x) => x.sourceKey === f.kind + ':' + f.id) })),
  };
}
export async function fiscal(c, raw, write, draft) {
  const { tx, restaurantId: r, actorId } = c;
  c.only('TAX_ADMIN');
  if (!c.has('FINANCE_PREPARE') && !c.has('FINANCE_APPROVE')) throw blocked();
  ensure(c.book);
  if (!write) return read(c, raw);
  const { action, ...input } = raw;
  const audit = (subject, data) =>
    tx.financeAudit.create({ data: { ...c.base, kind: 'CUSTOMER_' + input.op, subject, data } });
  if (input.op === 'NOTICE') return simulateCustomer(c, input);
  if (input.op === 'EXPORT') {
    c.fresh();
    c.only('FINANCE_REPORT');
    const q = z.strictObject({ op: z.literal('EXPORT'), query }).parse(input);
    const report = await read(c, q.query);
    await audit('REPORT', q.query);
    return report;
  }
  if (input.op === 'CREATE') {
    c.only('FINANCE_PREPARE');
    const b = draftSchema.parse(input);
    const body = await payload(c, b);
    const { id } = await tx.fiscalRecord.create({
      data: {
        ...c.base,
        kind: b.kind,
        day: b.day,
        reference: b.reference,
        currency: b.currency,
        state: 'DRAFT',
        data: { ...body, input: b.input },
      },
    });
    await audit(id, { reference: b.reference });
    return { id };
  }
  const b = z
    .strictObject({ op: z.enum(['SUBMIT', 'APPROVE', 'REJECT', 'JOURNAL']), id, periodId: id.optional() })
    .parse(input);
  const d = await tx.fiscalRecord.findFirstOrThrow({ where: { restaurantId: r, id: b.id } });
  if (b.op === 'JOURNAL') {
    c.only('FINANCE_PREPARE');
    ensure(b.periodId && arKinds.includes(d.kind) && d.state === 'APPROVED');
    const row = await draft(c, {
      kind: d.kind,
      currency: d.currency,
      day: d.day,
      periodId: b.periodId,
      reference: d.id,
      description: d.reference,
    });
    await audit(row.id, { source: d.id });
    return { id: row.id };
  }
  const submit = b.op === 'SUBMIT',
    approve = b.op === 'APPROVE';
  c.only(submit ? 'FINANCE_PREPARE' : 'FINANCE_APPROVE');
  if (submit !== (actorId === d.actorId)) throw blocked();
  if (!submit) c.fresh();
  ensure(d.state === (submit ? 'DRAFT' : 'REVIEW'));
  if (approve) {
    const { input, ...previous } = d.data;
    ensure(isDeepStrictEqual(previous, await payload(c, { ...d, input })));
    if (arKinds.includes(d.kind))
      ensure(
        await tx.bookPeriod.count({
          where: {
            restaurantId: r,
            fromDay: { lte: d.day },
            thruDay: { gte: d.day },
            state: 'OPEN',
            adjustment: false,
          },
        })
      );
  }
  const number = approve
    ? 'F-' +
      String(1 + (await tx.fiscalRecord.count({ where: { restaurantId: r, state: 'APPROVED' } }))).padStart(8, '0')
    : null;
  await tx.fiscalRecord.update({
    where: { id: b.id, state: d.state },
    data: {
      state: submit ? 'REVIEW' : approve ? 'APPROVED' : 'REJECTED',
      number,
      ...(!submit && { reviewerId: actorId, reviewed: c.now }),
    },
  });
  await audit(d.id, { number });
  return { id: d.id, number };
}
