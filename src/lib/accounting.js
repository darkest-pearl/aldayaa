import {fiscal} from './fiscal';
import { z } from 'zod';
import { databaseTime } from './database-time';
import { blocked, financialAccess } from './module-policy';
import { lockTenantWrite } from './tenant-write';
import { localDay, ensure, recentFactor } from './work-time';
import { chart, statement } from './book-core';
import { draft, decide, allowed } from './book-posting';
import { board, checks, report } from './book-report';
import { currencies } from './money';

const id = z.string().trim().min(1).max(120),
  evidence = id.min(3),
  date = z.iso.date().regex(/^20/),
  currency = z.enum(currencies),
  code = z.string().regex(/^[0-9A-Z]{2,10}$/),
  rounding = z.enum(['HALF_UP', 'DOWN']);
const actions = {
  BOOT: {
    requireTax: z.boolean().optional(),
    evidence,
    rounding,
    recognition: z.literal('COMPLETION'),
    valuation: z.literal('WEIGHTED_AVERAGE'),
  },
  TAX: {
    effective: date,
    items: z
      .array(
        z.strictObject({
          itemId: id,
          category: z.enum(['STANDARD', 'ZERO', 'EXEMPT']),
          bps: z.number().int().min(0).max(10000),
          treatment: z.enum(['INCLUSIVE', 'EXCLUSIVE']),
        })
      )
      .max(200)
      .optional(),
    jurisdiction: id,
    registration: id,
    category: z.enum(['STANDARD', 'ZERO', 'EXEMPT']),
    bps: z.number().int().min(0).max(10000),
    rounding,
    treatment: z.enum(['INCLUSIVE', 'EXCLUSIVE']),
    prefix: z.string().regex(/^[A-Z0-9-]{1,16}$/),
    evidence,
  },
  RULE: { id, approve: z.boolean() },
  ACCOUNT: {
    code,
    name: id,
    category: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COST', 'EXPENSE']),
    parentId: id.optional(),
  },
  ARCHIVE: { id, evidence },
  PERIOD: { fromDay: date, thruDay: date, adjustment: z.boolean(), evidence },
  REVIEW: { id, evidence },
  CLOSE: { id, evidence },
  RETURN: { id, evidence },
  DRAFT: {
    kind: z.enum([
      'SOURCE',
      'MANUAL',
      'OPENING',
      'EXPENSE',
      'EXPENSE_PAID',
      'SUPPLIER_CREDIT',
      'TERMINAL',
      'CUSTOMER_RETURN',
      'REVERSE',
    ]),
    eventId: id.optional(),
    periodId: id,
    day: date,
    reference: evidence,
    description: evidence,
    department:id.optional(),
    amount: id.optional(),
    net: id.optional(),
    fee: id.optional(),
    unit: id.optional(),
    opening: id.optional(),
    linkId: id.optional(),
    code: code.optional(),
    exception: evidence.optional(),
    recover: z.boolean().optional(),
    currency: currency.optional(),
    lines: z
      .array(z.strictObject({ code, side: z.enum(['D', 'C']), amount: id }))
      .min(2)
      .max(40)
      .optional(),
  },
  SUBMIT: { id },
  POST: { id },
  REJECT: { id, evidence },
  IMPORT: { csv: z.string().max(65536), mapping: z.array(z.number().int().min(0).max(31)).length(5) },
  MATCH: { bankId: id, journalId: id, evidence },
  VERIFY: { id, approve: z.boolean() },
  RESOLVE: { eventId: id, journalId: id, evidence },
  EXPORT: {
    from: date,
    to: date,
    currency,
    page: z.number().int().min(0).max(10000),
    taxOnly: z.boolean().optional(),
  },
};
const query = z.strictObject({
  from: date.optional(),
  to: date.optional(),
  currency: currency.optional(),
  page: z.coerce.number().int().min(0).max(10000).default(0),
  view: z.enum(['DESK', 'REPORT', 'TAX', 'BANK', 'HISTORY']).default('DESK'),
  all: z.enum(['1']).optional(),
});
async function rule(c, action, b) {
  const { restaurantId, actorId, tx, base, only, zone, today, now } = c;
  if (action === 'RULE') {
    only('FINANCE_APPROVE');
    c.fresh();
    const r = await tx.bookRule.findFirstOrThrow({ where: { restaurantId, id: b.id } });
    if (r.actorId === actorId) throw blocked();
    ensure(r.state === 'PENDING', 'Already decided');
    if (r.kind === 'TAX' || r.data.requireTax) only('TAX_ADMIN');
    if (b.approve && r.kind === 'RESOLVE') await resolution(c, r.data);
    if (b.approve) {
      if (r.kind === 'TAX') ensure(r.effective >= today, 'No retroactive policy');
      if (r.kind === 'BOOK') {
        ensure(!c.book && r.data.zone === zone && r.effective === today, 'Refresh policy');
        await tx.bookAccount.createMany({
          data: chart.map(([code, name, category]) => ({ ...base, code, name, category, active: true })),
        });
      }
    }
    return tx.bookRule.update({
      where: { restaurantId, id: b.id },
      data: { state: b.approve ? 'APPROVED' : 'REJECTED', reviewerId: actorId, reviewedAt: now },
    });
  }
  only('FINANCE_PREPARE');
  const { evidence, effective, ...data } = b;
  if (action === 'BOOT') {
    ensure(!c.book);
    if (b.requireTax) only('TAX_ADMIN');
    data.zone = zone;
  }
  if (action === 'TAX') {
    only('TAX_ADMIN');
    if (b.items?.length) {
      ensure(b.items.every((x) => (x.category === 'STANDARD' ? x.bps > 0 : x.bps === 0)));
      ensure(
        (await tx.menuItem.count({ where: { restaurantId, id: { in: b.items.map((x) => x.itemId) } } })) ===
          b.items.length,
        'Check menu IDs'
      );
    }
    ensure(effective >= today && (b.category === 'STANDARD' ? b.bps > 0 : b.bps === 0), 'Check tax policy');
  }
  if (action === 'RESOLVE') {
    const event = await resolution(c, data);
    data.sourceKind = event.kind;
  }
  return tx.bookRule.create({
    data: {
      ...base,
      kind: action === 'BOOT' ? 'BOOK' : action,
      data,
      state: 'PENDING',
      effective: effective || today,
      evidence,
    },
  });
}
async function resolution(c, data) {
  const { tx, restaurantId } = c;
  const event = await tx.bookEvent.findFirstOrThrow({ where: { restaurantId, id: data.eventId } });
  if (
    !allowed(c, event.kind) ||
    !['STOCK', 'INVOICE', 'SALE', 'CLOSE_DRAWER', 'FLOAT', 'PAY', 'PAY_SETTLED'].includes(event.kind)
  )
    throw blocked();
  ensure(
    !(await tx.bookJournal.findFirst({ where: { restaurantId, eventId: event.id, state: { not: 'REJECTED' } } }))
  );
  ensure(
    !(await tx.bookRule.findFirst({
      where: { restaurantId, kind: 'RESOLVE', state: 'APPROVED', data: { path: ['eventId'], equals: event.id } },
    }))
  );
  const original = await tx.bookJournal.findFirstOrThrow({
    where: { restaurantId, id: data.journalId, state: 'POSTED', kind: { in: ['OPENING', 'MANUAL'] } },
  });
  ensure(!event.currency || event.currency === original.currency);
  ensure(original.day <= event.day, 'Check opening date');
  ensure(
    !(await tx.bookJournal.findFirst({
      where: { restaurantId, state: 'POSTED', kind: 'REVERSE', linkId: original.id },
    }))
  );
  // A valid taxed sale must produce an invoice through normal posting.
  ensure(!(event.kind === 'SALE' && event.data.tax), 'Use classified source');
  if (event.kind.startsWith('PAY'))
    ensure(!event.data.pay?.net || event.data.pay.net === '0', 'Use payroll source');
  return event;
}
async function periodAction(c, action, b) {
  const { tx, restaurantId, actorId, base, zone, only } = c;
  if (action === 'PERIOD') {
    only('FINANCE_PREPARE');
    ensure(b.fromDay <= b.thruDay && Date.parse(b.thruDay) - Date.parse(b.fromDay) <= 366 * 86400000);
    ensure(
      !(await tx.bookPeriod.findFirst({
        where: { restaurantId, adjustment: b.adjustment, fromDay: { lte: b.thruDay }, thruDay: { gte: b.fromDay } },
      })),
      'Overlapping periods'
    );
    if (b.adjustment) {
      c.fresh();
      ensure(
        await tx.bookPeriod.findFirst({
          where: {
            restaurantId,
            adjustment: false,
            state: 'CLOSED',
            fromDay: { lte: b.fromDay },
            thruDay: { gte: b.thruDay },
          },
        }),
        'Select closed dates'
      );
    }
    return tx.bookPeriod.create({ data: { ...base, ...b, zone, state: 'OPEN' } });
  }
  const p = await tx.bookPeriod.findFirstOrThrow({ where: { restaurantId, id: b.id } });
  const review = action === 'REVIEW';
  only(review ? 'FINANCE_PREPARE' : 'FINANCE_APPROVE');
  if (!review) {
    c.fresh();
    if (p.actorId === actorId) throw blocked();
  }
  if (review && p.actorId !== actorId) throw blocked();
  ensure(p.state === (review ? 'OPEN' : 'REVIEW'), 'Check period state');
  if (action !== 'RETURN') {
    ensure(p.thruDay <= c.today);
    const counts = await checks(c, p);
    ensure(!Object.values(counts).some(Number), 'Resolve close exceptions');
  }
  return tx.bookPeriod.update({
    where: { id: p.id, restaurantId },
    data: {
      evidence: b.evidence,
      state: review ? 'REVIEW' : action === 'RETURN' ? 'OPEN' : 'CLOSED',
      ...(action === 'CLOSE' && { reviewerId: actorId, closedAt: c.now }),
    },
  });
}
async function bank(c, action, b) {
  const { only, tx, restaurantId, base, actorId } = c;
  if (action === 'IMPORT') {
    only('FINANCE_PREPARE');
    const rows = statement(b.csv, b.mapping);
    for (const x of rows) {
      date.parse(x.day);
      ensure(x.day <= c.today);
      ensure(
        !(await tx.bookPeriod.findFirst({
          where: {
            restaurantId,
            adjustment: false,
            fromDay: { lte: x.day },
            thruDay: { gte: x.day },
            state: { not: 'OPEN' },
          },
        })),
        'Closed period'
      );
    }
    await tx.bankRow.createMany({ data: rows.map((r) => ({ ...r, ...base })) });
    return { count: rows.length };
  }
  const decision = action === 'VERIFY';
  only(decision ? 'FINANCE_APPROVE' : 'FINANCE_PREPARE');
  const match = decision ? await tx.bankMatch.findFirstOrThrow({ where: { restaurantId, id: b.id } }) : b;
  if (decision) {
    c.fresh();
    if (match.actorId === actorId) throw blocked();
    ensure(match.state === 'PENDING', 'Already decided');
  }
  const row = await tx.bankRow.findFirstOrThrow({ where: { restaurantId, id: match.bankId } });
  const journal = await tx.bookJournal.findFirstOrThrow({
    where: { restaurantId, id: match.journalId, state: 'POSTED' },
  });
  if (!allowed(c, journal.kind)) throw blocked();
  const amount = journal.snapshot.lines
    .filter((l) => l.code === '102')
    .reduce((n, l) => n + BigInt(l.debit) - BigInt(l.credit), 0n);
  ensure(journal.currency === row.currency && String(amount) === String(row.amount), 'Statement mismatch');
  if (!decision) return tx.bankMatch.create({ data: { ...base, ...b, state: 'PENDING' } });
  return tx.bankMatch.update({
    where: { restaurantId, id: b.id },
    data: { reviewerId: actorId, state: b.approve ? 'APPROVED' : 'REJECTED', reviewedAt: c.now },
  });
}

export async function accounting(tx, staff, raw, write) {
  const { restaurantId, id: actorId } = staff;
  const modules = await lockTenantWrite(tx, staff);
  if (write)
    await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended(${'book:' + restaurantId},0))`;
  const roles = financialAccess(modules, staff.role, staff.permissions);
  const has = (k) => roles.includes(k);
  const only = (k) => {
    if (!has(k)) throw blocked();
  };
  const now = await databaseTime(tx);
  const fresh = () => {
    if (!recentFactor(staff.factorAt, now)) throw Object.assign(Error('MFA required'), { status: 403 });
  };
  const book = await tx.bookRule.findFirst({ where: { restaurantId, kind: 'BOOK', state: 'APPROVED' } });
  const zone =
    book?.data.zone ||
    (await tx.restaurantSettings.findFirstOrThrow({ where: { restaurantId }, select: { timeZone: true } }))
      .timeZone;
  const today = localDay(now, zone);
  const base = { restaurantId, actorId };
  const pay =
    modules.has('PAYROLL') &&
    (staff.role === 'OWNER' || staff.permissions.some((k) => ['PAY_PREPARE', 'PAY_APPROVE'].includes(k)));
  const c = {
    tx,
    restaurantId,
    actorId,
    modules,
    has,
    only,
    now,
    today,
    zone,
    book,
    base,
    fresh,
    pay,
    payRole: (k) => pay && (staff.role === 'OWNER' || staff.permissions.includes(k)),
    tax: has('TAX_ADMIN'),
  };
  if(write?raw.action==='CUSTOMER':raw.view==='CUSTOMERS')return fiscal(c,raw,write,draft);
  if (!write) {
    const q = query.parse(raw);
    return board(c, q);
  }
  const { action, ...input } = raw;
  if (typeof action !== 'string' || !Object.hasOwn(actions, action)) throw blocked();
  const b = z.strictObject(actions[action]).parse(input);
  ensure(book || ['BOOT', 'RULE'].includes(action), 'Approve setup first');
  let row;
  if (['BOOT', 'TAX', 'RULE', 'RESOLVE'].includes(action)) row = await rule(c, action, b);
  else if (action === 'ACCOUNT') {
    only('FINANCE_PREPARE');
    if (b.parentId)
      await tx.bookAccount.findFirstOrThrow({
        where: { restaurantId, id: b.parentId, active: true, category: b.category },
      });
    row = await tx.bookAccount.create({ data: { ...base, ...b, active: true } });
  } else if (action === 'ARCHIVE') {
    only('FINANCE_APPROVE');
    fresh();
    const a = await tx.bookAccount.findFirstOrThrow({ where: { restaurantId, id: b.id, active: true } });
    ensure(
      !chart.some(([code]) => code === a.code) &&
        !(await tx.bookAccount.findFirst({ where: { restaurantId, parentId: b.id, active: true } }))
    );
    row = await tx.bookAccount.update({ where: { restaurantId, id: b.id }, data: { active: false } });
  } else if (['PERIOD', 'REVIEW', 'CLOSE', 'RETURN'].includes(action)) row = await periodAction(c, action, b);
  else if (['MATCH', 'IMPORT', 'VERIFY'].includes(action)) row = await bank(c, action, b);
  else if (action === 'DRAFT') {
    only('FINANCE_PREPARE');
    if (b.eventId)
      ensure(
        !(await tx.bookRule.findFirst({
          where: {
            restaurantId,
            kind: 'RESOLVE',
            state: { in: ['PENDING', 'APPROVED'] },
            data: { path: ['eventId'], equals: b.eventId },
          },
        }))
      );
    if (b.kind === 'REVERSE') fresh();
    row = await draft(c, b);
  } else if (action === 'EXPORT') {
    fresh();
    row = { report: await report(c, b, !!b.taxOnly) };
  } else row = await decide(c, { ...b, action });
  await tx.financeAudit.create({
    data: {
      ...base,
      kind: action,
      subject: row.id || action,
      data: { evidence: b.evidence || '', decision: b.approve ?? null },
    },
  });
  return { id: row.id, count: row.count, report: row.report };
}
