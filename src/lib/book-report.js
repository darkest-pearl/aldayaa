import { blocked } from './module-policy';
import { ensure, nextDay } from './work-time';
import { ratio } from './book-core';
import { allowed, sourceModule } from './book-posting';
import { historical, historicalCases } from './book-history';

const kindsFor = (c) => Object.keys(sourceModule).filter((k) => allowed(c, k));
const total = (rows, key) => rows.reduce((n, x) => n + BigInt(x[key]), 0n);
const page = (number) => ({ take: 26, skip: number * 25 });
const ordered = [{ createdAt: 'desc' }, { id: 'desc' }];
const trim = (rows) => rows.slice(0, 25);
export async function checks(c, p) {
  const { tx, restaurantId: r } = c,
    { fromDay: a, thruDay: b } = p;
  const [counts] = await tx.$queryRaw`SELECT
 (SELECT count(*)::int FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.day<=${b}
 AND NOT EXISTS(SELECT FROM "BookJournal" j WHERE j."restaurantId"=${r} AND j."eventId"=e.id AND j.state='POSTED' AND j.day<=${b})
 AND NOT EXISTS(SELECT FROM "BookRule" x WHERE x."restaurantId"=${r} AND x.kind='RESOLVE' AND x.state='APPROVED' AND x.data->>'eventId'=e.id)) AS unposted,
 (SELECT count(*)::int FROM "BookJournal" WHERE "restaurantId"=${r} AND day<=${b} AND state IN ('DRAFT','REVIEW')) AS drafts,
 (SELECT count(*)::int FROM "BookRule" WHERE "restaurantId"=${r} AND state='PENDING' AND effective<=${b}) AS policies,
 (SELECT count(*)::int FROM "WorkforceRequest" WHERE "restaurantId"=${r} AND day<=${b} AND state='PENDING' AND kind IN ('BONUS','DEDUCTION','CREDIT','DEBIT','OFF_CREDIT','OFF_DEBIT','OFF_COMPENSATION')) AS adjustments,
 (SELECT count(*)::int FROM "BankRow" s WHERE s."restaurantId"=${r} AND s.day<=${b} AND NOT EXISTS(SELECT FROM "BankMatch" m WHERE m."restaurantId"=${r} AND m."bankId"=s.id AND m.state='APPROVED')) AS bank,
 (SELECT count(*)::int FROM "BookJournal" j WHERE j."restaurantId"=${r} AND j.day<=${b} AND j.state='POSTED'
 AND EXISTS(SELECT FROM "BookLine" l JOIN "BookAccount" x ON x.id=l."accountId" AND x."restaurantId"=${r} WHERE l."restaurantId"=${r} AND l."journalId"=j.id AND x.code='102')
 AND NOT EXISTS(SELECT FROM "BankMatch" m WHERE m."restaurantId"=${r} AND m."journalId"=j.id AND m.state='APPROVED')) AS unmatched,
 (SELECT count(*)::int FROM "ServiceEvent" s WHERE s."restaurantId"=${r} AND s.kind='LATE' AND (s."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${p.zone})::date<=${b}::date AND NOT EXISTS(SELECT FROM "ServiceEvent" e WHERE e."restaurantId"=${r} AND e."requestId"=s.id)) AS late,
 (SELECT count(*)::int FROM "CashShift" WHERE "restaurantId"=${r} AND state<>'APPROVED' AND ("openedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${p.zone})::date<=${b}::date) AS drawers,
 (SELECT count(*)::int FROM "BookJournal" j WHERE j."restaurantId"=${r} AND j.day<=${b} AND j.state='POSTED' AND j.kind='COLLECT' AND j.snapshot#>>'{meta,method}'='EXTERNAL_TERMINAL' AND
 (j.snapshot#>>'{meta,amount}')::numeric<>coalesce((SELECT sum((s.snapshot#>>'{meta,amount}')::numeric) FROM "BookJournal" s WHERE s."restaurantId"=${r} AND s."linkId"=j.id AND s.kind IN ('TERMINAL','REVERSAL') AND s.state='POSTED' AND s.day<=${b}),0)) AS terminal,
 (SELECT count(*)::int FROM (SELECT j.id FROM "BookJournal" j LEFT JOIN "BookLine" l ON l."restaurantId"=${r} AND j.id=l."journalId" WHERE j."restaurantId"=${r} AND j.day BETWEEN ${a} AND ${b} AND j.state='POSTED' GROUP BY j.id HAVING sum(l.debit)<>sum(l.credit) OR count(l.id)<2) x) AS unbalanced`;
  counts.customerMissing=(await tx.$queryRaw`SELECT count(*)::int n FROM "FiscalRecord" f WHERE f."restaurantId"=${r} AND state='APPROVED' AND left(kind,3)='AR_' AND day<=${b} AND NOT EXISTS(SELECT FROM "BookJournal" j WHERE j."restaurantId"=${r} AND j."sourceKey"=f.kind||':'||f.id AND j.state='POSTED' AND j.day<=${b})`)[0].n;
  return counts;
}
export async function board(c, q) {
  const { tx, restaurantId, actorId, book, has, zone, today } = c;
  const base = { restaurantId },
    kinds = kindsFor(c);
  const data = { today, zone, active: !!book };
  if (q.view === 'REPORT' || q.view === 'TAX') return { ...data, ...(await report(c, q, q.view === 'TAX')) };
  if (!has('FINANCE_PREPARE') && !has('FINANCE_APPROVE')) throw blocked();
  if (q.view === 'HISTORY')
    return {
      ...data,
      ...(await historicalCases(tx, restaurantId, c.modules, c.pay, q.page)),
      history: await historical(tx, restaurantId, c.modules, c.pay),
    };
  if (q.view === 'BANK') {
    // Bank evidence linked to restricted journals inherits their scope.
    const rows = await tx.$queryRaw`SELECT r.* FROM "BankRow" r WHERE r."restaurantId"=${restaurantId}
    AND NOT EXISTS (SELECT FROM "BankMatch" m JOIN "BookJournal" j ON j."restaurantId"=m."restaurantId" AND j.id=m."journalId"
    WHERE m."restaurantId"=r."restaurantId" AND m."bankId"=r.id AND m.state<>'REJECTED' AND NOT(j.kind=ANY(${kinds}::text[])))
    ORDER BY r."createdAt" DESC,r.id DESC LIMIT 26 OFFSET ${q.page * 25}`;
    const matches = await tx.bankMatch.findMany({
      where: { restaurantId, bankId: { in: rows.map((x) => x.id) }, state: { not: 'REJECTED' } },
    });
    const candidates =
      await tx.$queryRaw`SELECT j.id,j.reference,j.currency,j.kind,j.day,sum(l.debit-l.credit)::text AS amount FROM "BookJournal" j JOIN "BookLine" l ON l."journalId"=j.id AND l."restaurantId"=${restaurantId} JOIN "BookAccount" a ON a.id=l."accountId" AND a."restaurantId"=${restaurantId} AND a.code='102'
 WHERE j."restaurantId"=${restaurantId} AND j.state='POSTED' AND j.kind=ANY(${kinds}::text[]) AND NOT EXISTS (SELECT 1 FROM "BankMatch" b WHERE b."restaurantId"=${restaurantId} AND b."journalId"=j.id AND b.state<>'REJECTED') GROUP BY j.id ORDER BY j.day,j.id LIMIT 101 OFFSET ${q.page * 100}`;
    return {
      ...data,
      more: rows.length > 25 || candidates.length > 100,
      candidates: candidates.slice(0, 100),
      rows: trim(rows).map((x) => {
        const match = matches.find((m) => m.bankId === x.id);
        return {
          ...x,
          match,
          canApprove: match && match.actorId !== actorId && match.state === 'PENDING',
          suggest: candidates.find((y) => String(x.amount) === y.amount && x.currency === y.currency)?.id,
        };
      }),
    };
  }
  const periods = await tx.bookPeriod.findMany({
    where: base,
    orderBy: [{ thruDay: 'desc' }, { id: 'desc' }],
    take: 24,
  });
  for (const p of periods) {
    p.mine = p.actorId === actorId;
    if (p.state !== 'CLOSED') p.checks = await checks(c, p);
  }
  const accounts = await tx.bookAccount.findMany({ where: base, orderBy: { code: 'asc' }, take: 500 });
  const pending = await tx.bookRule.findMany({
    where: { restaurantId, state: 'PENDING', ...(c.tax ? {} : { kind: { not: 'TAX' } }) },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: 50,
  });
  const rules = await tx.bookRule.findMany({
    where: {
      restaurantId,
      state: { not: 'PENDING' },
      kind: { in: c.tax ? ['BOOK', 'RESOLVE', 'TAX'] : ['BOOK', 'RESOLVE'] },
    },
    orderBy: ordered,
    take: 50,
  });
  const events =
    await tx.$queryRaw`SELECT e.* FROM "BookEvent" e WHERE e."restaurantId"=${restaurantId} AND kind=ANY(${kinds}::text[]) AND NOT EXISTS(SELECT FROM "BookJournal" j WHERE j."restaurantId"=${restaurantId} AND j."eventId"=e.id AND j.state<>'REJECTED') AND NOT EXISTS(SELECT FROM "BookRule" r WHERE r."restaurantId"=${restaurantId} AND r.kind='RESOLVE' AND r.state IN ('APPROVED','PENDING') AND r.data->>'eventId'=e.id) ORDER BY e.seq LIMIT 26 OFFSET ${q.page * 25}`;
  const journals = await tx.bookJournal.findMany({
    where: {
      restaurantId,
      kind: { in: kinds },
      state: q.all ? { in: ['POSTED', 'REJECTED'] } : { in: ['DRAFT', 'REVIEW'] },
    },
    orderBy: ordered,
    ...page(q.page),
  });
  const menuIds =
    c.tax && c.modules.has('MENU')
      ? await tx.menuItem.findMany({
          where: { restaurantId },
          select: { id: true, name: true },
          orderBy: { id: 'asc' },
          ...page(q.page),
        })
      : [];
  return {
    ...data,
    periods,
    menuIds: trim(menuIds),
    accounts,
    rules: [...pending, ...rules]
      .filter((x) => x.kind !== 'RESOLVE' || kinds.includes(x.data.sourceKind))
      .map((x) => ({ ...x, mine: x.actorId === actorId })),
    events: trim(events).map((e) => ({ ...e, data: c.tax ? e.data : { ...e.data, tax: undefined } })),
    journals: trim(journals).map((x) => ({
      ...x,
      mine: x.actorId === actorId,
      snapshot: { ...x.snapshot, meta: { ...x.snapshot.meta, ...(!c.tax && { tax: undefined }) } },
    })),
    more: menuIds.length > 25 || events.length > 25 || journals.length > 25,
  };
}

async function taxes(c, from, to, currency, index) {
  c.only('TAX_ADMIN');
  const { tx, restaurantId: r } = c;
  const kinds = kindsFor(c).filter((k) =>
    ['SALE', 'ACKNOWLEDGE','AR_BILL','AR_CREDIT', 'INVOICE', 'VOID_INVOICE', 'SUPPLIER_CREDIT'].includes(k)
  );
  const rows =
    await tx.$queryRaw`SELECT coalesce(part->>'category',CASE WHEN kind IN ('INVOICE','VOID_INVOICE','SUPPLIER_CREDIT') THEN 'SUPPLIER' ELSE 'UNCLASSIFIED' END) AS category,
 sum(CASE WHEN kind IN ('SALE','AR_BILL') THEN (part->>'base')::numeric ELSE 0 END)::text AS base,
 sum(CASE WHEN kind IN ('SALE','AR_BILL') THEN (part->>'tax')::numeric ELSE 0 END)::text AS output,
 sum(CASE WHEN kind IN ('ACKNOWLEDGE','AR_CREDIT') THEN (coalesce(part->>'tax',snapshot#>>'{meta,creditTax}'))::numeric ELSE 0 END)::text AS credits,
 sum(CASE WHEN kind IN ('ACKNOWLEDGE','AR_CREDIT') THEN (part->>'base')::numeric ELSE 0 END)::text AS returned,
 sum(coalesce((snapshot#>>'{meta,inputTax}')::numeric,0))::text AS supplier,
 sum(CASE WHEN snapshot#>>'{meta,recover}'='true' THEN (snapshot#>>'{meta,inputTax}')::numeric ELSE 0 END)::text AS recoverable,count(*)::int AS records
 FROM "BookJournal" LEFT JOIN LATERAL jsonb_array_elements(coalesce(snapshot#>'{meta,tax,lines}',jsonb_build_array(snapshot#>'{meta,tax}'))) part ON true WHERE "restaurantId"=${r} AND state='POSTED' AND day BETWEEN ${from} AND ${to} AND currency=${currency} AND kind=ANY(${kinds}::text[]) GROUP BY 1 ORDER BY 1`;
  const docs = await tx.taxDocument.findMany({
    where: {
      journalId: { in: (await tx.bookJournal.findMany({where:{restaurantId:r,currency,state:'POSTED',day:{gte:from,lte:to},kind:{in:kinds}}, select:{id:true}})).map(j=>j.id) },
      restaurantId: r,
      day: { gte: from, lte: to },
      currency,
      kind: {
        in: [...(kinds.includes('SALE')||kinds.includes('AR_BILL') ? ['INVOICE'] : []), ...(kinds.includes('ACKNOWLEDGE')||kinds.includes('AR_CREDIT') ? ['CREDIT'] : [])],
      },
    },
    orderBy: ordered,
    ...page(index),
  });
  const history = await historical(tx, r, c.modules, false);
  return {
    history: {
      noTaxPolicy: history.noTaxPolicy,
      legacySales: history.legacySales,
      legacyInvoices: history.legacyInvoices,
    },
    categories: rows,
    documents: trim(docs),
    more: docs.length > 25,
  };
}
export async function report(c, { from, to, currency, page: index }, taxOnly) {
  ensure(
    from && to && currency && from <= to && Date.parse(to) - Date.parse(from) <= 365 * 86400000,
    'Check range'
  );
  if (taxOnly) return taxes(c, from, to, currency, index);
  c.only('FINANCE_REPORT');
  const { tx, restaurantId: r, modules } = c,
    kinds = kindsFor(c);
  const previous = nextDay(from, -1 - (Date.parse(to) - Date.parse(from)) / 86400000);
  const trial = await tx.$queryRaw`SELECT a.code,a.name,a.category,
 coalesce(sum(l.debit) FILTER (WHERE j.day>=${from}),0)::text debit,coalesce(sum(l.credit) FILTER (WHERE j.day>=${from}),0)::text credit,
 coalesce(sum(l.debit-l.credit) FILTER (WHERE j.day>=${previous} AND j.day<${from}),0)::text comparison,
 sum(l.debit-l.credit)::text AS balance
 FROM "BookJournal" j JOIN "BookLine" l ON l."journalId"=j.id AND l."restaurantId"=j."restaurantId"
 JOIN "BookAccount" a ON a.id=l."accountId" AND a."restaurantId"=j."restaurantId"
 WHERE j."restaurantId"=${r} AND j.kind=ANY(${kinds}::text[]) AND j.state='POSTED' AND j.day<=${to} AND j.currency=${currency} GROUP BY 1,2,3 ORDER BY 1`;
  const balances = {};
  for (const k of ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COST', 'EXPENSE'])
    balances[k] = String(
      total(
        trial.filter((x) => x.category === k),
        'balance'
      )
    );
  balances.earnings = String(-BigInt(balances.REVENUE) - BigInt(balances.COST) - BigInt(balances.EXPENSE));
  const trends =
    await tx.$queryRaw`SELECT j.day,sum(CASE WHEN a.category='REVENUE' THEN l.credit-l.debit ELSE 0 END)::text revenue,
 sum(CASE WHEN a.category IN ('REVENUE','COST','EXPENSE') THEN l.credit-l.debit ELSE 0 END)::text profit,
 count(DISTINCT j.id) FILTER (WHERE j.kind='SALE')::int orders
 FROM "BookJournal" j JOIN "BookLine" l ON l."journalId"=j.id AND l."restaurantId"=j."restaurantId" JOIN "BookAccount" a ON a.id=l."accountId" AND a."restaurantId"=j."restaurantId"
 WHERE j."restaurantId"=${r} AND j.state='POSTED' AND j.day BETWEEN ${from} AND ${to} AND j.currency=${currency} AND j.kind=ANY(${kinds}::text[]) GROUP BY 1 ORDER BY 1`;
  function metrics(prior) {
    const add = (fn) =>
      trial
        .filter(fn)
        .reduce((n, x) => n + (prior ? BigInt(x.comparison) : BigInt(x.debit) - BigInt(x.credit)), 0n);
    const revenue = -add((x) => x.category === 'REVENUE'),
      cost = add((x) => x.category === 'COST'),
      expenses = add((x) => x.category === 'EXPENSE'),
      labor = add((x) => ['600', '601', '602', '603'].includes(x.code)),
      profit = revenue - cost - expenses;
    return {
      revenue: String(revenue),
      ingredients: String(add((x) => x.code === '500')),
      waste: String(add((x) => x.code === '501')),
      gross: String(revenue - cost),
      labor: c.pay ? String(labor) : null,
      rent: String(add((x) => x.code === '610')),
      expenses: String(expenses),
      profit: String(profit),
      marginBps: ratio(profit, revenue),
      laborBps: c.pay ? ratio(labor, revenue) : null,
      cashFlow: String(add((x) => ['100', '101', '102'].includes(x.code))),
    };
  }
  const result = {
    restricted: kinds.length < Object.keys(sourceModule).length,
    trial,
    balances,
    trends,
    current: metrics(false),
    prior: metrics(true),
    average: ratio(total(trends, 'revenue'), total(trends, 'orders'), 1n),
    previous,
    checks: await checks(c, { fromDay: from, thruDay: to, zone: c.zone }),
  };
  const ledger = await tx.bookJournal.findMany({
    where: { restaurantId: r, state: 'POSTED', currency, day: { gte: from, lte: to }, kind: { in: kinds } },
    orderBy: [{ day: 'desc' }, { id: 'desc' }],
    ...page(index),
  });
  result.ledger = trim(ledger).map((x) => ({
    id: x.id,
    kind: x.kind,
    reference: x.reference,
    source: x.sourceKey,
    day: x.day,
    description: x.description,
    lines: x.snapshot.lines,
  }));
  result.aging =
    await tx.$queryRaw`WITH due AS (SELECT j.kind,j.id,coalesce((j.snapshot#>>'{meta,due}')::date,j.day::date) AS due,
 (j.snapshot#>>'{meta,amount}')::numeric-coalesce(sum(CASE WHEN x.kind='REVERSAL' THEN -1 ELSE 1 END*(x.snapshot#>>'{meta,amount}')::numeric),0) AS amount
 FROM "BookJournal" j LEFT JOIN "BookJournal" x ON x."restaurantId"=j."restaurantId" AND x.state='POSTED' AND x.day<=${to} AND ((j.kind='SALE' AND x.snapshot#>>'{meta,orderId}'=j.snapshot#>>'{meta,orderId}' AND x.kind IN ('COLLECT','REVERSAL')) OR (j.kind='INVOICE' AND x."linkId"=j.id AND x.kind IN ('VENDOR_PAYMENT','SUPPLIER_CREDIT') AND NOT EXISTS (SELECT FROM "BookJournal" v WHERE v."restaurantId"=j."restaurantId" AND v."linkId"=x.id AND v.kind='VOID_PAYMENT' AND v.state='POSTED' AND v.day<=${to})))
 WHERE j."restaurantId"=${r} AND j.day<=${to} AND j.currency=${currency} AND j.state='POSTED' AND j.kind=ANY(${kinds}::text[]) AND j.kind IN ('SALE','INVOICE') AND NOT EXISTS(SELECT FROM "BookJournal" v WHERE v."restaurantId"=j."restaurantId" AND v."linkId"=j.id AND v.kind='VOID_INVOICE' AND v.state='POSTED' AND v.day<=${to}) GROUP BY j.id)
 SELECT kind,CASE WHEN ${to}::date-due<=0 THEN 'CURRENT' WHEN ${to}::date-due<=30 THEN '1-30' WHEN ${to}::date-due<=60 THEN '31-60' ELSE '61+' END bucket,sum(amount)::text amount FROM due WHERE amount<>0 GROUP BY 1,2 ORDER BY 1,2`;
  if(kinds.includes('AR_BILL'))result.aging.push(...await tx.$queryRaw`SELECT kind,CASE WHEN ${to}::date-due::date<=0 THEN 'CURRENT' WHEN ${to}::date-due::date<=30 THEN '1-30' WHEN ${to}::date-due::date<=60 THEN '31-60' ELSE '61+' END bucket,sum(outstanding)::text amount FROM fiscal_balances(${r},${to},${currency}) WHERE kind='AR_BILL' AND outstanding>0 GROUP BY 1,2 ORDER BY 1,2`);
  if (modules.has('INSIGHTS')) await analytics(c, result, from, to, currency, index, kinds);
  result.more = !!result.more || ledger.length > 25 || result.menu?.length > 25;
  if (result.menu) result.menu = trim(result.menu);
  return result;
}

async function analytics(c, result, from, to, currency, index, kinds) {
  const { restaurantId: r, tx, modules } = c;
  if (kinds.includes('SALE')) {
    result.channels = await tx.$queryRaw`SELECT j.snapshot#>>'{meta,channel}' AS channel,count(*)::int AS orders,
 sum((j.snapshot#>>'{meta,amount}')::numeric-coalesce((j.snapshot#>>'{meta,tax,tax}')::numeric,0))::text revenue
 FROM "BookJournal" j WHERE j."restaurantId"=${r} AND j.state='POSTED' AND j.currency=${currency} AND j.kind='SALE' AND j.day BETWEEN ${from} AND ${to} GROUP BY 1 ORDER BY 1`;
    if (modules.has('KITCHEN_QUEUE'))
      result.kitchen =
        await tx.$queryRaw`SELECT count(*)::int orders,round(avg(extract(epoch FROM ((e.data->>'ready')::timestamp-(e.data->>'start')::timestamp))))::int seconds
 FROM "BookJournal" j JOIN "BookEvent" e ON e."restaurantId"=j."restaurantId" AND e.id=j."eventId"
 WHERE j."restaurantId"=${r} AND j.state='POSTED' AND j.currency=${currency} AND j.kind='SALE' AND j.day BETWEEN ${from} AND ${to} AND e.data->>'start' IS NOT NULL AND e.data->>'ready' IS NOT NULL`;
    if (kinds.includes('STOCK') && modules.has('RECIPE_CONSUMPTION')) {
      result.menu = await tx.$queryRaw`WITH sales AS (
 SELECT snapshot#>>'{meta,orderId}' oid,(snapshot#>>'{meta,amount}')::numeric-coalesce((snapshot#>>'{meta,tax,tax}')::numeric,0) net
 FROM "BookJournal" WHERE "restaurantId"=${r} AND state='POSTED' AND currency=${currency} AND kind='SALE' AND day BETWEEN ${from} AND ${to}
 ),cost AS (
 SELECT snapshot#>>'{meta,orderId}' oid,-sum((snapshot#>>'{meta,stock,change}')::numeric) amount FROM "BookJournal"
 WHERE "restaurantId"=${r} AND state='POSTED' AND currency=${currency} AND kind='STOCK' AND day<=${to} AND snapshot#>>'{meta,operation}' IN ('CONSUME','REUSE') GROUP BY 1
 ),items AS (SELECT i.name,i.quantity,s.net,k.amount,(i."taxSnapshot"->>'base')::numeric AS linebase,i."unitMinor"*i.quantity/nullif(sum(i."unitMinor"*i.quantity) OVER(PARTITION BY s.oid),0) weight FROM sales s JOIN "OrderItem" i ON i."orderId"=s.oid AND i."restaurantId"=${r} LEFT JOIN cost k USING(oid))
 SELECT name,sum(quantity)::int units,round(sum(coalesce(linebase,weight*net)))::text sales,CASE WHEN bool_and(amount IS NOT NULL AND weight IS NOT NULL) THEN round(sum(coalesce(linebase,weight*net)-weight*amount))::text END contribution FROM items GROUP BY name ORDER BY sum(quantity) DESC,name LIMIT 26 OFFSET ${index * 25}`;
    }
  }
  if (kinds.includes('INVOICE'))
    result.procurement =
      await tx.$queryRaw`SELECT left(day,7) AS month,sum(CASE WHEN kind='INVOICE' THEN 1 ELSE -1 END*(snapshot#>>'{meta,amount}')::numeric)::text AS purchases FROM "BookJournal"
 WHERE "restaurantId"=${r} AND state='POSTED' AND currency=${currency} AND kind IN ('INVOICE','VOID_INVOICE','SUPPLIER_CREDIT') AND day BETWEEN ${from} AND ${to} GROUP BY 1 ORDER BY 1`;
  if (modules.has('RESERVATIONS'))
    result.reservations =
      await tx.$queryRaw`SELECT status,count(*)::int bookings,sum(guests)::text guests,sum(guests::bigint*"durationMinutes")::text AS "guestMinutes" FROM "Reservation" WHERE "restaurantId"=${r} AND date>=${from}::date AND date<${to}::date+1 GROUP BY 1 ORDER BY 1`;
  if (c.pay) {
    const time = modules.has('ATTENDANCE');
    result.departments =
      await tx.$queryRaw`SELECT j.snapshot#>>'{meta,month}' AS month,j.snapshot#>>'{meta,department}' AS department,
 sum(x.gross)::text labor,sum(x.extra)::text overtime,
 CASE WHEN ${time} AND count(t.id)>=3 THEN round(sum((t.snapshot#>>'{totals,scheduled}')::numeric)/3600,2)::text END scheduled,
 CASE WHEN ${time} AND count(t.id)>=3 THEN round(sum(t.payable+t.overtime)/3600.0,2)::text END approved
 FROM "BookJournal" j LEFT JOIN "Timesheet" t ON ${time} AND t."restaurantId"=j."restaurantId" AND t.id=j.snapshot#>>'{meta,sheet,id}'
 CROSS JOIN LATERAL (SELECT sum(l.debit-l.credit) AS gross,coalesce(sum(l.debit-l.credit) FILTER (WHERE a.code='602'),0) AS extra FROM "BookLine" l JOIN "BookAccount" a ON a."restaurantId"=l."restaurantId" AND a.id=l."accountId" WHERE l."restaurantId"=j."restaurantId" AND l."journalId"=j.id AND a.category='EXPENSE') x
 WHERE j."restaurantId"=${r} AND j.state='POSTED' AND j.currency=${currency} AND j.kind='PAY' AND j.day BETWEEN ${from} AND ${to} GROUP BY 1,2 HAVING count(*)>=3 ORDER BY 1,2 LIMIT 26 OFFSET ${index * 25}`;
    result.more = result.departments.length > 25;
    result.departments = trim(result.departments);
  }
}
