import { availablePolicies, resolvePolicies } from '../../../../lib/platform-versions';
import { flushSynthetic } from '../../../../lib/delivery';
import { quotePermission } from '../../../../lib/permissions';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../../../lib/prisma';
import { requireOperator } from '../../../../lib/auth';
import { success, failure, handleApiError } from '../../../../lib/api-response';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
import { graph, blocked, invalid, validateSet } from '../../../../lib/module-policy';
import { estimate, publishedCatalog } from '../../../../lib/commercial';
import { standalone } from '../../../../lib/integration-registry';
import { selections, offerLines, checkOffers, publicOffers } from '../../../../lib/service-market';
import { quotePricing } from '../../../../lib/quote-pricing';
import { authorizeAdmin, lockLead, currentQuote, databaseTime, invite, invalidate,
  record, setState, deliveryReady } from '../../../../lib/commercial-identity';
import { onboardingStep } from '../../../../lib/onboarding';

const id = z.string().trim().min(1).max(128);
const money = z.string().max(24);
const scope = z.object({ leadId: id, revisionId: id.nullable() });
const command = z.discriminatedUnion('action', [
  scope.extend({ action: z.literal('review'), stage: z.enum(['UNDER_REVIEW','REQUIREMENTS_CONFIRMED','CLOSED']),
    requirements: z.string().trim().min(1).max(3000) }),
  scope.extend({ action: z.enum(['preview','draft']), currency: z.string().length(3),
    packageVersionId: id.nullable(), interval: z.enum(['MONTHLY','ANNUAL']),
    lines: z.array(z.object({ key: id, setup: money, recurring: money })).max(32),
    offers: selections, setupDiscount: money, recurringDiscount: money, taxPolicyId: id,
    expiresAt: z.iso.datetime(), termsPolicyId: id }).strict(),
  scope.extend({ action: z.enum(['approve','issue','withdraw','expire','invite','revoke','owner']) }),
  scope.extend({ action: z.literal('prepare'), name: z.string().trim().min(2).max(120),
    slug: z.string().max(64), color: z.string().regex(/^#[0-9a-f]{6}$/i) }),
  scope.extend({ action: z.literal('provision'), expected: z.iso.datetime(), slug: id }),
]);

export async function GET(request) {
  try {
    const operator = await requireOperator(request, 'quotes');
    const params = new URL(request.url).searchParams;
    const leadId = params.get('lead');
    const skip = Math.min(500, Math.max(0, parseInt(params.get('page'), 10) || 0)) * 20;
    if (!leadId) {
      const applications = await prisma.gatewayLead.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip, take: 20, select: { id: true, restaurantName: true, commercialStage: true, createdAt: true } });
      return success({ applications });
    }
    const lead = await prisma.gatewayLead.findUnique({ where: { id: leadId } });
    if (!lead) return failure('Application unavailable', 404);
    const [quote, catalog, history, matches, existingCustomer] = await Promise.all([
      prisma.$transaction(async tx => {
        await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
        return currentQuote(tx, leadId);
      }), publishedCatalog(),
      prisma.commercialAudit.findMany({ where: { subject: leadId }, take: 20, skip,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
      prisma.gatewayLead.findMany({ where: { id: { not: leadId }, OR: [
        ...(lead.email ? [{ email: { equals: lead.email, mode: 'insensitive' } }] : []), { phone: lead.phone },
      ] }, take: 10, select: { id: true, restaurantName: true, commercialStage: true } }),
      lead.email ? prisma.commercialCustomer.findUnique({ where: { email: lead.email.toLowerCase() }, select: { id: true } }) : null,
    ]);
    const agreement = quote && await prisma.agreement.findUnique({ where: { revisionId: quote.revision.id },
      select: { id: true, acceptedAt: true, onboarding: {include:{activation:{select:{source:true,expiresAt:true}}}} } });
    const past = quote && await prisma.quoteRevision.findMany({ where: { quotationId: quote.id }, take: 20, skip,
      orderBy: { number: 'desc' } });
    return success({ ...await availablePolicies(prisma), offers:await publicOffers(prisma), permissions:operator.groups, lead, quote, history, matches, existingCustomer: Boolean(existingCustomer), agreement,
      past: past || [], ...catalog, delivery: deliveryReady(lead.email || '') });
  } catch (error) { return handleApiError(error); }
}

async function apply(tx, body, actorId, control) {
  const { leadId, action } = body;
  const lead = await lockLead(tx, leadId);
  const quote = await currentQuote(tx, leadId);
  const previous = quote?.revision;
  const now = await databaseTime(tx);
  if ((previous?.id ?? null) !== body.revisionId) invalid('Quote changed. Reload before continuing.');
  if (action === 'review') {
    if (['ISSUED','ACCEPTED','DRAFT','REVIEWED'].includes(quote?.state) || lead.commercialStage === 'CLOSED') throw blocked();
    await tx.gatewayLead.update({ where: { id: leadId }, data: { requirements: body.requirements, commercialStage: body.stage } });
    await record(tx, actorId, leadId, body.stage, { prior: lead.commercialStage });
    return { stage: body.stage };
  }
  if (action === 'draft' || action === 'preview') {
    if (!control && ['REVIEWED','ISSUED'].includes(quote?.state)) throw blocked();
    if (!['REQUIREMENTS_CONFIRMED','QUOTED'].includes(lead.commercialStage) || lead.status === 'ARCHIVED') invalid('Confirm requirements on an open application first');
    if (!z.email().safeParse(lead.email).success) invalid('An applicant email is required for secure delivery');
    const expiresAt = new Date(body.expiresAt);
    if (expiresAt <= now) invalid('Choose a future expiry');
    const catalog = graph(await tx.commercialModule.findMany());
    const policy = await resolvePolicies(tx, body);
    const market = await offerLines(tx,body.offers,body.currency,body.interval,body.lines);
    const pricing = quotePricing({ ...body, ...policy }, catalog,market);
    if (body.packageVersionId) {
      if(!body.lines.length)throw blocked();
      const base = await estimate(tx, body.packageVersionId, []);
      if (base.indicativePricing.currency !== body.currency) invalid('Package currency mismatch');
      pricing.packageName = base.indicativePricing.name;
      pricing.packageRevision = base.indicativePricing.version;
    }
    if (action === 'preview') return { pricing };
    const number = (quote?.number || 0) + 1;
    const root = quote ? await tx.quotation.update({ where: { id: quote.id }, data: { number, state: 'DRAFT', issuedAt: null, recoveryEnabled:false } })
      : await tx.quotation.create({ data: { leadId, number, state: 'DRAFT', reference: 'Q-' + randomUUID() } });
    const revision = await tx.quoteRevision.create({ data: { quotationId: root.id, number, actorId,
      replacesId: previous?.id, recipient: lead.email.toLowerCase(), business: lead.restaurantName, contact: lead.contactName,
      modules: pricing.items.map(line => line.key), pricing, currency: body.currency, interval: body.interval, expiresAt,
      packageVersionId: body.packageVersionId, termsPolicyId: body.termsPolicyId, taxPolicyId: body.taxPolicyId,
      termsVersion: policy.termsVersion, termsText: policy.termsText } });
    if (previous) {
      await invalidate(tx, previous.id, now);
      await record(tx, actorId, leadId, 'SUPERSEDED', { revisionId: previous.id, replacement: revision.id, previous: quote.state });
    }
    await tx.gatewayLead.update({ where: { id: leadId }, data: { commercialStage: 'REQUIREMENTS_CONFIRMED' } });
    await record(tx, actorId, leadId, 'DRAFT', { revisionId: revision.id, number });
    return { revisionId: revision.id, pricing };
  }
  if (!quote) throw blocked();
  if (action === 'revoke') {
    await tx.quotation.update({where:{id:quote.id},data:{recoveryEnabled:false}});
    await invalidate(tx, previous.id, now);
    await tx.onboarding.updateMany({ where: { revisionId: previous.id, state: 'INVITED' }, data: { state: 'PREPARED' } });
    await record(tx, actorId, leadId, 'ACCESS_REVOKED', { revisionId: previous.id });
    return { revoked: true };
  }
  if (['prepare','provision','owner'].includes(action)) return onboardingStep(tx, actorId, quote, body);
  if (action === 'invite' && ['ISSUED','ACCEPTED'].includes(quote.state)) {
    if (quote.state === 'ISSUED' && previous.expiresAt <= now) invalid('This quotation has expired');
    await tx.quotation.update({where:{id:quote.id},data:{recoveryEnabled:true}});
    await invite(tx, { purpose: 'QUOTE', deadline:quote.state==='ISSUED'?previous.expiresAt:null, recipient: previous.recipient, revisionId: previous.id, actorId, subject: leadId });
    return { invited: true };
  }
  if (!['ISSUED','DRAFT','REVIEWED'].includes(quote.state)) throw blocked();
  if (action === 'withdraw' || action === 'expire') {
    if (action === 'expire' && previous.expiresAt > now) invalid('Quote is still valid');
    await invalidate(tx, previous.id, now);
    await setState(tx, quote, action === 'withdraw' ? 'WITHDRAWN' : 'EXPIRED', 'REQUIREMENTS_CONFIRMED', actorId, now);
    return { saved: true };
  }
  if (previous.expiresAt <= now || lead.status === 'ARCHIVED') invalid('Review expiry and application status');
  if (!((action === 'approve' && quote.state === 'DRAFT') || (action === 'issue' && quote.state === 'REVIEWED'))) throw blocked();
  if (action==='issue' && process.env.COMMERCIAL_ISSUANCE_APPROVED!=='true') throw blocked();
  await resolvePolicies(tx, previous);
  await checkOffers(tx,previous.pricing);
  if (previous.expiresAt <= await databaseTime(tx)) throw blocked();
  if(previous.modules.length||!standalone(previous.pricing.market))validateSet(graph(await tx.commercialModule.findMany()), previous.modules);
  await setState(tx, quote, action === 'issue' ? 'ISSUED' : 'REVIEWED',
    action === 'issue' ? 'QUOTED' : 'REQUIREMENTS_CONFIRMED', actorId, now);
  return { saved: true };
}

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const admin = await requireOperator(request, 'quotes');
    const raw = await readBody(request);
    if (raw instanceof Response) return raw;
    const parsed = command.safeParse(raw);
    if (!parsed.success) return failure('Check fields, charges and policy references.', 400);
    const result = await prisma.$transaction(async tx => {
      await authorizeAdmin(tx, request, admin.id, quotePermission(parsed.data.action));
      return apply(tx, parsed.data, admin.id, admin.groups.includes('OWNER'));
    });
    if (['owner','invite'].includes(parsed.data.action)) await flushSynthetic(prisma);
    return success(result);
  } catch (error) {
    if (error.code === 'NO_DELIVERY') return failure('Secure delivery unavailable', 503);
    return handleApiError(error);
  }
}
