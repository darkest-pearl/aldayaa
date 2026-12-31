import { clearForAccess, nextBoundary } from './subscription.js';
import { databaseTime } from './database-time.js';
import { isDeepStrictEqual as equal } from 'node:util';
import { graph } from './module-policy.js';
import { checkOffers,issuePasses } from './service-market.js';
import { quotePricing } from './quote-pricing.js';
import { minor } from './money.js';
import { approved, check, scope } from './payment-boundary.js';
import { supported } from './payment-adapter.js';

export const periodEnd = nextBoundary;

// Caller holds the lead lock. The immutable snapshot supplies both labels and prices.
async function readiness(tx, c, agreementId, customerId, revisionId) {
  const a = await tx.agreement.findFirst({
    where: { id: agreementId, customerId, revisionId },
    include: {
      customer: true,
      onboarding: { include: { activation: true } },
      revision: { include: { quotation: true, termsPolicy: true, taxPolicy: true } },
    },
  });
  check(
    a &&
      a.customerId === customerId &&
      a.revisionId === revisionId &&
      a.customer.verifiedAt &&
      a.customer.email === a.recipient
  );
  const r = a.revision,
    b = a.onboarding,
    p = a.pricing;
  const { currency, interval, modules } = r;
  check(
    b?.state === 'OWNER_READY' &&
      b.restaurantId &&
      r.quotation.state === 'ACCEPTED' &&
      r.number === r.quotation.number &&
      r.recipient === a.recipient &&
      a.acceptedAt < r.expiresAt &&
      r.termsVersion === a.termsVersion &&
      r.termsPolicy?.kind === 'TERMS' &&
      r.termsPolicy.data.text === r.termsText &&
      r.termsPolicy.data.name === r.termsVersion &&
      r.taxPolicy?.kind === 'TAX' &&
      r.taxPolicy.data.basisPoints === p.basisPoints &&
      r.taxPolicy.data.name === p.taxLabel &&
      [r.termsPolicy, r.taxPolicy].every((v) => v.data.currency === currency) &&
      equal(p, r.pricing) &&
      equal(modules, a.modules) &&
      equal(
        modules,
        p.items.map((l) => l.key)
      )
  );
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(8071)`;
  const settings = await tx.platformVersion.findFirst({ where: { kind: 'SETTINGS', state: 'PUBLISHED' } });
  check(settings?.data.maintenance === false && settings.data.intervals.includes(interval));
  const restaurantId = b.restaurantId;
  const trial = b.activation;
  const [tenant] = await tx.$queryRaw`SELECT * FROM "Restaurant" WHERE id=${restaurantId} FOR UPDATE`;
  check(
    tenant?.type === 'CLIENT' &&
      tenant.slug === b.slug &&
      tenant.name === b.name &&
      tenant.slug !== 'demo-restaurant' &&
      (trial ? trial.source === 'TRIAL' && tenant.status === 'ACTIVE' : tenant.status === 'PAUSED')
  );
  const [owner] = await tx.$queryRaw`SELECT id,"isActive" FROM "RestaurantUser"
    WHERE "restaurantId"=${restaurantId} AND email=${a.recipient} AND role='OWNER' FOR UPDATE`;
  check(
    owner &&
      owner.isActive === !!trial &&
      (trial || (await tx.restaurantUser.count({ where: { restaurantId } })) === 1)
  );
  const profile = await tx.restaurantProfile.findUnique({ where: { restaurantId } });
  const config = await tx.restaurantSettings.findUnique({ where: { restaurantId } });
  check(
    profile?.currency === currency &&
      profile.restaurantName === b.name &&
      config?.openingTime &&
      config.closingTime &&
      (trial || (profile.primaryColor === b.color && profile.enabledFeatures === '[]'))
  );
  const preferences = JSON.parse(profile.enabledFeatures);
  check(Array.isArray(preferences));
  const catalog = graph(await tx.commercialModule.findMany());
  for (const line of p.items) if (catalog.has(line.key)) catalog.get(line.key).label = line.label;
  await checkOffers(tx,p,false,true);
  const recomputed = quotePricing(
    {
      lines: p.items,
      interval,
      currency,
      taxLabel: p.taxLabel,
      basisPoints: p.basisPoints,
      setupDiscount: p.setup.discount,
      recurringDiscount: p.recurring.discount,
    },
    catalog,p.market
  );
  check(Object.entries(recomputed).every(([k, v]) => equal(p[k], v)));
  const expected = minor(p.firstPeriod, currency);
  check(supported(currency, expected));
  const grants = await tx.moduleGrant.findMany({ where: { restaurantId, moduleKey: { in: modules } }, take: 101 });
  const reviewed =
    trial &&
    (await tx.commercialAudit.findFirst({
      where: { restaurantId, action: 'BILLING_TRIAL_REVIEW', subject: agreementId },
      orderBy: { createdAt: 'desc' },
    }));
  const approvedTrial = reviewed && equal(reviewed.detail.snapshot, trialSnapshot(grants));
  check(
    grants.length <= 100 &&
      grants.length === (trial?.modules.length || 0) &&
      grants.every(
        (g) =>
          g.source === 'TRIAL' &&
          trial?.modules.includes(g.moduleKey) &&
          (approvedTrial ||
            (g.actorId === trial.actorId &&
              ['ACTIVE', 'EXPIRED'].includes(g.state) &&
              +g.expiresAt === +trial.expiresAt))
      ) &&
      (!trial || trial.modules.every((k) => grants.some((g) => g.moduleKey === k)))
  );
  return {
    snapshot: {
      ...scope(c),
      agreementId,
      customerId,
      revisionId,
      restaurantId,
      currency,
      interval,
      expected,
      modules,
    },
    owner,
    preferences,
    grants,
  };
}

export async function reserve(tx, c, id, { session, quote }) {
  check(quote.state === 'ACCEPTED');
  const { snapshot } = await readiness(tx, c, id, session.customerId, session.revisionId);
  let intent = await tx.checkoutIntent.findUnique({ where: { agreementId: id } });
  if (!intent) intent = await tx.checkoutIntent.create({ data: snapshot });
  check(Object.entries(snapshot).every(([k, v]) => equal(intent[k], v)));
  const current = await tx.paymentAttempt.findFirst({
    where: { checkoutId: intent.id, state: { not: 'EXPIRED' } },
  });
  if (current) {
    check(['OPEN', 'PENDING', 'FAILED', 'CREATING'].includes(current.state));
    return { ...current, checkout: intent };
  }
  check((await tx.paymentAttempt.count({ where: { checkoutId: intent.id } })) < 10);
  return tx.paymentAttempt.create({ data: { checkoutId: intent.id }, include: { checkout: true } });
}

export async function fulfill(db, id) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
    const c = await approved(tx);
    check(c);
    const i = await tx.checkoutIntent.findFirst({
      where: { id, ...scope(c) },
      include: { agreement: { select: { revision: { select: { quotation: true } } } } },
    });
    check(i);
    const lead = i.agreement.revision.quotation.leadId;
    await tx.$queryRaw`SELECT id FROM "GatewayLead" WHERE id=${lead} FOR UPDATE`;
    if (await tx.paidActivation.findUnique({ where: { id } })) return;
    const { snapshot, owner, preferences, grants } = await readiness(
      tx,
      c,
      i.agreementId,
      i.customerId,
      i.revisionId
    );
    check(Object.entries(snapshot).every(([k, v]) => equal(i[k], v)));
    await tx.$queryRaw`SELECT id FROM "VerifiedPayment" WHERE id=${id} FOR UPDATE`;
    const payment = await tx.verifiedPayment.findUnique({ where: { id }, include: { attempt: true } });
    check(
      payment?.captured === i.expected && payment.currency === i.currency && payment.attempt.state === 'CAPTURED'
    );
    check(
      !(await tx.refundRequest.count({ where: { paymentId: id, state: { notIn: ['FAILED', 'REJECTED'] } } })),
      'REFUND_ACCESS_REVIEW'
    );
    await clearForAccess(tx, c, id);
    const { restaurantId, modules } = i;
    const now = await databaseTime(tx);
    const end = periodEnd(now, i.interval);
    await tx.servicePeriod.create({ data: { id, startsAt: now, endsAt: end } });
    await tx.paidActivation.create({ data: { id, restaurantId, modules } });
    await tx.restaurant.update({ where: { id: restaurantId }, data: { status: 'ACTIVE' } });
    await tx.restaurantUser.update({ select:{id:true}, where: { id: owner.id }, data: { isActive: true } });
    await tx.restaurantProfile.update({
      where: { restaurantId },
      data: { enabledFeatures: JSON.stringify([...new Set([...preferences, ...modules])]) },
    });
    const replaced = grants
      .filter((g) => ['ACTIVE', 'SUSPENDED'].includes(g.state) && (!g.expiresAt || g.expiresAt > now))
      .map((g) => g.id);
    await tx.moduleGrant.updateMany({ where: { id: { in: replaced }, restaurantId }, data: { state: 'REVOKED' } });
    await tx.moduleGrant.createMany({
      data: modules.map((moduleKey) => ({
        restaurantId,
        moduleKey,
        paidActivationId: id,
        source: 'SANDBOX',
        actorId: 'billing-worker',
        reason: 'Verified sandbox payment',
        state: 'ACTIVE',
        startsAt: now,
        expiresAt: end,
      })),
    });
    await issuePasses(tx,c,id,i.revisionId,id,restaurantId,now,end);
    await tx.paymentAttempt.update({
      where: { id: payment.attemptId },
      data: { state: 'FULFILLED', tries: 0, nextAt: new Date(+now + 86400000) },
    });
    await tx.commercialAudit.create({
      data: {
        actorId: 'billing-worker',
        action: 'SANDBOX_ACTIVATION',
        subject: id,
        restaurantId,
        detail: { modules, replaced },
      },
    });
  });
}

export function trialSnapshot(rows) {
  return rows
    .map((g) => [
      g.id,
      g.state,
      g.actorId,
      g.moduleKey,
      g.startsAt.toISOString(),
      g.expiresAt?.toISOString() || null,
      g.updatedAt.toISOString(),
    ])
    .sort((a, b) => a[0].localeCompare(b[0]));
}
