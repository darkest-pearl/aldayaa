import 'server-only';
import { z } from 'zod';
import { blocked, graph } from './module-policy';
import { scope } from './payment-boundary';
import { displayMinor, minor } from './money';
import { estimate, publishedCatalog } from './commercial';
import { availablePolicies, resolvePolicies } from './platform-versions';
import { selections, offerLines,publicOffers } from './service-market';
import { quotePricing } from './quote-pricing';
import { trialSnapshot } from './paid-service';
import { supported } from './payment-adapter';
import { history, locked, plan, stopCollection } from './subscription';
import { digest, record } from './commercial-identity';

const id = z.string().min(1).max(128);
export const commands = [
  z.strictObject({ action: z.literal('stopNow'), id, reason: id }),
  z.strictObject({ action: z.literal('reviewTrial'), id, snapshot: id }),
  z.strictObject({
    action: z.literal('propose'),
    id,
    base: id,
    interval: z.enum(['MONTHLY', 'ANNUAL']),
    packageVersionId: id.nullable(),
    termsPolicyId: id,
    taxPolicyId: id,
    recurringDiscount: id,
    offers:selections,
    lines: z
      .array(z.strictObject({ key: id, recurring: id }))
      .min(1)
      .max(50),
  }),
];

export async function trialDetails(tx, i) {
  const rows = await tx.moduleGrant.findMany({
    where: { restaurantId: i.restaurantId, moduleKey: { in: i.modules } },
    take: 101,
  });
  if (!rows.length || rows.length > 100 || rows.some((g) => g.source !== 'TRIAL')) return null;
  const snapshot = trialSnapshot(rows);
  return {
    snapshot,
    hash: digest(JSON.stringify(snapshot)),
    description: rows
      .map((g) => g.moduleKey + ' ' + g.state + ' ' + g.actorId + ' ' + g.expiresAt?.toISOString())
      .join(', '),
  };
}

export async function modify(tx, c, b, actor, now) {
  const { id, action } = b;
  if (action === 'reviewTrial') {
    const i = await tx.checkoutIntent.findFirst({
      where: { id, ...scope(c) },
      include: { payment: true, agreement: { include: { onboarding: { include: { activation: true } } } } },
    });
    if (!i?.payment || i.agreement.onboarding?.activation?.source !== 'TRIAL') throw blocked();
    await tx.$queryRaw`SELECT id FROM "Restaurant" WHERE id=${i.restaurantId} FOR UPDATE`;
    const rows = await trialDetails(tx, i);
    if (rows?.hash !== b.snapshot || (await tx.paidActivation.findUnique({ where: { id } }))) throw blocked();
    await record(tx, actor, i.agreementId, 'BILLING_TRIAL_REVIEW', { snapshot: rows.snapshot }, i.restaurantId);
    await tx.paymentAttempt.update({ where: { id: i.payment.attemptId }, data: { nextAt: now } });
    return { id };
  }
  const s = await locked(tx, c, id);
  if (s.stopped) throw blocked();
  if (action === 'stopNow') {
    const restaurantId = s.checkout.restaurantId;
    await tx.$queryRaw`SELECT id FROM "Restaurant" WHERE id=${restaurantId} FOR UPDATE`;
    await tx.moduleGrant.updateMany({
      where: {
        restaurantId,
        source: { in: ['RENEWAL', 'SANDBOX'] },
        state: { in: ['ACTIVE', 'SUSPENDED'] },
        expiresAt: { gt: now },
      },
      data: { state: 'REVOKED' },
    });
    await tx.renewalSetup.updateMany({ where: { subscriptionId: id, state: 'OPEN' }, data: { state: 'CLOSED' } });
    const state = await stopCollection(tx, s, now, true);
    await history(tx, id, actor, state, { reason: b.reason });
  } else {
    if (!s.enabled || s.currentId !== b.base || s.scheduledId || s.through <= now) throw blocked();
    const currency = s.checkout.currency;
    const policies = await resolvePolicies(tx, { ...b, currency });
    const market=await offerLines(tx,b.offers,currency,b.interval,b.lines,true);
    const pricing = quotePricing(
      { ...b, ...policies, currency, setupDiscount: '0', lines: b.lines.map((l) => ({ ...l, setup: '0' })) },
      graph(await tx.commercialModule.findMany()),market
    );
    if (!supported(currency, minor(pricing.recurring.total, currency))) throw blocked();
    const version =
      b.packageVersionId && (await tx.packageVersion.findUnique({ where: { id: b.packageVersionId } }));
    if (b.packageVersionId) {
      if (version?.currency !== currency || !version.included.every((k) => b.lines.some((l) => l.key === k)))
        throw blocked();
      await estimate(
        tx,
        version.id,
        b.lines.filter((l) => !version.included.includes(l.key)).map((l) => l.key)
      );
      Object.assign(pricing, {
        packageName: version.name,
        packageRevision: version.number,
        packageVersionId: version.id,
      });
    }
    const r = await tx.subscriptionRevision.create({
      data: {
        subscriptionId: id,
        pricing: { ...pricing, termsPolicyId: b.termsPolicyId, taxPolicyId: b.taxPolicyId },
        packageName: version?.name || 'Custom',
        actor,
        terms: policies.termsVersion + '\n' + policies.termsText,
        effective: s.through,
      },
    });
    await tx.subscription.update({ where: { id }, data: { proposalId: r.id } });
    await history(tx, id, actor, 'PROPOSED', { revision: r.id });
  }
  await record(
    tx,
    actor,
    id,
    'BILLING_' + action.toUpperCase(),
    { reason: b.reason || action },
    s.checkout.restaurantId
  );
  return { id };
}

export async function reports(db, c, view, paging, q) {
  const ns = scope(c);
  const group = { activation: { period: { payment: { checkout: ns } } } };
  const by = (fields) => (q ? { OR: fields.map((k) => ({ [k]: q })) } : {});
  if (view === 'subscriptions') {
    const [all, policies, catalog, sums, committed] = await Promise.all([
      db.subscription.findMany({
        ...paging,
        where: { ...group, ...(q ? { OR: [{ id: q }, { state: q }, { activation: { restaurantId: q } }] } : {}) },
        orderBy: [{ through: 'asc' }, { id: 'asc' }],
        include: { activation: true },
      }),
      availablePolicies(db),
      publishedCatalog(),
      db.renewalCapture.groupBy({
        by: ['currency'],
        where: { collection: { merchant: c.merchant } },
        _sum: { captured: true },
      }),
      db.$queryRaw`SELECT c.currency, r.pricing->>'interval' AS cadence,
      sum(((r.pricing->'recurring'->>'total')::numeric)*100)::bigint AS amount
      FROM "Subscription" s JOIN "SubscriptionRevision" r ON r.id=coalesce(s."scheduledId",s."currentId")
      JOIN "CheckoutIntent" c ON c.id=s.id WHERE s.enabled AND s.through>statement_timestamp()
      AND c.merchant=${c.merchant} AND c."providerMode"='TEST' GROUP BY 1,2`,
    ]);
    const rows = await Promise.all(
      all.map(async (s) => {
        const current = await plan(db, s.currentId),
          r = s.scheduledId ? await plan(db, s.scheduledId) : current;
        const p = r.pricing;
        return {
          id: s.id,
          restaurant: s.activation.restaurantId,
          state: s.state,
          through: s.through,
          expiring: s.through < new Date(Date.now() + 7 * 86400000) ? 'Within a week or expired' : null,
          renewal: s.enabled ? s.through : 'Off',
          cancel: s.cancel ? 'Requested' : null,
          scheduled: s.scheduledId,
          proposal: s.proposalId,
          current: current.packageName,
          modules: current.pricing.items.map((l) => l.label).join(', '),
          nextTerms: p.currency + ' ' + p.recurring.total + ' ' + p.interval,
          editor: { base: current.id, pricing: current.pricing, allowed: s.enabled && !s.scheduledId },
        };
      })
    );
    return {
      rows,
      metrics: [
        ...committed.map(
          (r) =>
            r.currency +
            ' ' +
            displayMinor(r.amount, r.currency) +
            ' ' +
            r.cadence.toLowerCase() +
            ' scheduled renewals'
        ),
        ...sums.map(
          (r) => r.currency + ' ' + displayMinor(r._sum.captured, r.currency) + ' gross renewal captures'
        ),
      ],
      offers:await publicOffers(db),
      policies: policies.policies,
      modules: catalog.modules.map(({ key, label }) => ({ key, label })),
      packages: catalog.packages,
    };
  }
  if (view === 'collections') {
    const rows = await db.renewalCollection.findMany({
      ...paging,
      where: { merchant: c.merchant, ...by(['id', 'state', 'subscriptionId', 'providerIntent']) },
      include: { capture: true },
      orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
    });
    return {
      rows: rows.map(({ capture, expected, ...r }) => ({
        ...r,
        amount: displayMinor(expected, r.currency),
        charge: capture?.charge,
        captured: capture?.verifiedAt,
      })),
    };
  }
  if (view === 'changes') {
    const rows = await db.subscriptionEvent.findMany({
      ...paging,
      where: { subscription: group, ...by(['subscriptionId', 'action']) },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return { rows: rows.map((r) => ({ ...r, detail: JSON.stringify(r.detail) })) };
  }
  if (view === 'holds')
    return {
      rows: await db.billingHold.findMany({
        ...paging,
        where: { merchant: c.merchant, ...by(['charge', 'reference', 'kind']) },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
    };
  if (view === 'settlement') {
    const rows = await db.settlementObservation.findMany({
      ...paging,
      where: { merchant: c.merchant, ...by(['reference', 'source', 'kind']) },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return {
      rows: rows.map((r) => ({
        ...r,
        amountMinor: String(r.amount),
        feeMinor: String(r.fee),
        amount: undefined,
        fee: undefined,
      })),
    };
  }
  return {
    rows: (
      await db.activation.findMany({
        ...paging,
        where: {
          source: 'TRIAL',
          NOT: { onboarding: { agreement: { checkout: { payment: { period: { isNot: null } } } } } },
          ...by(['restaurantId', 'id']),
        },
        orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
      })
    ).map((r) => ({
      id: r.id,
      restaurant: r.restaurantId,
      through: r.expiresAt,
      state: r.expiresAt > new Date() ? 'TRIAL' : 'EXPIRED',
    })),
  };
}
