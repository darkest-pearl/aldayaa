import { hold } from './subscription.js';
import { renewals } from './renewal-worker.js';
import { approved, scope, check, incident } from './payment-boundary.js';
import { provider } from './payment-adapter.js';
import { fulfill } from './paid-service.js';

const after = (seconds) => new Date(Date.now() + seconds * 1000);
const backoff = (n) => after(Math.min(3600, 15 * 2 ** Math.min(8, n)));
const attemptInclude = { checkout: { include: { payment: true } } };

// This commit survives even when a later grant transaction rolls back.
async function recordObservation(db, a, result, event) {
  const id = a.checkoutId;
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PaymentAttempt" WHERE id=${a.id} FOR UPDATE`;
    const current = await tx.paymentAttempt.findUnique({ where: { id: a.id } });
    check(!current.providerSession || current.providerSession === result.session, 'DUPLICATE_ATTEMPT');
    if (event) check([result.session, result.intent].includes(event.relatedEntityId), 'EVENT_MISMATCH');
    const prior = await tx.verifiedPayment.findUnique({ where: { id } });
    if (prior) {
      check(
        prior.attemptId === a.id &&
          prior.providerIntent === result.intent &&
          prior.providerCharge === result.charge,
        'DUPLICATE_CAPTURE'
      );
    }
    if (['EXPIRED', 'REVIEW'].includes(current.state)) {
      check(result.state === current.state, 'DUPLICATE_ATTEMPT');
      return false;
    }
    const paid = result.state === 'CAPTURED';
    if (prior) check(paid, 'CAPTURE_CHANGED');
    if (paid && !prior) {
      await tx.verifiedPayment.create({
        data: {
          id,
          attemptId: a.id,
          eventId: event?.id,
          providerIntent: result.intent,
          providerCharge: result.charge,
          captured: a.checkout.expected,
          currency: a.checkout.currency,
        },
      });
      if (!event) await incident(tx, 'MISSING_EVENT', id);
    }
    if (paid) {
      const sum = await tx.refundRecord.aggregate({
        where: { request: { paymentId: id } },
        _sum: { refunded: true },
      });
      if ((sum._sum.refunded || 0n) !== result.refunded) await incident(tx, 'REFUND_MISMATCH', id);
      if (result.disputed) await hold(tx, a.checkout, result.charge, 'DISPUTE_REVIEW', result.charge);
      if (result.refunded) await hold(tx, a.checkout, result.charge, 'REFUND_ACCESS_REVIEW', result.charge);
    }
    const fulfilled = current.state === 'FULFILLED';
    await tx.paymentAttempt.update({
      where: { id: a.id },
      data: {
        providerSession: result.session,
        state: fulfilled ? 'FULFILLED' : result.state,
        tries: 0,
        nextAt: after(fulfilled ? 86400 : paid ? 60 : 300),
      },
    });
    return paid && !fulfilled && !result.disputed && result.refunded === 0n;
  });
}

async function processAttempt(db, adapter, a, event) {
  const result = await adapter.checkout(a);
  if (await recordObservation(db, a, result, event)) {
    try {
      await fulfill(db, a.checkoutId);
    } catch {
      await incident(db, 'FULFILLMENT_PENDING', a.checkoutId);
    }
  }
  return { url: result.url };
}

// Browser requests never run fulfillment. Even a paid session only schedules verification.
export async function redirectToCheckout(db, c, a) {
  try {
    const result = await (await provider(c)).checkout(a);
    const updated = await db.paymentAttempt.updateMany({
      where: {
        id: a.id,
        state: { in: ['CREATING', 'OPEN', 'PENDING', 'FAILED'] },
        OR: [{ providerSession: null }, { providerSession: result.session }],
      },
      data: {
        providerSession: result.session,
        state: result.state === 'CAPTURED' ? 'PENDING' : result.state,
        nextAt: after(result.url ? 120 : 0),
      },
    });
    return updated.count && result.url ? { url: result.url } : { pending: true };
  } catch (error) {
    await incident(db, error.kind || 'CHECKOUT_UNCERTAIN', a.id);
    return { pending: true };
  }
}

async function executeRefund(db, c, adapter, r, event) {
  check(
    ['APPROVED', 'PENDING', 'SUCCEEDED', 'FAILED'].includes(r.state) && r.approver && r.approver !== r.requester,
    'UNAPPROVED_REFUND'
  );
  const a = await db.paymentAttempt.findFirst({
    where: { checkoutId: r.paymentId, checkout: scope(c), state: { in: ['CAPTURED', 'FULFILLED'] } },
    include: attemptInclude,
  });
  check(a?.checkout.payment?.attemptId === a.id);
  if (event && r.providerRefund) check(r.providerRefund === event.relatedEntityId, 'REFUND_MISMATCH');
  const result = await adapter.refund(event ? { ...r, providerRefund: event.relatedEntityId } : r, a);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "VerifiedPayment" WHERE id=${r.paymentId} FOR UPDATE`;
    const current = await tx.refundRequest.findUnique({ where: { id: r.id } });
    if (['SUCCEEDED', 'FAILED'].includes(current.state)) {
      check(current.state === result.state && current.providerRefund === result.providerRefund, 'REFUND_MISMATCH');
      return;
    }
    check(
      ['APPROVED', 'PENDING'].includes(current.state) &&
        (!current.providerRefund || current.providerRefund === result.providerRefund),
      'REFUND_MISMATCH'
    );
    await tx.refundRequest.update({ where: { id: r.id }, data: { ...result, nextAt: after(300), tries: 0 } });
    if (result.state === 'SUCCEEDED') {
      await tx.refundRecord.create({
        data: {
          id: r.id,
          providerRefund: result.providerRefund,
          refunded: r.amount,
          currency: a.checkout.currency,
        },
      });
      await incident(tx, 'REFUND_ACCESS_REVIEW', r.paymentId);
    }
    if (result.state === 'FAILED') await incident(tx, 'REFUND_FAILED', r.id);
    if (current.state !== result.state)
      await tx.commercialAudit.create({
        data: {
          actorId: 'billing-worker',
          subject: r.id,
          action: 'REFUND_' + result.state,
          detail: { paymentId: r.paymentId },
        },
      });
  });
}

async function dispatch(db, c, adapter, e) {
  const ref = e.relatedEntityId;
  const renewal = await db.renewalCollection.findFirst({
    where: {
      merchant: c.merchant,
      providerMode: 'TEST',
      OR: [{ providerIntent: ref }, { capture: { charge: ref } }],
    },
  });
  if (renewal) {
    if (['CAPTURED', 'PAID', 'CONFIRMING'].includes(renewal.state))
      await db.renewalCollection.updateMany({
        where: { id: renewal.id, state: renewal.state },
        data: { nextAt: new Date() },
      });
    return;
  }
  if (ref.startsWith('cs_')) {
    const setup = await db.renewalSetup.findUnique({ where: { session: ref } });
    if (setup) {
      await db.renewalSetup.updateMany({ where: { id: setup.id, state: 'OPEN' }, data: { nextAt: new Date() } });
      return;
    }
  }
  if (ref.startsWith('re_')) {
    const info = await adapter.recurring.refundInfo(ref);
    if (!['failed', 'canceled'].includes(info.status)) {
      await db.$transaction((tx) => hold(tx, c, info.charge, 'REFUND_ACCESS_REVIEW', ref));
    }
    const capture = await db.renewalCapture.findFirst({
      where: { charge: info.charge, collection: { merchant: c.merchant } },
    });
    if (capture) {
      check(info.currency === capture.currency.toLowerCase() && BigInt(info.amount) <= capture.captured);
      await db.settlementObservation.createMany({
        data: [
          {
            merchant: c.merchant,
            reference: ref,
            source: info.charge,
            kind: 'REFUND',
            status: info.status,
            amount: BigInt(info.amount),
            fee: 0n,
            currency: capture.currency,
          },
        ],
        skipDuplicates: true,
      });
      return;
    }
  }
  if (ref.startsWith('dp_')) return incident(db, 'DISPUTE_REVIEW', ref);
  if (ref.startsWith('ch_')) {
    const p = await db.verifiedPayment.findUnique({ where: { providerCharge: ref } });
    check(p, 'UNMATCHED_CHARGE');
    return db.paymentAttempt.update({ where: { id: p.attemptId }, data: { nextAt: new Date() } });
  }
  const id = await adapter.locate(e);
  check(typeof id === 'string' && id.length < 128, 'UNMATCHED_OBJECT');
  if (ref.startsWith('re_')) {
    const r = await db.refundRequest.findUnique({ where: { id } });
    check(r, 'UNMATCHED_REFUND');
    return executeRefund(db, c, adapter, r, e);
  }
  const a = await db.paymentAttempt.findFirst({ where: { id, checkout: scope(c) }, include: attemptInclude });
  check(a, 'UNMATCHED_PAYMENT');
  return processAttempt(db, adapter, a, e);
}

const queues = [
  ['paymentProviderEvent', 'status', ['QUEUED', 'RETRY']],
  ['refundRequest', 'state', ['APPROVED', 'PENDING']],
  ['paymentAttempt', 'state', ['CREATING', 'OPEN', 'PENDING', 'FAILED', 'CAPTURED', 'FULFILLED']],
];
// Short compare-and-swap leases. No network I/O inside transactions.
export async function reconcile(db) {
  const c = await approved(db);
  check(c);
  let adapter;
  try {
    adapter = await provider(c);
  } catch (error) {
    await incident(db, error.kind || 'PROVIDER_UNAVAILABLE', c.merchant);
    throw Error();
  }
  let processed = 0;
  const deadline = Date.now() + 40000;
  for (const [name, field, states] of queues) {
    const events = name === 'paymentProviderEvent';
    const attempts = name === 'paymentAttempt';
    const model = db[name];
    const where = {
      nextAt: { lte: new Date() },
      [field]: { in: states },
      ...(events ? scope(c) : attempts ? { checkout: scope(c) } : { payment: { checkout: scope(c) } }),
    };
    const jobs = await model.findMany({
      where,
      take: 20,
      orderBy: { nextAt: 'asc' },
      ...(attempts ? { include: attemptInclude } : {}),
    });
    for (const job of jobs) {
      if (Date.now() > deadline) return processed;
      const lease = after(90);
      if (
        !(
          await model.updateMany({
            where: { id: job.id, nextAt: job.nextAt, [field]: job[field] },
            data: { nextAt: lease, tries: { increment: 1 } },
          })
        ).count
      )
        continue;
      processed++;
      const claim = { id: job.id, nextAt: lease };
      try {
        if (events) {
          await dispatch(db, c, adapter, job);
          await model.updateMany({
            where: claim,
            data: { status: 'PROCESSED', processedAt: new Date(), failureReason: null },
          });
        } else if (attempts) await processAttempt(db, adapter, job);
        else await executeRefund(db, c, adapter, job);
      } catch (error) {
        const kind = error.kind || 'RETRY_REQUIRED';
        const review = job.tries >= 7 || kind === 'IDEMPOTENCY_WINDOW';
        await incident(db, kind, events ? job.relatedEntityId : job.id);
        const data = { nextAt: backoff(job.tries) };
        if (events) Object.assign(data, { status: review ? 'REVIEW' : 'RETRY', failureReason: kind });
        else if (review && !['CAPTURED', 'FULFILLED'].includes(job.state)) data.state = 'REVIEW';
        await model.updateMany({ where: claim, data });
      }
    }
  }
  const anomalies = await db.$queryRaw`SELECT a.id FROM "PaidActivation" a
    LEFT JOIN "VerifiedPayment" v ON a.id=v.id LEFT JOIN "CheckoutIntent" i ON i.id=v.id
    WHERE v.id IS NULL OR i.merchant<>${c.merchant} OR i.expected<>v.captured OR i.currency<>v.currency LIMIT 20`;
  for (const { id } of anomalies) await incident(db, 'INVALID_FULFILLMENT', id);
  await renewals(db, c, adapter.recurring, deadline);
  return processed;
}
