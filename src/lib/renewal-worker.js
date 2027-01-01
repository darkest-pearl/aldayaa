import { standalone } from './integration-registry.js';
import { checkOffers, issuePasses } from './service-market.js';
import { approved, check, incident, scope } from './payment-boundary.js';
import {
  clearForAccess,
  graceDays,
  history,
  hold,
  locked,
  nextBoundary,
  pending,
  plan,
  planId,
} from './subscription.js';
import { minor } from './money.js';
import { supported, provider } from './payment-adapter.js';
import { graph, validateSet } from './module-policy.js';

const day = 86400000;
const later = (ms) => new Date(Date.now() + ms);
const actor = 'billing-worker';
const access = (c) => ({ activation: { period: { payment: { checkout: scope(c) } } } });
const clock = (c) =>
  c.port && process.env.FIXTURE_BILLING_TIME ? new Date(process.env.FIXTURE_BILLING_TIME) : new Date();

export async function setupRedirect(db, c, row) {
  const result = await (await provider(c)).recurring.setup(row);
  const changed = await db.renewalSetup.updateMany({
    where: { id: row.id, state: 'OPEN' },
    data: { session: result.session, nextAt: new Date() },
  });
  return changed.count && result.url ? { url: result.url } : { pending: true };
}

async function verifyMethod(db, c, api, row, now) {
  const { url, ...data } = await api.setup(row);
  await db.$transaction(async (tx) => {
    const id = row.subscriptionId;
    const s = await locked(tx, c, id);
    if (s.stopped || +s.through !== +row.boundary || planId(s) !== row.revisionId) data.state = 'CLOSED';
    const job = await pending(tx, s);
    if (job && !['FAILED', 'PAST_DUE', 'CANCELLED'].includes(job.state)) data.state = 'CLOSED';
    const changed = await tx.renewalSetup.updateMany({
      where: { id: row.id, state: 'OPEN' },
      data: { ...data, nextAt: later(120000) },
    });
    if (!changed.count || data.state !== 'READY') return;
    await clearForAccess(tx, c, id);
    if (job) {
      check(job.endsAt > now);
      await tx.renewalCollection.update({ where: { id: job.id }, data: { state: 'DUE', nextAt: now } });
    }
    await tx.subscription.update({
      where: { id },
      data: {
        setupId: row.id,
        enabled: true,
        cancel: false,
        state: job ? 'RECOVERING' : 'ACTIVE',
        due: job ? null : s.through,
      },
    });
    await history(tx, id, actor, 'METHOD_VERIFIED', { setup: row.id });
  });
}

async function schedule(db, c, id, now) {
  return db.$transaction(async (tx) => {
    const s = await locked(tx, c, id);
    if (!s.due || s.due > now || s.stopped) return;
    const update = (data) => tx.subscription.update({ where: { id }, data });
    if (!s.enabled) {
      const state = s.cancel ? 'CANCELLED' : 'EXPIRED';
      await update({ state, due: null });
      await history(tx, id, actor, state);
      return;
    }
    await clearForAccess(tx, c, id);
    const revisionId = planId(s);
    const { pricing } = await plan(tx, revisionId);
    await checkOffers(tx,pricing,revisionId!==s.checkout.revisionId,true);
    const setup = await tx.renewalSetup.findUniqueOrThrow({ where: { id: s.setupId } });
    const startsAt = setup.createdAt > s.through ? setup.createdAt : s.through;
    const endsAt = nextBoundary(startsAt, pricing.interval, startsAt > s.through ? startsAt : s.anchor);
    const currency = pricing.currency,
      expected = minor(pricing.recurring.total, currency);
    check(
      supported(currency, expected) && currency === s.checkout.currency && setup.state === 'READY' && endsAt > now,
      'PERIOD_REVIEW'
    );
    const graceUntil = new Date(+startsAt + graceDays() * day);
    const j = await tx.renewalCollection.create({
      data: {
        subscriptionId: id,
        revisionId,
        merchant: c.merchant,
        startsAt,
        endsAt,
        expected,
        currency,
        graceUntil,
        nextAt: now,
      },
    });
    await update({ state: 'DUE', due: null, proposalId: null });
    await history(tx, id, actor, 'INVOICED', { invoice: j.id, revisionId });
  });
}

async function tenant(tx, c, s, j) {
  check(
    (await approved(tx))?.merchant === c.merchant &&
      s.enabled &&
      !s.stopped &&
      !s.cancel &&
      s.through <= j.startsAt &&
      planId(s) === j.revisionId,
    'SERVICE_REVIEW'
  );
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(8071)`;
  const settings = await tx.platformVersion.findFirst({ where: { kind: 'SETTINGS', state: 'PUBLISHED' } });
  const { pricing } = await plan(tx, j.revisionId);

  check(
    settings?.data.maintenance === false &&
      settings.data.intervals.includes(pricing.interval) &&
      j.currency === pricing.currency &&
      minor(pricing.recurring.total, j.currency) === j.expected &&
      +nextBoundary(j.startsAt, pricing.interval, j.startsAt > s.through ? j.startsAt : s.anchor) === +j.endsAt
  );
  const restaurantId = s.checkout.restaurantId;
  const [r] = await tx.$queryRaw`SELECT * FROM "Restaurant" WHERE id=${restaurantId} FOR UPDATE`;
  await checkOffers(tx,pricing,j.revisionId!==s.checkout.revisionId,true);
  const profile = await tx.restaurantProfile.findUniqueOrThrow({ where: { restaurantId } });
  check(
    r?.type === 'CLIENT' &&
      r.status === 'ACTIVE' &&
      r.slug !== 'demo-restaurant' &&
      profile.currency === j.currency,
    'SERVICE_REVIEW'
  );
  const modules = pricing.items.map((l) => l.key);
  if(modules.length||!standalone(pricing.market))validateSet(graph(await tx.commercialModule.findMany()), modules);
  const conflict = await tx.moduleGrant.count({
    where: {
      restaurantId,
      moduleKey: { in: modules },
      OR: [
        {
          state: { in: ['ACTIVE', 'SUSPENDED'] },
          startsAt: { lt: j.endsAt },
          OR: [{ expiresAt: null }, { expiresAt: { gt: j.startsAt } }],
        },
        { source: { in: ['SANDBOX', 'RENEWAL'] }, state: { in: ['SUSPENDED', 'REVOKED'] }, expiresAt: s.through },
      ],
    },
  });
  check(!conflict, 'GRANT_REVIEW');
  await clearForAccess(tx, c, s.id);
  return { restaurantId, profile, modules };
}

async function saveCapture(db, c, j, result) {
  await db.$transaction(async (tx) => {
    const id = j.id;
    await tx.$queryRaw`SELECT id FROM "RenewalCollection" WHERE id=${id} FOR UPDATE`;
    const prior = await tx.renewalCapture.findUnique({ where: { id } });
    if (prior)
      check(prior.charge === result.charge && prior.providerIntent === j.providerIntent, 'DUPLICATE_CAPTURE');
    else {
      await tx.renewalCapture.create({
        data: {
          id,
          providerIntent: j.providerIntent,
          captured: j.expected,
          currency: j.currency,
          charge: result.charge,
        },
      });
      await tx.renewalCollection.update({ where: { id }, data: { state: 'CAPTURED' } });
    }
    if (result.disputed) await hold(tx, c, result.charge, 'DISPUTE_REVIEW', result.charge);
    if (result.refunded) await hold(tx, c, result.charge, 'REFUND_ACCESS_REVIEW', result.charge);
  });
}

async function issue(db, c, j, now) {
  await db.$transaction(async (tx) => {
    const id = j.id;
    const s = await locked(tx, c, j.subscriptionId);
    if (await tx.renewalPeriod.findUnique({ where: { id } })) return;
    if (!s.enabled || s.stopped || s.cancel || j.endsAt <= now) {
      const changed = await tx.renewalCollection.updateMany({
        where: { id, state: 'CAPTURED' },
        data: { state: 'REVIEW', nextAt: new Date(+now + day) },
      });
      if (changed.count) {
        await tx.subscription.update({
          where: { id: s.id },
          data: { state: 'CAPTURE_REVIEW', enabled: false, due: null },
        });
        await history(tx, s.id, actor, 'CAPTURE_REVIEW', { invoice: id });
        await incident(tx, 'REFUND_ACCESS_REVIEW', id);
      }
      return;
    }
    const { restaurantId, profile, modules } = await tenant(tx, c, s, j);
    const { startsAt, endsAt } = j;
    await tx.renewalPeriod.create({ data: { id, restaurantId, startsAt, endsAt } });
    await tx.moduleGrant.createMany({
      data: modules.map((moduleKey) => ({
        restaurantId,
        moduleKey,
        renewalId: id,
        source: 'RENEWAL',
        actorId: actor,
        reason: 'Verified sandbox renewal',
        state: 'ACTIVE',
        startsAt,
        expiresAt: endsAt,
      })),
    });
    const preferences = JSON.parse(profile.enabledFeatures);
    check(Array.isArray(preferences));
    const previous = (await plan(tx, s.currentId)).pricing.items.map((l) => l.key);
    await tx.restaurantProfile.update({
      where: { restaurantId },
      data: {
        enabledFeatures: JSON.stringify([
          ...new Set([...preferences, ...modules.filter((k) => !previous.includes(k))]),
        ]),
      },
    });
    await tx.subscription.update({
      where: { id: s.id },
      data: {
        state: 'ACTIVE',
        anchor: startsAt > s.through ? startsAt : s.anchor,
        through: endsAt,
        due: endsAt,
        currentId: j.revisionId,
        scheduledId: null,
        proposalId: null,
      },
    });
    await issuePasses(tx,c,s.id,j.revisionId,id,restaurantId,startsAt,endsAt);
    await tx.renewalCollection.update({ where: { id }, data: { state: 'PAID', nextAt: new Date(+now + day) } });
    await history(tx, s.id, actor, 'RENEWED', {
      invoice: id,
      revision: j.revisionId,
      through: endsAt.toISOString(),
    });
  });
}

async function failed(db, c, j, now) {
  await db.$transaction(async (tx) => {
    const s = await locked(tx, c, j.subscriptionId);
    const retry = s.enabled && j.attempts < 3 && j.graceUntil > now;
    const nextAt = retry ? new Date(Math.min(+j.graceUntil, +now + day)) : new Date(+now + day);
    const state = retry ? 'FAILED' : 'PAST_DUE';
    const changed = await tx.renewalCollection.updateMany({
      where: { id: j.id, state: 'CONFIRMING', attempts: j.attempts },
      data: { state, nextAt },
    });
    if (!changed.count) return;
    if (!s.enabled) {
      await tx.subscription.update({ where: { id: s.id }, data: { state: s.stopped ? 'STOPPED' : 'CANCELLED' } });
      await history(tx, s.id, actor, 'COMMITTED_DECLINE', { invoice: j.id });
    }
    if (s.enabled) await tx.subscription.update({ where: { id: s.id }, data: { state: retry ? 'GRACE' : state } });
    await history(tx, s.id, actor, 'PAYMENT_FAILED', {
      invoice: j.id,
      attempt: j.attempts,
      retry: retry ? nextAt.toISOString() : null,
    });
    await incident(tx, 'RENEWAL_FAILED', j.id);
  });
}

async function processInvoice(db, c, api, j, now) {
  const s = await db.subscription.findUniqueOrThrow({ where: { id: j.subscriptionId } });
  const setup = await db.renewalSetup.findUniqueOrThrow({ where: { id: s.setupId } });
  const where = { id: j.id };
  let result;
  if (j.providerIntent) result = await api.inspect(j, setup);
  if (['PAID', 'CAPTURED', 'REVIEW'].includes(j.state)) check(result?.state === 'CAPTURED', 'CAPTURE_CHANGED');
  if (result?.state !== 'CAPTURED') {
    if (!s.enabled && j.state === 'CONFIRMING') {
      if (result?.state === 'canceled') return failed(db, c, j, now);
      await incident(db, 'CONFIRMATION_REVIEW', j.id);
      return;
    }
    if (!s.enabled || ['PAST_DUE', 'CANCELLED'].includes(j.state)) {
      await db.renewalCollection.updateMany({
        where: { ...where, state: j.state },
        data: { nextAt: new Date(+now + day) },
      });
      return;
    }
    if (j.state === 'FAILED' && now >= j.graceUntil) {
      await db.$transaction(async (tx) => {
        const current = await locked(tx, c, s.id);
        const res = await tx.renewalCollection.updateMany({
          where: { ...where, state: 'FAILED' },
          data: { state: 'PAST_DUE', nextAt: new Date(+now + day) },
        });
        if (res.count && current.enabled) {
          await tx.subscription.update({ where: { id: s.id }, data: { state: 'PAST_DUE' } });
          await history(tx, s.id, actor, 'GRACE_ENDED');
        }
      });
      return;
    }
    if (j.state === 'CONFIRMING') {
      // An interrupted confirmation may have reached Stripe. Reuse its exact key within the safe window.
      check(Date.now() - j.createdAt.getTime() < 23 * 3600000, 'CONFIRMATION_REVIEW');
    }
    check(now < j.endsAt, 'PERIOD_REVIEW');
    const prepared = await api.prepare(j, setup);
    result = prepared.result;
    await db.renewalCollection.update({ where, data: { providerIntent: j.providerIntent } });
    if (['requires_payment_method', 'requires_confirmation', 'requires_action'].includes(result.state)) {
      await db.$transaction(async (tx) => {
        const current = await locked(tx, c, s.id);
        check(current.setupId === setup.id);
        await tenant(tx, c, current, j);
        const changed = await tx.renewalCollection.updateMany({
          where: { ...where, state: j.state, attempts: j.attempts, nextAt: j.nextAt },
          data: { state: 'CONFIRMING', attempts: { increment: j.state === 'CONFIRMING' ? 0 : 1 } },
        });
        check(changed.count);
        // No provider call until the commitment and event commit under the same subscription lock.
        if (j.state !== 'CONFIRMING') {
          j.attempts++;
          await tx.subscription.update({ where: { id: s.id }, data: { state: 'COLLECTION_COMMITTED' } });
        }
        await history(tx, s.id, actor, j.state === 'CONFIRMING' ? 'CONFIRM_RECONCILED' : 'COLLECTION_COMMITTED', {
          invoice: j.id,
          attempt: j.attempts,
        });
      });
      result = await api.collect(j, setup, prepared.payment_method);
      if (['requires_payment_method', 'requires_action'].includes(result.state)) return failed(db, c, j, now);
    }
  }
  if (result?.state !== 'CAPTURED') return;
  await saveCapture(db, c, j, result);
  if (!['PAID', 'REVIEW'].includes(j.state)) await issue(db, c, j, now);
  else await db.renewalCollection.update({ where, data: { nextAt: new Date(+now + day) } });
}

async function settlements(db, c, api, deadline) {
  for (const stream of [api.balances(), api.settlement()]) {
    for await (const row of stream) {
      if (Date.now() > deadline) return;
      await db.settlementObservation.createMany({ data: [{ merchant: c.merchant, ...row }], skipDuplicates: true });
      if (row.kind !== 'BALANCE') continue;
      const ref = row.source;
      const matched = ref.startsWith('ch_')
        ? (await db.verifiedPayment.count({ where: { providerCharge: ref, checkout: scope(c) } })) ||
          (await db.renewalCapture.count({ where: { charge: ref, collection: { merchant: c.merchant } } }))
        : ref.startsWith('re_')
          ? await db.refundRecord.count({ where: { providerRefund: ref } })
          : ref.startsWith('po_');
      if (!matched) await incident(db, 'UNMATCHED_BALANCE', row.reference);
    }
  }
}

export async function renewals(db, c, api, deadline) {
  const now = clock(c);
  const group = access(c);
  for (const [model, where, field, run] of [
    ['renewalSetup', { subscription: group, state: 'OPEN' }, 'nextAt', (row) => verifyMethod(db, c, api, row, now)],
    ['subscription', group, 'due', (row) => schedule(db, c, row.id, now)],
    [
      'renewalCollection',
      { subscription: group, merchant: c.merchant, providerMode: 'TEST' },
      'nextAt',
      (row) => processInvoice(db, c, api, row, now),
    ],
  ]) {
    const items = await db[model].findMany({
      where: { ...where, [field]: { lte: now } },
      orderBy: { [field]: 'asc' },
      take: 20,
    });
    for (const row of items) {
      if (Date.now() > deadline) return;
      try {
        if (field === 'nextAt') {
          const lease = new Date(+now + 90000);
          const res = await db[model].updateMany({
            where: { id: row.id, nextAt: row.nextAt, state: row.state },
            data: { nextAt: lease },
          });
          if (!res.count) continue;
          row.nextAt = lease;
        }
        await run(row);
      } catch (e) {
        await incident(db, e.kind || 'RENEWAL_REVIEW', row.id);
        if (model === 'subscription')
          await db.subscription.updateMany({
            where: { id: row.id, due: row.due },
            data: { due: new Date(+now + 300000) },
          });
      }
    }
  }
  try {
    await settlements(db, c, api, deadline);
  } catch {
    await incident(db, 'SETTLEMENT_REVIEW', c.merchant);
  }
}
