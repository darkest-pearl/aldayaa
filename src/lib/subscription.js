import { checkOffers } from './service-market.js';
import { supported } from './payment-adapter.js';
import { check, scope, incident } from './payment-boundary.js';
import { minor, displayMinor } from './money.js';
import { databaseTime } from './database-time.js';
import { blocked } from './module-policy.js';

export function nextBoundary(start, interval, anchor = start) {
  check(['MONTHLY', 'ANNUAL'].includes(interval));
  const end = new Date(start);
  end.setUTCMonth(start.getUTCMonth() + (interval === 'MONTHLY' ? 2 : 13), 0);
  end.setUTCDate(Math.min(anchor.getUTCDate(), end.getUTCDate()));
  return end;
}

export function prorate(amount, start, end, at) {
  const span = BigInt(+end - +start);
  check(span > 0n && amount >= 0n);
  const remaining = BigInt(Math.max(0, Math.min(Number(span), +end - +at)));
  return (amount * remaining + span / 2n) / span;
}

export const planId = (s) => s.scheduledId || s.currentId;
export const plan = (tx, id) => tx.subscriptionRevision.findUniqueOrThrow({ where: { id } });
export const history = (tx, subscriptionId, actor, action, detail = {}) =>
  tx.subscriptionEvent.create({ data: { subscriptionId, actor, action, detail } });
export const pending = (tx, s) =>
  tx.renewalCollection.findFirst({
    where: { subscriptionId: s.id, startsAt: { gte: s.through }, state: { not: 'LAPSED' } },
    orderBy: { startsAt: 'desc' },
  });
export async function locked(tx, c, id, identity = {}) {
  await tx.$queryRaw`SELECT id FROM "Subscription" WHERE id=${id} FOR UPDATE`;
  const s = await tx.subscription.findUnique({ where: { id } });
  const checkout = await tx.checkoutIntent.findFirst({
    where: { ...scope(c), id, ...identity },
    include: { agreement: { include: { customer: true } } },
  });
  const a = checkout?.agreement;
  if (!s || !a?.customer.verifiedAt || a.customer.email !== a.recipient || a.customerId !== checkout.customerId)
    throw blocked();
  return { ...s, checkout };
}
export async function hold(tx, c, charge, kind, reference) {
  check(/^ch_[a-zA-Z0-9_]{1,124}$/.test(charge));
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${charge},82))`;
  const data = { merchant: c.merchant, charge, kind, reference };
  await tx.billingHold.createMany({ data: [data], skipDuplicates: true });
  await incident(tx, kind, charge);
}
export async function clearForAccess(tx, c, id) {
  await tx.$queryRaw`SELECT id FROM "VerifiedPayment" WHERE id=${id} FOR UPDATE`;
  check(
    !(await tx.paymentBarrier.findUnique({ where: { id } })) &&
      !(await tx.refundRequest.count({ where: { paymentId: id, state: { notIn: ['FAILED', 'REJECTED'] } } })),
    'REFUND_ACCESS_REVIEW'
  );
}
export const graceDays = () => {
  const v = Number(process.env.SANDBOX_GRACE_DAYS ?? 3);
  check(Number.isInteger(v) && v >= 0 && v <= 14, 'GRACE_POLICY');
  return v;
};
// Subscription row lock is the serialization point for cancellation and commitment.
export async function stopCollection(tx, s, now, immediate = false) {
  const job = await pending(tx, s);
  const committed = job && ['CONFIRMING', 'CAPTURED', 'REVIEW'].includes(job.state);
  const state = committed
    ? job.state === 'CONFIRMING'
      ? immediate
        ? 'STOP_PENDING'
        : 'CANCEL_PENDING'
      : 'CAPTURE_REVIEW'
    : immediate
      ? 'STOPPED'
      : s.through > now
        ? 'ENDING'
        : 'CANCELLED';
  if (job) {
    if (committed) await incident(tx, state, job.id);
    else await tx.renewalCollection.update({ where: { id: job.id }, data: { state: 'CANCELLED' } });
  }
  await tx.subscription.update({
    where: { id: s.id },
    data: {
      state,
      enabled: false,
      cancel: true,
      stopped: immediate,
      due: committed || immediate ? null : s.through,
    },
  });
  return state;
}
export async function customerChange(tx, c, input, { session, quote }) {
  const { customerId, revisionId, recipient } = session;
  const s = await locked(tx, c, input.subscriptionId, { customerId, revisionId });
  const now = await databaseTime(tx);
  if (
    quote.state !== 'ACCEPTED' ||
    s.checkout.agreement.recipient !== recipient ||
    s.stopped ||
    session.expiresAt <= now ||
    +s.through !== Date.parse(input.boundary)
  )
    throw blocked();
  const id = s.id,
    where = { id },
    action = input.action;
  const revision = action === 'acceptChange' ? s.proposalId : planId(s);
  if (!revision || input.plan !== revision) throw blocked();
  const r = await plan(tx, revision);
  if (action !== 'cancelRenewal') {
    await checkOffers(tx,r.pricing,r.id!==s.checkout.revisionId,action!=='acceptChange');
    const amount = minor(r.pricing.recurring.total, r.pricing.currency);
    if (!supported(r.pricing.currency, amount)) throw blocked();
  }
  const log = {
    revision,
    boundary: s.through.toISOString(),
    amount: r.pricing.recurring.total,
    currency: r.pricing.currency,
    interval: r.pricing.interval,
  };
  const close = () =>
    tx.renewalSetup.updateMany({ where: { subscriptionId: id, state: 'OPEN' }, data: { state: 'CLOSED' } });
  const job = await pending(tx, s);
  if (action === 'cancelRenewal') {
    await close();
    log.state = await stopCollection(tx, s, now);
  } else if (action === 'acceptChange') {
    if (!s.enabled || s.cancel || job || +r.effective !== +s.through || s.through <= now) throw blocked();
    await close();
    await tx.subscription.update({ where, data: { scheduledId: revision, proposalId: null } });
  } else {
    try {
      await clearForAccess(tx, c, id);
    } catch {
      throw blocked();
    }
    if (job && !['FAILED', 'PAST_DUE', 'CANCELLED'].includes(job.state)) throw blocked();
    if (action === 'reverseCancellation') {
      if (!s.cancel || !s.setupId || s.through <= now || (job && job.state !== 'CANCELLED')) throw blocked();
      if (job)
        await tx.renewalCollection.update({ where: { id: job.id }, data: { state: 'DUE', nextAt: job.startsAt } });
      await tx.subscription.update({
        where,
        data: { cancel: false, enabled: true, due: job ? null : s.through, state: 'ACTIVE' },
      });
    } else {
      if (job && job.endsAt <= now) throw blocked();
      const existing = await tx.renewalSetup.findFirst({ where: { subscriptionId: id, state: 'OPEN' } });
      if (
        existing &&
        existing.revisionId === revision &&
        +existing.boundary === +s.through &&
        +existing.createdAt > +now - 22 * 3600000
      )
        return existing;
      await close();
      const prior = s.setupId && (await tx.renewalSetup.findUnique({ where: { id: s.setupId } }));
      const setup = await tx.renewalSetup.create({
        data: { subscriptionId: id, revisionId: revision, boundary: s.through, customer: prior?.customer },
      });
      await history(tx, id, customerId, 'CONSENT', { ...log, setup: setup.id, graceDays: graceDays() });
      return setup;
    }
  }
  await history(tx, id, customerId, action, log);
  return null;
}

export async function subscriptionView(tx, id, now, page = 1) {
  const take = 10,
    skip = (page - 1) * take;
  const s = await tx.subscription.findUniqueOrThrow({
    where: { id },
    include: {
      events: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take: take + 1 },
      collections: {
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        skip,
        take: take + 1,
        include: { capture: { include: { period: true } } },
      },
    },
  });
  const more = s.events.length > take || s.collections.length > take;
  s.events = s.events.slice(0, take);
  s.collections = s.collections.slice(0, take);
  const revisions = [s.currentId, s.proposalId, s.scheduledId, ...s.collections.map((j) => j.revisionId)].filter(
    Boolean
  );
  s.plans = await tx.subscriptionRevision.findMany({
    where: { subscriptionId: id, id: { in: revisions } },
    take: take + 3,
  });
  const get = (key) => {
    const r = s.plans.find((p) => p.id === key);
    return (
      r && { id: r.id, packageName: r.packageName, terms: r.terms, pricing: r.pricing, effective: r.effective }
    );
  };
  const current = get(s.currentId),
    proposal = get(s.proposalId),
    scheduled = get(s.scheduledId);
  const start =
    (
      await tx.renewalCollection.findFirst({
        where: { subscriptionId: id, endsAt: s.through, state: 'PAID' },
        orderBy: { startsAt: 'desc' },
        select: { startsAt: true },
      })
    )?.startsAt || s.anchor;
  const currency = current.pricing.currency;
  const credit = (p) => displayMinor(prorate(minor(p.recurring.total, currency), start, s.through, now), currency);
  const ids = s.collections.flatMap((j) => (j.capture ? [j.capture.charge] : []));
  const flags = (
    await Promise.all(
      ids.map((charge) =>
        tx.billingHold.findMany({ where: { charge }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 5 })
      )
    )
  ).flat();
  const latest = await pending(tx, s);
  return {
    id,
    through: s.through,
    page,
    more,
    outstanding: latest && {
      state: latest.state,
      start: latest.startsAt,
      end: latest.endsAt,
      graceUntil: latest.graceUntil,
      retry: latest.state === 'FAILED' ? latest.nextAt : null,
    },
    enabled: s.enabled,
    cancel: s.cancel,
    stopped: s.stopped,
    canReverse:
      !s.stopped && (!latest || latest.state === 'CANCELLED') && s.cancel && !!s.setupId && s.through > now,
    state:
      s.through <= now && ['ENDING', 'ACTIVE'].includes(s.state) ? (s.cancel ? 'CANCELLED' : 'EXPIRED') : s.state,
    current,
    proposal,
    scheduled,
    graceDays: graceDays(),
    estimate: proposal ? { credit: credit(current.pricing), debit: credit(proposal.pricing) } : null,
    events: s.events.map(({ action, createdAt }) => ({ action, createdAt })),
    invoices: s.collections.map((j) => ({
      id: j.id,
      state: j.state,
      start: j.startsAt,
      end: j.endsAt,
      graceUntil: j.graceUntil,
      attempts: j.attempts,
      retry: j.state === 'FAILED' ? j.nextAt : null,
      verified: j.capture?.verifiedAt,
      issued: !!j.capture?.period,
      reviews: flags
        .filter((f) => f.charge === j.capture?.charge)
        .map(({ kind, reference }) => ({ kind, reference })),
      amount: displayMinor(j.expected, j.currency),
      pricing: renewalPricing(get(j.revisionId).pricing),
    })),
  };
}

function renewalPricing(pricing) {
  const zero = displayMinor(0n, pricing.currency);
  return {
    ...pricing,
    ...(pricing.market && {market:pricing.market.map(x=>({...x,setup:zero}))}),
    items: pricing.items.map((l) => ({ ...l, setup: zero })),
    setup: { subtotal: zero, discount: zero, tax: zero, total: zero },
    firstPeriod: pricing.recurring.total,
  };
}
