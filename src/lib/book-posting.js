import {arKinds,fiscalJournal} from './fiscal.js';
import { creditLines } from './order-tax.js';
import { allocateInvoice } from './receipt-allocation.js';
import { isDeepStrictEqual } from 'node:util';
import { minor } from './money.js';
import { chart, posting, valuation, payKinds } from './book-core.js';
import { ensure } from './work-time.js';
import { round } from './pay-engine.js';
import { blocked } from './module-policy.js';

export const sourceModule = {
  ...Object.fromEntries(arKinds.map(k=>[k,'TAX_REPORTS'])),
  SALE: 'ONLINE_ORDERING',
  COLLECT: 'ONLINE_ORDERING',
  FLOAT: 'CASH_RECONCILIATION',
  CLOSE_DRAWER: 'CASH_RECONCILIATION',
  IN: 'CASH_RECONCILIATION',
  OUT: 'CASH_RECONCILIATION',
  REVERSAL: 'CASH_RECONCILIATION',
  ACKNOWLEDGE: 'CASH_RECONCILIATION',
  STOCK: 'INVENTORY',
  INVOICE: 'INVOICE_TRACKING',
  SUPPLIER_CREDIT: 'INVOICE_TRACKING',
  VENDOR_PAYMENT: 'INVOICE_TRACKING',
  VOID_PAYMENT: 'INVOICE_TRACKING',
  VOID_INVOICE: 'INVOICE_TRACKING',
  PAY: 'PAYROLL',
  PAY_SETTLED: 'PAYROLL',
  OFF: 'PAYROLL',
  OFF_SETTLED: 'PAYROLL',
  EXPENSE: 'WEBSITE',
  EXPENSE_PAID: 'WEBSITE',
  OPENING: 'WEBSITE',
  MANUAL: 'WEBSITE',
  REVERSE: 'WEBSITE',
  TERMINAL: 'ONLINE_ORDERING',
  CUSTOMER_RETURN: 'CASH_RECONCILIATION',
};
export function allowed(c, kind) {
  return c.modules.has(sourceModule[kind]) && (!payKinds.includes(kind) || c.pay);
}
const json = (x) => JSON.parse(JSON.stringify(x));
const big = (n) => {
  ensure(n != null && /^-?\d+$/.test(String(n)), 'Missing amount');
  return BigInt(String(n));
};
const sum = (a, key) => a.reduce((n, row) => n + big(row.snapshot.meta[key] ?? 0), 0n);
export async function prepare(c, b) {
  const { tx, restaurantId, book } = c;
  const period = await tx.bookPeriod.findFirstOrThrow({ where: { id: b.periodId, restaurantId } });
  ensure(
    period.state === 'OPEN' && period.fromDay <= b.day && period.thruDay >= b.day && b.day <= c.today,
    'Period is not open'
  );
  const event = b.eventId ? await tx.bookEvent.findFirstOrThrow({ where: { restaurantId, id: b.eventId } }) : null;
  ensure((b.kind === 'SOURCE') === !!event);
  const kind = event?.kind || b.kind,
    d = event?.data || {},
    currency = event?.currency || b.currency;
  if (!allowed(c, kind)) throw blocked();
  if (payKinds.includes(kind) && !c.payRole(c.posting ? 'PAY_APPROVE' : 'PAY_PREPARE')) throw blocked();
  ensure(currency && (!b.currency || currency === b.currency), 'Currency mismatch');
  if (event) ensure(event.day === b.day || (period.adjustment && event.day <= b.day), 'Check accounting day');
  if (period.adjustment)
    ensure(event || ['REVERSE', 'MANUAL', 'CUSTOMER_RETURN'].includes(kind), 'Adjustment only');
  if (['REVERSE', 'TERMINAL', 'CUSTOMER_RETURN', 'EXPENSE_PAID'].includes(kind)) ensure(b.linkId);
  if (kind === 'EXPENSE') ensure(b.code);
  const sourceKey = event ? kind + ':' + event.recordId : kind + ':' + b.reference;
  const meta = {
    record: event?.recordId,
    orderId: d.orderId,
    shiftId: d.shiftId,
    channel: d.channel,
    department: d.department,
    month: d.month,
  };
  const raw = [],
    line = (code, value) => raw.push([code, value]),
    pair = (debit, credit, amount) => {
      line(debit, amount);
      line(credit, -amount);
    };
  const cash = d.method === 'CASH' ? (d.shiftId ? '101' : '100') : '103';
  const money = (x, positive = true) => minor(x, currency, positive);
  const posted = { restaurantId, state: 'POSTED' };
  const link = async (filter) => {
    const row = await tx.bookJournal.findFirst({ where: { ...posted, ...filter } });
    ensure(row && row.currency === currency && row.day <= b.day, 'Post original first');
    if (!allowed(c, row.kind)) throw blocked();
    return row;
  };
  const related = (id, k) =>
    tx.bookJournal.findMany({ where: { ...posted, linkId: id, kind: k }, select: { id: true, snapshot: true } });
  let original;
  if(arKinds.includes(kind)){
    const result=await fiscalJournal(c,b);
    raw.push(...result.raw);
    Object.assign(meta,result.meta);
  }else if (kind === 'SALE') {
    const total = big(d.amount);
    const tax = d.tax ? big(d.tax.tax) : 0n;
    if (d.tax) {
      // Existing policy is binding even when reporting access lapses.
      ensure(d.tax.currency === currency && big(d.tax.total) === total && total === big(d.tax.base) + tax);
    }
    line('110', total);
    line('400', tax - total);
    line('220', -tax);
    Object.assign(meta, { amount: String(total), tax: d.tax, reference: d.reference });
  } else if (kind === 'COLLECT') {
    original = await link({ sourceKey: 'SALE:' + d.orderId });
    pair(cash, '110', big(d.amount));
    Object.assign(meta, { method: d.method, amount: d.amount });
  } else if (['IN', 'OUT', 'FLOAT'].includes(kind)) {
    const n = big(d.opening ?? d.amount);
    pair('101', kind === 'FLOAT' ? '100' : '301', kind === 'OUT' ? -n : n);
  } else if (kind === 'CLOSE_DRAWER') {
    const counted = big(d.counted),
      difference = counted - big(d.expected);
    pair('101', '621', difference);
    pair('100', '101', counted);
    meta.variance = String(difference);
  } else if (kind === 'REVERSAL' || kind === 'ACKNOWLEDGE') {
    original = await link({ sourceKey: 'COLLECT:' + d.original });
    ensure(original.snapshot.meta.orderId === d.orderId && original.snapshot.meta.method === d.method);
    const prior = await related(original.id, { in: ['REVERSAL', 'ACKNOWLEDGE'] });
    const amount = big(d.amount);
    ensure(sum(prior, 'amount') + amount <= big(original.snapshot.meta.amount), 'Exceeds collection');
    meta.amount = d.amount;
    if (kind === 'REVERSAL') {
      ensure(
        !(await tx.bookJournal.findFirst({ where: { ...posted, kind: 'TERMINAL', linkId: original.id } })),
        'Settlement exists'
      );
      pair('110', cash, amount);
    } else {
      const sale = await link({ sourceKey: 'SALE:' + d.orderId });
      const amounts = sale.snapshot.meta;
      const prev = await tx.bookJournal.findMany({
        where: { ...posted, kind: 'ACKNOWLEDGE', snapshot: { path: ['meta', 'orderId'], equals: d.orderId } },
        select: { snapshot: true },
      });
      const cumul = sum(prev, 'amount') + amount;
      ensure(cumul <= big(amounts.amount), 'Exceeds sale');
      const totalTax = big(amounts.tax?.tax || 0);

      const lines = amounts.tax?.lines ? creditLines(amounts.tax, cumul - amount, cumul) : null;
      const tax = lines
        ? lines.reduce((n, x) => n + big(x.tax), 0n)
        : round(totalTax * cumul, big(amounts.amount), amounts.tax?.rounding || 'DOWN') - sum(prev, 'creditTax');
      line('401', amount - tax);
      line('220', tax);
      line('203', -amount);
      meta.creditTax = String(tax);
      if (amounts.tax)
        meta.tax = {
          ...amounts.tax,
          ...(lines && { lines }),
          original: d.amount,
          base: String(amount - tax),
          tax: String(tax),
          total: d.amount,
          sale: sale.id,
        };
    }
  } else if (kind === 'STOCK') {
    if (d.operation === 'RECEIPT' && !c.modules.has('SUPPLIER_REQUESTS')) throw blocked();
    if (['CONSUME', 'REUSE'].includes(d.operation) && !c.modules.has('RECIPE_CONSUMPTION')) throw blocked();
    const earlier =
      await tx.$queryRaw`SELECT 1 FROM "BookEvent" e WHERE e."restaurantId"=${restaurantId} AND e.kind='STOCK' AND e.seq<${event.seq} AND e.data->>'item'=${d.item}
 AND NOT EXISTS(SELECT 1 FROM "BookJournal" j WHERE j."restaurantId"=e."restaurantId" AND j."eventId"=e.id AND j.state='POSTED')
 AND NOT EXISTS(SELECT 1 FROM "BookRule" r WHERE r."restaurantId"=e."restaurantId" AND r.kind='RESOLVE' AND r.state='APPROVED' AND r.data->>'eventId'=e.id) LIMIT 1`;
    ensure(!earlier.length, 'Post earlier stock first');
    const previous = await tx.stockValue.findFirst({
      where: { restaurantId, itemId: d.item },
      orderBy: { seq: 'desc' },
    });
    ensure(!previous || previous.currency === currency, 'Currency mismatch');
    const opening = b.opening != null ? money(b.opening) : undefined;
    let unit = d.operation === 'RECEIPT' ? d.unit : b.unit ? money(b.unit) : null;
    let restored;
    if (d.operation === 'REUSE') {
      const related = await tx.bookJournal.findMany({
        where: {
          ...posted,
          kind: 'STOCK',
          currency,
          AND: [
            { snapshot: { path: ['meta', 'orderId'], equals: d.orderId } },
            { snapshot: { path: ['meta', 'stock', 'itemId'], equals: d.item } },
          ],
        },
        select: { snapshot: true },
      });
      const used = related.find((x) => x.snapshot.meta.operation === 'CONSUME')?.snapshot.meta;
      ensure(used, 'Missing original cost');
      const returned = related.filter((x) => x.snapshot.meta.operation === 'REUSE');
      const quantity = sum(returned, 'quantity') + big(d.quantity);
      ensure(quantity <= big(used.quantity), 'Excess return');
      restored =
        round(-big(used.stock.change) * quantity, big(used.quantity), book.data.rounding) -
        returned.reduce((n, x) => n + big(x.snapshot.meta.stock.change), 0n);
      unit = null;
    }
    const stock = valuation(d, previous, opening, unit, book.data.rounding, restored);
    if (!previous && big(stock.prior)) pair('120', '300', big(stock.prior));
    const change = big(stock.change);
    pair(
      '120',
      d.operation === 'RECEIPT' ? '201' : ['CONSUME', 'REUSE'].includes(d.operation) ? '500' : '501',
      change
    );
    Object.assign(meta, {
      stock: { ...stock, itemId: d.item, currency },
      priorId: previous?.id,
      request: d.request,
      quantity: d.quantity,
      uom: d.uom,
      operation: d.operation,
      unit: unit == null ? null : String(unit),
    });
  } else if (kind === 'INVOICE') {
    const amount = money(d.amount),
      tax = money(d.tax, false),
      subtotal = money(d.subtotal);
    ensure(amount === subtotal + tax && d.request, 'Invoice matching required');
    const { allocations, cleared } = await allocateInvoice(tx, restaurantId, d, currency, book.data.rounding);
    const variance = subtotal - cleared;
    ensure(!variance || b.exception, 'Explain matching variance');
    if (b.recover && !c.tax) throw blocked();
    line('201', cleared);
    line('502', variance);
    line(b.recover ? '130' : '131', tax);
    line('200', -amount);
    Object.assign(meta, {
      request: d.request,
      amount: String(amount),
      supplier: d.supplier,
      due: d.due?.slice(0, 10),
      variance: String(variance),
      allocations,
      inputTax: String(tax),
      recover: !!b.recover,
      receipts: [...new Set(allocations.map((x) => x.receipt))],
    });
  } else if (kind === 'SUPPLIER_CREDIT') {
    ensure(b.linkId && b.exception, 'Reference supplier credit evidence');
    original = await link({ id: b.linkId, kind: 'INVOICE' });
    const prior = await related(original.id, { in: ['SUPPLIER_CREDIT', 'VENDOR_PAYMENT', 'VOID_INVOICE'] });
    const children = await tx.bookJournal.findMany({
      where: { ...posted, linkId: { in: prior.map((x) => x.id) }, kind: 'VOID_PAYMENT' },
      select: { linkId: true },
    });
    const active = prior.filter((x) => !children.some((v) => v.linkId === x.id));
    const amount = money(b.amount);
    const tax = money(b.fee || '0', false);
    if (tax && !c.tax) throw blocked();
    const invoiceId = original.snapshot.meta.record;
    ensure(invoiceId);
    const where = { id: invoiceId, restaurantId, status: 'RECORDED' };
    if (c.posting)
      ensure(
        (await tx.purchaseInvoice.updateMany({ where, data: { updatedAt: c.now } })).count === 1,
        'Invoice unavailable'
      );
    else ensure(await tx.purchaseInvoice.findFirst({ where, select: { id: true } }), 'Invoice unavailable');
    const payments = await tx.purchaseInvoicePayment.findMany({
      where: { restaurantId, purchaseInvoiceId: invoiceId, status: 'RECORDED' },
      select: { amount: true, currency: true },
      take: 1001,
    });
    ensure(payments.length <= 1000 && payments.every((x) => x.currency === currency), 'Review payments');
    const paid = payments.reduce((n, x) => n + money(x.amount), 0n);
    const gross = big(original.snapshot.meta.amount);
    const input = big(original.snapshot.meta.inputTax);
    const credits = active.filter((x) => x.snapshot.meta.credit);
    ensure(paid + amount + sum(credits, 'amount') <= gross, 'Check outstanding payments');
    ensure(
      sum(active, 'amount') + amount <= gross &&
        tax <= amount &&
        tax - sum(credits, 'inputTax') <= input &&
        amount - tax + sum(credits, 'amount') + sum(credits, 'inputTax') <= gross - input,
      'Check remaining credit'
    );
    line('200', amount);
    line('502', tax - amount);
    line(original.snapshot.meta.recover ? '130' : '131', -tax);
    Object.assign(meta, {
      credit: true,
      amount: String(amount),
      inputTax: String(-tax),
      recover: original.snapshot.meta.recover,
    });
  } else if (kind === 'VENDOR_PAYMENT' || kind === 'PAY_SETTLED' || kind === 'OFF_SETTLED') {
    const vendor = kind === 'VENDOR_PAYMENT',
      off = kind === 'OFF_SETTLED';
    original = await link({
      sourceKey: (vendor ? 'INVOICE:' : off ? 'OFF:' : 'PAY:') + (vendor ? d.invoice : d.original),
    });
    const amount = vendor ? money(d.amount) : big(d.amount);
    if (vendor)
      ensure(
        !(await tx.bookJournal.findFirst({ where: { ...posted, kind: 'VOID_INVOICE', linkId: original.id } })),
        'Voided invoice'
      );
    let payments = await related(original.id, vendor ? { in: [kind, 'SUPPLIER_CREDIT'] } : kind);
    if (vendor) {
      const voids = await tx.bookJournal.findMany({
        where: { ...posted, kind: 'VOID_PAYMENT', linkId: { in: payments.map((x) => x.id) } },
        select: { linkId: true },
      });
      const excluded = new Set(voids.map((v) => v.linkId));
      payments = payments.filter((p) => !excluded.has(p.id));
      ensure(
        ['CASH', 'BANK', 'TRANSFER', 'BANK_TRANSFER'].includes(d.method.toUpperCase()),
        'Verify payment method'
      );
    }
    ensure(sum(payments, 'amount') + amount <= big(original.snapshot.meta.amount), 'Excess settlement');
    const debit = d.operation === 'OFF_DEBIT';
    pair(
      debit ? '102' : vendor ? '200' : '210',
      debit ? '111' : vendor && d.method.toUpperCase() === 'CASH' ? '100' : '102',
      amount
    );
    meta.amount = String(amount);
  } else if (kind === 'PAY') {
    const p = d.pay;
    for (const [code, n] of [
      ['600', big(p.basic) - big(p.offset)],
      ['601', big(p.allowance)],
      ['602', big(p.extra)],
      ['603', big(p.bonus) + big(p.adjustment)],
      ['211', -big(p.deduction)],
      ['210', -big(p.net)],
    ])
      line(code, n);
    meta.amount = p.net;
    meta.sheet = d.sheet;
  } else if (kind === 'OFF') {
    const debit = d.operation === 'OFF_DEBIT';
    pair(debit ? '111' : '603', debit ? '603' : '210', big(d.amount));
    meta.amount = d.amount;
  } else if (['REVERSE', 'VOID_INVOICE', 'VOID_PAYMENT'].includes(kind)) {
    original = await link(
      kind === 'REVERSE'
        ? { id: b.linkId, kind: { in: ['EXPENSE', 'MANUAL', 'OPENING'] } }
        : { sourceKey: (kind === 'VOID_PAYMENT' ? 'VENDOR_PAYMENT:' : 'INVOICE:') + event.recordId }
    );
    if (kind === 'REVERSE')
      ensure(
        !(await tx.bookRule.findFirst({
          where: {
            restaurantId,
            kind: 'RESOLVE',
            state: { in: ['PENDING', 'APPROVED'] },
            data: { path: ['journalId'], equals: original.id },
          },
        })),
        'Referenced by reconciliation'
      );
    const children = await tx.bookJournal.findMany({
      where: { ...posted, linkId: original.id },
      select: { id: true, kind: true },
    });
    for (const child of children)
      ensure(
        child.kind === 'VENDOR_PAYMENT' &&
          (await tx.bookJournal.findFirst({ where: { ...posted, kind: 'VOID_PAYMENT', linkId: child.id } })),
        'Check settlements'
      );
    for (const l of original.snapshot.lines) line(l.code, big(l.credit) - big(l.debit));
    if (kind === 'VOID_INVOICE') {
      if (original.snapshot.meta.recover && !c.tax) throw blocked();
      // Procurement applies the void sign once, including in a later reporting month.
      meta.amount = original.snapshot.meta.amount;
      meta.inputTax = String(-big(original.snapshot.meta.inputTax));
      meta.recover = original.snapshot.meta.recover;
    }
  } else if (kind === 'EXPENSE') {
    const account = await tx.bookAccount.findFirstOrThrow({
      where: { restaurantId, code: b.code, category: 'EXPENSE', active: true },
    });
    ensure(!['600', '601', '602', '603', '620', '621', '622'].includes(account.code));
    const amount = money(b.amount);
    pair(b.code, '202', amount);
    meta.amount = String(amount);
  } else if (['TERMINAL', 'CUSTOMER_RETURN', 'EXPENSE_PAID'].includes(kind)) {
    const terminal = kind === 'TERMINAL';
    original = await link({
      id: b.linkId,
      kind: terminal ? 'COLLECT' : kind === 'CUSTOMER_RETURN' ? 'ACKNOWLEDGE' : 'EXPENSE',
    });
    const prior = await related(original.id, { in: [kind, 'REVERSAL', 'REVERSE'] });
    const amount = money(b.amount);
    ensure(
      !prior.some((x) => x.snapshot.meta.reversed) &&
        sum(prior, 'amount') + amount <= big(original.snapshot.meta.amount),
      'Excess settlement'
    );
    if (terminal) {
      ensure(original.snapshot.meta.method === 'EXTERNAL_TERMINAL');
      if (original.snapshot.meta.shiftId)
        ensure(
          await tx.cashShift.findFirst({
            where: { restaurantId, id: original.snapshot.meta.shiftId, state: 'APPROVED' },
          }),
          'Close drawer first'
        );
      const reversals = await tx.bookEvent.count({
        where: {
          restaurantId,
          kind: 'REVERSAL',
          data: { path: ['original'], equals: original.snapshot.meta.record },
        },
      });
      ensure(reversals === prior.filter((x) => x.snapshot.meta.record).length, 'Post reversals first');
      const fee = money(b.fee, false),
        net = money(b.net, false),
        variance = amount - net - fee;
      ensure(!variance || b.exception, 'Explain settlement variance');
      line('102', net);
      line('620', fee);
      line('622', variance);
      line('103', -amount);
      meta.variance = String(variance);
    } else pair(kind === 'CUSTOMER_RETURN' ? '203' : '202', '102', amount);
    meta.amount = String(amount);
  } else {
    ensure(['OPENING', 'MANUAL'].includes(kind) && b.lines?.length >= 2);
    for (const l of b.lines) {
      ensure(
        !chart.some(([code]) => code === l.code) || ['300', '301', '100', '102', '614'].includes(l.code),
        'Use source workflow'
      );
      line(l.code, money(l.amount) * (l.side === 'D' ? 1n : -1n));
    }
  }
  if(b.department){ensure(['MANUAL','EXPENSE'].includes(kind));meta.department=b.department;}
  if (kind === 'REVERSE') {meta.reversed = true;if(original.snapshot.meta.department)meta.department=original.snapshot.meta.department;}
  return json({
    currency,
    sourceKey,
    kind,
    linkId: original?.id,
    snapshot: { meta, lines: posting(raw, currency), input: b },
  });
}

export async function draft(c, b) {
  const data = await prepare(c, b);
  const { tx, base, restaurantId } = c;
  if (data.linkId && !b.linkId && b.kind !== 'SOURCE') throw blocked();
  const journal = await tx.bookJournal.create({
    data: {
      ...base,
      ...data,
      periodId: b.periodId,
      day: b.day,
      reference: b.reference,
      description: b.description,
      eventId: b.eventId,
      state: 'DRAFT',
    },
  });
  const accounts = await tx.bookAccount.findMany({
    where: { restaurantId, code: { in: data.snapshot.lines.map((l) => l.code) }, active: true },
  });
  await tx.bookLine.createMany({
    data: data.snapshot.lines.map(({ code, ...amounts }) => {
      const account = accounts.find((a) => a.code === code);
      ensure(account, 'Account required');
      return { ...amounts, restaurantId, journalId: journal.id, accountId: account.id };
    }),
  });
  return journal;
}
export async function decide(c, b) {
  const { tx, restaurantId, actorId, now } = c;
  const row = await tx.bookJournal.findFirstOrThrow({ where: { restaurantId, id: b.id } });
  const submit = b.action === 'SUBMIT',
    reject = b.action === 'REJECT';
  c.only(submit ? 'FINANCE_PREPARE' : 'FINANCE_APPROVE');
  if (payKinds.includes(row.kind) && !c.payRole(submit ? 'PAY_PREPARE' : 'PAY_APPROVE')) throw blocked();
  if (!allowed(c, row.kind) || submit !== (row.actorId === actorId)) throw blocked();
  ensure(
    submit ? row.state === 'DRAFT' : reject ? ['DRAFT', 'REVIEW'].includes(row.state) : row.state === 'REVIEW',
    'Stale journal'
  );
  if (!submit) c.fresh();
  if (!submit && !reject) {
    const current = await prepare({ ...c, posting: true }, row.snapshot.input);
    ensure(
      isDeepStrictEqual(current.snapshot, row.snapshot) && current.linkId === (row.linkId || undefined),
      'Rebuild draft'
    );
    const { stock, tax } = row.snapshot.meta;
    if (stock) await tx.stockValue.create({ data: { restaurantId, journalId: row.id, ...stock } });
    if (tax) {
      const rule = await tx.bookRule.findFirstOrThrow({
        where: { restaurantId, id: tax.policyId, state: 'APPROVED' },
      });
      const number = 1 + (await tx.taxDocument.count({ where: { restaurantId } }));
      await tx.taxDocument.create({
        data: {
          restaurantId,
          journalId: row.id,
          number: rule.data.prefix + '-' + String(number).padStart(8, '0'),
          day: row.day,
          currency: row.currency,
          kind: ['SALE','AR_BILL'].includes(row.kind) ? 'INVOICE' : 'CREDIT',
          data: { ...tax, registration: rule.data.registration, jurisdiction: rule.data.jurisdiction },
        },
      });
    }
  }
  return tx.bookJournal.update({
    where: { restaurantId, id: row.id },
    data: submit
      ? { state: 'REVIEW' }
      : { state: reject ? 'REJECTED' : 'POSTED', reviewerId: actorId, ...(!reject && { postedAt: now }) },
  });
}
