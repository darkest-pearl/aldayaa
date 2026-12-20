import { commands, reports, modify, trialDetails } from '../../../../lib/subscription-admin';
import { z } from 'zod';
import { requireOperator } from '../../../../lib/auth';
import { ADMIN_COOKIE_NAME, ADMIN_TYPE, verifySession } from '../../../../lib/session';
import { authorizeAdmin, record, databaseTime } from '../../../../lib/commercial-identity';
import { prisma } from '../../../../lib/prisma';
import { checkOrigin, readBody, limit } from '../../../../lib/request-policy';
import { success, failure, handleApiError } from '../../../../lib/api-response';
import { approved, scope } from '../../../../lib/payment-boundary';
import { blocked } from '../../../../lib/module-policy';
import { minor, displayMinor } from '../../../../lib/money';

const id = z.string().min(1).max(128);
const query = z.object({
  q: z.string().max(128).default(''),
  page: z.coerce.number().int().min(1).max(500).default(1),
  view: z
    .enum([
      'payments',
      'refunds',
      'exceptions',
      'events',
      'audit',
      'subscriptions',
      'collections',
      'changes',
      'holds',
      'settlement',
      'trials',
    ])
    .default('payments'),
});
const command = z.union([
  ...commands,
  z.strictObject({
    action: z.literal('request'),
    id,
    amount: z.string().max(14),
    currency: z.enum(['AED', 'USD']),
    requestKey: z.uuid(),
    reason: z.enum(['DUPLICATE', 'CUSTOMER_REQUEST', 'SERVICE_REVIEW']),
  }),
  z.strictObject({
    action: z.enum(['approve', 'reject', 'review', 'retryPayment', 'retryRefund', 'retryEvent']),
    id,
  }),
]);
export async function GET(request) {
  try {
    const actor = await requireOperator(request, 'billing');
    const c = await approved(prisma);
    if (!c) return failure('Sandbox disabled', 503);
    const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return failure('Invalid search', 400);
    const { view, page, q } = parsed.data;
    const paging = { skip: (page - 1) * 20, take: 21 };
    const match = (fields) => (q ? { OR: fields.map((k) => ({ [k]: q })) } : {});
    const ns = scope(c);
    let rows,
      extras = {};
    const totals = [];
    if (['subscriptions', 'collections', 'changes', 'holds', 'settlement', 'trials'].includes(view)) {
      ({ rows, ...extras } = await reports(prisma, c, view, paging, q));
    } else if (view === 'payments') {
      const items = await prisma.paymentAttempt.findMany({
        ...paging,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        where: {
          checkout: ns,
          ...(q
            ? {
                OR: [
                  { id: q },
                  { checkoutId: q },
                  { providerSession: q },
                  {
                    checkout: {
                      OR: [
                        { restaurantId: q },
                        { agreementId: q },
                        { payment: { providerIntent: q } },
                        { payment: { providerCharge: q } },
                      ],
                    },
                  },
                ],
              }
            : {}),
        },
        include: { checkout: { include: { payment: { include: { period: true } } } } },
      });
      rows = await Promise.all(
        items.map(async (a) => {
          const i = a.checkout,
            p = i.payment?.attemptId === a.id ? i.payment : null;
          return {
            trial: p && !p.period ? await trialDetails(prisma, i) : null,
            id: a.id,
            checkout: a.checkoutId,
            restaurant: i.restaurantId,
            agreement: i.agreementId,
            date: a.createdAt,
            state: a.state,
            expected: displayMinor(i.expected, i.currency),
            currency: i.currency,
            session: a.providerSession,
            verified: p?.verifiedAt,
            captured: p && displayMinor(p.captured, p.currency),
            intent: p?.providerIntent,
            charge: p?.providerCharge,
            fulfillment: p ? (p.period ? 'Issued until ' + p.period.endsAt.toISOString() : 'Pending') : null,
          };
        })
      );
      const [paid, refunded] = await Promise.all([
        prisma.verifiedPayment.groupBy({ by: ['currency'], where: { checkout: ns }, _sum: { captured: true } }),
        prisma.refundRecord.groupBy({
          by: ['currency'],
          where: { request: { payment: { checkout: ns } } },
          _sum: { refunded: true },
        }),
      ]);
      for (const { currency, _sum } of paid)
        totals.push({
          currency,
          captured: displayMinor(_sum.captured, currency),
          refunded: displayMinor(refunded.find((r) => r.currency === currency)?._sum.refunded || 0n, currency),
        });
    } else if (view === 'refunds') {
      const items = await prisma.refundRequest.findMany({
        ...paging,
        orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
        where: {
          payment: { checkout: ns },
          ...match(['id', 'paymentId', 'providerRefund']),
        },
        include: { payment: { select: { currency: true } }, record: true },
      });
      rows = items.map((r) => ({
        id: r.id,
        payment: r.paymentId,
        state: r.state,
        requested: r.requestedAt,
        amount: displayMinor(r.amount, r.payment.currency),
        currency: r.payment.currency,
        reason: r.reason,
        requester: r.requester,
        approver: r.approver,
        provider: r.providerRefund,
        verified: r.record?.verifiedAt,
      }));
    } else if (view === 'exceptions')
      rows = await prisma.billingException.findMany({
        ...paging,
        where: match(['id', 'kind', 'reference']),
        orderBy: [{ lastSeen: 'desc' }, { id: 'desc' }],
      });
    else if (view === 'events')
      rows = await prisma.paymentProviderEvent.findMany({
        ...paging,
        where: { ...ns, ...match(['id', 'providerEventId', 'relatedEntityId']) },
        orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          providerEventId: true,
          eventType: true,
          status: true,
          relatedEntityId: true,
          receivedAt: true,
          tries: true,
          failureReason: true,
        },
      });
    else
      rows = await prisma.commercialAudit.findMany({
        ...paging,
        where: {
          OR: [
            { action: { startsWith: 'BILLING_' } },
            { action: { startsWith: 'REFUND_' } },
            { action: 'SANDBOX_ACTIVATION' },
          ],
          AND: match(['subject', 'actorId']),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, action: true, subject: true, actorId: true, createdAt: true },
      });
    return success(
      {
        rows: rows.slice(0, 20),
        more: rows.length > 20,
        totals,
        ...extras,
        owner: actor.groups.includes('OWNER'),
        actor: actor.id,
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const actor = await requireOperator(request, 'billing');
    const raw = await readBody(request, 'commercialRequest');
    if (raw instanceof Response) return raw;
    const limited = await limit(request, 'commercialRequest', [actor.id]);
    if (limited) return limited;
    const parsed = command.safeParse(raw);
    if (!parsed.success) return failure('Check financial instructions', 400);
    const b = parsed.data;
    const session = verifySession(request.cookies.get(ADMIN_COOKIE_NAME)?.value, ADMIN_TYPE);
    if (!session?.mfa || Date.now() / 1000 - session.iat > 300)
      return failure('Sign in again with MFA before continuing', 403);
    const result = await prisma.$transaction(async (tx) => {
      await authorizeAdmin(
        tx,
        request,
        actor.id,
        ['approve', 'reject', 'stopNow', 'reviewTrial'].includes(b.action) ? 'control' : 'billing'
      );
      const c = await approved(tx);
      if (!c) throw blocked();
      const now = await databaseTime(tx);
      if (+now - session.iat * 1000 > 300000) throw blocked();
      if (['stopNow', 'reviewTrial', 'propose'].includes(b.action)) return modify(tx, c, b, actor.id, now);
      let subject = b.id;
      if (b.action === 'request') {
        await tx.$queryRaw`SELECT id FROM "VerifiedPayment" WHERE id=${b.id} FOR UPDATE`;
        const p = await tx.verifiedPayment.findFirst({
          where: { id: b.id, currency: b.currency, checkout: scope(c) },
        });
        if (!p) throw blocked();
        const amount = minor(b.amount, p.currency, true);
        const prior = await tx.refundRequest.findUnique({ where: { requestKey: b.requestKey } });
        if (prior) {
          if (
            prior.requester !== actor.id ||
            prior.paymentId !== p.id ||
            prior.amount !== amount ||
            prior.reason !== b.reason
          )
            throw blocked();
          return { id: prior.id };
        }
        const used = await tx.refundRequest.aggregate({
          where: { paymentId: p.id, state: { notIn: ['FAILED', 'REJECTED'] } },
          _sum: { amount: true },
          _count: true,
        });
        if (used._count >= 100 || (used._sum.amount || 0n) + amount > p.captured) throw blocked();
        subject = (
          await tx.refundRequest.create({
            data: { requestKey: b.requestKey, requester: actor.id, amount, paymentId: p.id, reason: b.reason },
          })
        ).id;
      } else {
        const where = { id: b.id };
        let changed;
        if (['approve', 'reject'].includes(b.action)) {
          changed = await tx.refundRequest.updateMany({
            where: { ...where, requester: { not: actor.id }, state: 'REQUESTED', payment: { checkout: scope(c) } },
            data: {
              approver: actor.id,
              approvedAt: now,
              state: b.action === 'approve' ? 'APPROVED' : 'REJECTED',
              nextAt: now,
            },
          });
        } else if (b.action === 'review')
          changed = await tx.billingException.updateMany({
            where,
            data: { reviewedBy: actor.id, reviewedAt: now },
          });
        else if (b.action === 'retryEvent')
          changed = await tx.paymentProviderEvent.updateMany({
            where: { ...where, ...scope(c) },
            data: { status: 'QUEUED', tries: 0, nextAt: now },
          });
        else if (b.action === 'retryPayment') {
          const a = await tx.paymentAttempt.findFirst({
            where: { ...where, checkout: scope(c), state: { not: 'EXPIRED' } },
          });
          if (!a) throw blocked();
          changed = await tx.paymentAttempt.updateMany({
            where: { ...where, state: a.state },
            data: { tries: 0, nextAt: now, ...(a.state === 'REVIEW' ? { state: 'PENDING' } : {}) },
          });
        } else
          changed = await tx.refundRequest.updateMany({
            where: { ...where, payment: { checkout: scope(c) }, state: { in: ['REVIEW', 'APPROVED', 'PENDING'] } },
            data: { state: 'PENDING', tries: 0, nextAt: now },
          });
        if (!changed.count) throw blocked();
      }
      await record(tx, actor.id, subject, 'BILLING_' + b.action.toUpperCase(), { reference: b.id });
      return { id: subject };
    });
    return success(result);
  } catch (error) {
    return handleApiError(error);
  }
}
