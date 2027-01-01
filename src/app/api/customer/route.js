import {isolated} from '../../../lib/delivery';
import { standalone } from '../../../lib/integration-registry';
import { checkOffers, marketplace, serviceLedger } from '../../../lib/service-market';
import { customerChange, subscriptionView } from '../../../lib/subscription';
import { setupRedirect } from '../../../lib/renewal-worker';
import { approved, scope } from '../../../lib/payment-boundary';
import { reserve } from '../../../lib/paid-service';
import { redirectToCheckout } from '../../../lib/billing-worker';
import { displayMinor, minor } from '../../../lib/money';
import { supported } from '../../../lib/payment-adapter';
import { z } from 'zod';
import { success, failure, handleApiError } from '../../../lib/api-response';
import { checkOrigin, readBody, limit } from '../../../lib/request-policy';
import { prisma } from '../../../lib/prisma';
import { validNewPassword } from '../../../lib/password-policy';
import { hashRestaurantStaffPassword } from '../../../lib/restaurant-staff-auth';
import { blocked, graph, validateSet } from '../../../lib/module-policy';
import {
  digest,
  secret,
  customerCookie,
  databaseTime,
  currentQuote,
  lockLead,
  record,
  setState,
} from '../../../lib/commercial-identity';

export const dynamic = 'force-dynamic';
const options = { secure: true, httpOnly: true, sameSite: 'strict', path: '/' };
const code = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const commands = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('exchange'), code }),
  z.strictObject({ action: z.literal('owner'), code, password: z.string().refine(validNewPassword) }),
  z.strictObject({
    action: z.enum(['accept', 'decline']),
    revisionId: z.string().max(128),
    confirm: z.literal(true),
  }),
  z.strictObject({ action: z.literal('checkout'), agreementId: z.string().min(1).max(128) }),
  z.strictObject({
    action: z.enum(['consent', 'acceptChange', 'cancelRenewal', 'reverseCancellation']),
    subscriptionId: z.string().min(1).max(128),
    plan: z.string().min(1).max(128),
    boundary: z.iso.datetime(),
    confirm: z.literal(true),
  }),
  z.strictObject({ action:z.literal('shortlist'),items:z.array(z.string().min(1).max(128)).min(1).max(4) }),
  z.strictObject({ action: z.literal('logout') }),
]);

async function lockCurrent(tx, revisionId, shared = false) {
  const row = await tx.quoteRevision.findUnique({
    where: { id: revisionId },
    select: { quotation: { select: { leadId: true } } },
  });
  if (!row) throw blocked();
  const lead = await lockLead(tx, row.quotation.leadId, shared);
  const quote = await currentQuote(tx, lead.id);
  if (quote?.revision.id !== revisionId) throw blocked();
  return quote;
}

async function redeem(tx, input) {
  await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
  const purpose = input.action === 'owner' ? 'OWNER' : 'QUOTE';
  const invitation = await tx.commercialInvite.findUnique({ where: { digest: digest(input.code) } });
  if (!invitation || invitation.purpose !== purpose || invitation.revokedAt || invitation.usedAt) throw blocked();
  const { revisionId, restaurantId, recipient } = invitation;
  const quote = revisionId ? await lockCurrent(tx, revisionId) : null;
  if (restaurantId) {
    const [tenant] = await tx.$queryRaw`SELECT status,slug FROM "Restaurant" WHERE id=${restaurantId} FOR UPDATE`;
    if (tenant?.status !== (quote ? 'PAUSED' : 'ACTIVE') || tenant.slug === 'demo-restaurant') throw blocked();
    if (
      await tx.restaurantUser.count({
        where: { restaurantId, OR: [{ role: 'OWNER' }, { email: { equals: recipient, mode: 'insensitive' } }] },
      })
    )
      throw blocked();
    if (quote && quote.state !== 'ACCEPTED') throw blocked();
  }
  const now = await databaseTime(tx);
  const claimed = await tx.commercialInvite.updateMany({
    where: { id: invitation.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (!claimed.count) throw blocked();
  if (purpose === 'OWNER') {
    if (quote) {
      const changed = await tx.onboarding.updateMany({
        where: { revisionId, restaurantId, state: 'INVITED' },
        data: { state: 'OWNER_READY' },
      });
      if (!changed.count) throw blocked();
    }
    const owner = await tx.restaurantUser.create({
      data: { restaurantId, email: recipient, role: 'OWNER', passwordHash: input.passwordHash, isActive: !quote },
    });
    await record(
      tx,
      owner.id,
      quote?.leadId || restaurantId,
      'OWNER_REDEEMED',
      { invitationId: invitation.id, revisionId },
      restaurantId
    );
    return { owner: true, pending: Boolean(quote) };
  }
  if (
    !quote ||
    !['ISSUED', 'ACCEPTED'].includes(quote.state) ||
    (quote.state === 'ISSUED' && quote.revision.expiresAt <= now)
  )
    throw blocked();
  const customer = await tx.commercialCustomer.upsert({
    where: { email: recipient },
    create: { email: recipient, verifiedAt: now },
    update: { verifiedAt: now },
  });
  await tx.commercialSession.updateMany({ where: { revisionId, revokedAt: null }, data: { revokedAt: now } });
  const token = secret();
  await tx.commercialSession.create({
    data: {
      customerId: customer.id,
      recipient,
      revisionId,
      digest: digest(token),
      expiresAt: new Date(now.getTime() + 30 * 60000),
    },
  });
  await record(tx, customer.id, quote.leadId, 'CONTACT_VERIFIED', { invitationId: invitation.id, revisionId });
  return { token };
}

async function sessionContext(tx, request, shared = false) {
  const key = request.cookies.get(customerCookie)?.value;
  if (!key || !code.safeParse(key).success) throw blocked();
  const hash = digest(key);
  const initial = await tx.commercialSession.findUnique({ where: { digest: hash }, select: { revisionId: true } });
  if (!initial) throw blocked();
  const quote = await lockCurrent(tx, initial.revisionId, shared);
  const session = await tx.commercialSession.findUnique({ where: { digest: hash } });
  const now = await databaseTime(tx);
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt <= now ||
    session.recipient !== quote.revision.recipient ||
    session.revisionId !== quote.revision.id ||
    !['ISSUED', 'ACCEPTED', 'DECLINED'].includes(quote.state)
  )
    throw blocked();
  return { session, now, quote };
}

// Keep synthetic checkout URLs off the network during interactive rehearsal.
function navigation(result){
 if(result.url&&process.env.LOCAL_ACCEPTANCE==='yes'&&isolated())return {localPending:true};
 return result;
}

export async function GET(request) {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const { session, now, quote } = await sessionContext(tx, request, true);
      const r = quote.revision;
      const agreement = await tx.agreement.findFirst({
        where: { customerId: session.customerId, revisionId: r.id },
        select: {
          id: true,
          acceptedAt: true,
          onboarding: {
            select: {
              name: true,
              state: true,
              slug: true,
              activation: { select: { source: true, expiresAt: true } },
              restaurant: { select: { status: true } },
            },
          },
        },
      });
      const c = agreement && (await approved(tx));
      if (c) {
        const i = await tx.checkoutIntent.findFirst({
          where: { ...scope(c), agreementId: agreement.id, customerId: session.customerId, revisionId: r.id },
          include: {
            attempts: { take: 10, orderBy: { createdAt: 'desc' } },
            payment: {
              include: {
                period: true,
                requests: { include: { record: true }, where: { state: 'SUCCEEDED' }, take: 100 },
              },
            },
          },
        });
        const amount = minor(r.pricing.firstPeriod, r.currency);
        const p = i?.payment;
        agreement.billing = {
          passes: p?.period?await serviceLedger(tx,i.restaurantId,i.id):[],
          subscription: p?.period ? await subscriptionView(tx,i.id,now,z.coerce.number().int().min(1).max(10000).catch(1).parse(new URL(request.url).searchParams.get('page'))) : null,
          amount: r.pricing.firstPeriod,
          currency: r.currency,
          available:
            !p &&
            supported(r.currency, amount) &&
            agreement.onboarding?.state === 'OWNER_READY' &&
            agreement.onboarding.activation?.source !== 'MANUAL' &&
            i?.attempts[0]?.state !== 'REVIEW',
          free: amount === 0n,
          history: i?.attempts.map((x) => ({ date: x.createdAt, state: x.state })) || [],
          receipt: p
            ? {
                id: p.id,
                verified: p.verifiedAt,
                amount: displayMinor(p.captured, p.currency),
                start: p.period?.startsAt,
                end: p.period?.endsAt,
                refunds: p.requests
                  .filter((x) => x.record)
                  .map((x) => ({
                    amount: displayMinor(x.record.refunded, p.currency),
                    date: x.record.verifiedAt,
                    reference: x.record.providerRefund,
                  })),
              }
            : null,
        };
      }
      return {
        marketplace:await marketplace(tx),
        reference: quote.reference,
        issuedAt: quote.issuedAt,
        agreement,
        state: quote.state === 'ISSUED' && r.expiresAt <= now ? 'EXPIRED' : quote.state,
        application: { business: r.business, contact: r.contact, email: session.recipient },
        revision: {
          id: r.id,
          number: r.number,
          business: r.business,
          contact: r.contact,
          pricing: r.pricing,
          termsVersion: r.termsVersion,
          termsText: r.termsText,
          expiresAt: r.expiresAt,
        },
      };
    });
    return success(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const raw = await readBody(request, 'commercialRequest');
    if (raw instanceof Response) return raw;
    const limited = await limit(
      request,
      ['exchange', 'owner'].includes(raw.action) ? 'commercialAccess' : 'commercialDecision'
    );
    if (limited) return limited;
    const parsed = commands.safeParse(raw);
    if (!parsed.success) return failure('Check your code, confirmation or password.', 400);
    const input = parsed.data;
    if(input.action==='shortlist'){
      return success(await prisma.$transaction(async tx=>{
        const {session,quote}=await sessionContext(tx,request);
        const {definitions,offers}=await marketplace(tx);
        const choices=new Set([...definitions.map(x=>x.kind),...offers.map(x=>x.id)]);
        if(!input.items.every(k=>choices.has(k))||new Set(input.items).size!==input.items.length)throw blocked();
        await record(tx,session.customerId,quote.leadId,'SERVICE_REQUEST',{revisionId:session.revisionId,items:input.items});
        return {recorded:true};
      }));
    }
    if (input.subscriptionId) {
      const { row, c } = await prisma.$transaction(async (tx) => {
        const c = await approved(tx);
        if (!c) throw blocked();
        return { row: await customerChange(tx, c, input, await sessionContext(tx, request)), c };
      });
      try {
        return success(row ? navigation(await setupRedirect(prisma, c, row)) : { recorded: true }, {
          headers: { 'Cache-Control': 'private, no-store' },
        });
      } catch {
        return failure('Refresh your subscription before retrying.', 409);
      }
    }
    if (input.action === 'checkout') {
      const c = await approved(prisma);
      if (!c) return failure('Sandbox unavailable', 503);
      try {
        const a = await prisma.$transaction(async (tx) =>
          reserve(tx, c, input.agreementId, await sessionContext(tx, request))
        );
        return success(navigation(await redirectToCheckout(prisma, c, a)), {
          headers: { 'Cache-Control': 'private, no-store' },
        });
      } catch {
        return failure('This agreement is unavailable for checkout. Refresh your payment history.', 409);
      }
    }
    if (input.action === 'logout') {
      const token = request.cookies.get(customerCookie)?.value;
      if (token)
        await prisma.$transaction(async (tx) => {
          const session = await tx.commercialSession.findUnique({
            where: { digest: digest(token) },
            include: { revision: { select: { quotation: { select: { leadId: true } } } } },
          });
          if (!session) return;
          const leadId = session.revision.quotation.leadId;
          await lockLead(tx, leadId);
          const result = await tx.commercialSession.updateMany({
            where: { digest: session.digest, revokedAt: null },
            data: { revokedAt: await databaseTime(tx) },
          });
          if (result.count)
            await record(tx, session.customerId, leadId, 'CUSTOMER_LOGOUT', { revisionId: session.revisionId });
        });
      const response = success({ signedOut: true });
      response.cookies.set(customerCookie, '', { ...options, maxAge: 0 });
      return response;
    }
    if (['exchange', 'owner'].includes(input.action)) {
      if (input.action === 'owner') {
        const check = await prisma.commercialInvite.findFirst({
          where: { digest: digest(input.code), purpose: 'OWNER', usedAt: null, revokedAt: null },
          select: { id: true },
        });
        if (!check) throw blocked();
        input.passwordHash = await hashRestaurantStaffPassword(input.password);
      }
      const result = await prisma.$transaction((tx) => redeem(tx, input));
      if (result.owner) return success({ pending: result.pending });
      const response = success({ verified: true });
      response.cookies.set(customerCookie, result.token, { ...options, maxAge: 1800 });
      return response;
    }
    const result = await prisma.$transaction(async (tx) => {
      const { session, now, quote } = await sessionContext(tx, request);
      const r = quote.revision;
      if (input.revisionId !== r.id) throw blocked();
      const accept = input.action === 'accept';
      const state = accept ? 'ACCEPTED' : 'DECLINED';
      if (quote.state === state) return { state, duplicate: true };
      if (quote.state !== 'ISSUED' || r.expiresAt <= now) throw blocked();
      if (accept) {
        await checkOffers(tx,r.pricing);
        if(r.modules.length||!standalone(r.pricing.market))validateSet(graph(await tx.commercialModule.findMany()), r.modules);
        await tx.agreement.create({
          data: {
            revisionId: r.id,
            recipient: session.recipient,
            customerId: session.customerId,
            acceptedAt: now,
            termsVersion: r.termsVersion,
            pricing: r.pricing,
            modules: r.modules,
          },
        });
      }
      await setState(tx, quote, state, state, session.customerId, now);
      return { state };
    });
    return success(result);
  } catch (error) {
    return handleApiError(error);
  }
}
