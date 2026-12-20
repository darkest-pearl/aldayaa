import { z } from 'zod';
import { prisma } from '../../../../lib/prisma';
import { requireOperator } from '../../../../lib/auth';
import { authorizeAdmin, databaseTime, record } from '../../../../lib/commercial-identity';
import { groups, can } from '../../../../lib/permissions';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
import { success, failure, handleApiError } from '../../../../lib/api-response';
import { blocked, invalid } from '../../../../lib/module-policy';
import { issueTicket } from '../../../../lib/recovery';
import { flushSynthetic } from '../../../../lib/delivery';
import { versionChange, published } from '../../../../lib/platform-versions';
import { activate } from '../../../../lib/activation';
import { grantStatus } from '../../../../lib/grants';

const id = z.string().trim().min(1).max(128);
const list = z
  .array(z.enum(groups))
  .min(1)
  .max(groups.length)
  .refine((v) => new Set(v).size === v.length);
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('invite'), email: z.email().max(254).toLowerCase(), groups: list }),
  z.strictObject({ action: z.literal('access'), id, groups: list, active: z.boolean(), version: z.number().int() }),
  z.strictObject({ action: z.enum(['cancel', 'retry']), id }),
  z.strictObject({
    action: z.enum(['save', 'publish', 'retire', 'rollback']),
    kind: z.enum(['TERMS', 'TAX', 'SETTINGS', 'WEBSITE']),
    data: z.unknown().optional(),
    id: id.optional(),
    expected: id.nullable().optional(),
  }),
  z.strictObject({
    action: z.literal('activate'),
    leadId: id,
    revisionId: id,
    restaurantId: id,
    source: z.enum(['MANUAL', 'TRIAL']),
    reason: z.string().trim().min(8).max(300),
    keys: z
      .array(id)
      .min(1)
      .max(32)
      .refine((v) => new Set(v).size === v.length),
  }),
]);
const delivery = {
  id: true,
  subject: true,
  purpose: true,
  state: true,
  attempts: true,
  nextAt: true,
  expiresAt: true,
  createdAt: true,
};
const orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
async function customers(query, actor, page) {
  const search = query.get('search')?.trim().slice(0, 80);
  const stage = query.get('stage')?.slice(0, 32);
  const detail = can(actor.groups, 'quotes');
  const full = can(actor.groups, 'control');
  const leads = await prisma.gatewayLead.findMany({
    where: {
      ...(stage ? { commercialStage: stage } : {}),
      ...(search
        ? {
            OR: [
              { restaurantName: { contains: search, mode: 'insensitive' } },
              ...(detail
                ? [{ email: { equals: search, mode: 'insensitive' } }, { quotation: { reference: search } }]
                : []),
            ],
          }
        : {}),
    },
    ...page,
    orderBy,
    select: {
      id: true,
      restaurantName: true,
      commercialStage: true,
      createdAt: true,
      ...(detail
        ? { contactName: true, email: true, requirements: true, message: true, requestedModules: true }
        : {}),
      quotation: {
        select: {
          state: true,
          reference: detail,
          number: true,
          revisions: {
            take: 1,
            orderBy: { number: 'desc' },
            select: {
              id: true,
              modules: detail,
              agreements: {
                take: 1,
                select: {
                  id: true,
                  acceptedAt: true,
                  checkout: { select: { payment: { select: { period: { select: { endsAt: true,activation:{select:{subscription:{select:{through:true,state:true,enabled:true}}}} } } } } } },
                  customer: detail ? { select: { verifiedAt: true } } : false,
                  onboarding: {
                    select: {
                      state: true,
                      restaurantId: true,
                      activation: { select: { source: true, expiresAt: true } },
                      restaurant: {
                        select: {
                          status: true,
                          slug: true,
                          grants: detail
                            ? {
                                take: 50,
                                orderBy,
                                select: {
                                  moduleKey: true,
                                  state: true,
                                  startsAt: true,
                                  expiresAt: true,
                                  source: true,
                                },
                              }
                            : false,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  const ids = leads.map((l) => l.id);
  const [jobs, events, config] = await Promise.all([
    prisma.deliveryJob.findMany({ where: { subject: { in: ids } }, orderBy, take: 80, select: delivery }),
    detail
      ? prisma.commercialAudit.findMany({
          where: { subject: { in: ids } },
          orderBy,
          take: 100,
          select: { subject: true, action: true, createdAt: true },
        })
      : [],
    full ? published(prisma, 'SETTINGS') : null,
  ]);
  return {
    detail,
    full,
    trialDays: config?.trialDays,
    rows: leads.map((lead) => {
      const quote = lead.quotation;
      const revision = quote?.revisions[0];
      const agreement = revision?.agreements[0];
      const setup = agreement?.onboarding;
      const tenant = setup?.restaurant;
      const paidPeriod = agreement?.checkout?.payment?.period;
      const task = paidPeriod || setup?.activation
        ? 'Review access'
        : {
            OWNER_READY: 'Authorize activation',
            INVITED: 'Await owner setup',
            PREPARED: 'Invite first owner',
            RETRY: 'Resolve slug collision',
            PENDING: 'Prepare restaurant',
          }[setup?.state] ||
          (agreement
            ? 'Approve identity'
            : quote?.state === 'ISSUED'
              ? 'Await decision'
              : 'Review application and offer');
      return {
        ...lead,
        quotation: undefined,
        task,
        reference: quote?.reference,
        state: quote?.state,
        number: quote?.number,
        revisionId: detail ? revision?.id : undefined,
        keys: revision?.modules,
        acceptedAt: agreement?.acceptedAt,
        verifiedAt: agreement?.customer?.verifiedAt,
        agreementId: detail ? agreement?.id : undefined,
        setup: setup?.state,
        restaurantId: detail ? setup?.restaurantId : undefined,
        slug: tenant?.slug,
        status: tenant?.status,
        subscription:can(actor.groups,'billing')?paidPeriod?.activation?.subscription:undefined,
        activation: detail ? (paidPeriod ? {source:'SANDBOX',expiresAt:paidPeriod.activation?.subscription?.through||paidPeriod.endsAt} : setup?.activation) : undefined,
        grants: tenant?.grants?.map((g) => ({ ...g, state: grantStatus(g) })),
        events: events.filter((e) => e.subject === lead.id).slice(0, 8),
        jobs: jobs
          .filter((j) => j.subject === lead.id)
          .slice(0, 5)
          .map((j) => ({ purpose: j.purpose, state: j.state, createdAt: j.createdAt })),
      };
    }),
  };
}
export async function GET(request) {
  try {
    const query = new URL(request.url).searchParams;
    const kind = query.get('kind');
    const policy = ['TERMS', 'TAX'].includes(kind);
    const actor = await requireOperator(
      request,
      kind === 'customers' ? 'customers' : policy ? 'policy' : 'control'
    );
    const page = { take: 15, skip: Math.max(0, Math.min(500, parseInt(query.get('page'), 10) || 0)) * 15 };
    const control = can(actor.groups, 'control');
    let result;
    if (kind === 'customers') result = await customers(query, actor, page);
    else if (kind === 'operators') {
      const rows = await prisma.adminUser.findMany({
        where: { groups: { isEmpty: false } },
        ...page,
        orderBy,
        select: { id: true, email: true, groups: true, isActive: true, sessionVersion: true },
      });
      const pending = await prisma.securityTicket.findMany({
        where: { purpose: 'OPERATOR', revokedAt: null, usedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true, recipient: true, groups: true, expiresAt: true },
        orderBy: { expiresAt: 'desc' },
        ...page,
      });
      result = { rows, pending, actor: actor.id };
    } else if (kind === 'delivery') {
      result = { rows: await prisma.deliveryJob.findMany({ select: delivery, orderBy, ...page }) };
      result.alert =
        !!(await published(prisma, 'SETTINGS'))?.notifications && result.rows.some((j) => j.state === 'FAILED');
    } else if (policy || ['WEBSITE', 'SETTINGS'].includes(kind)) {
      const rows = await prisma.platformVersion.findMany({ where: { kind }, orderBy: { number: 'desc' }, ...page });
      const events = await prisma.commercialAudit.findMany({
        where: { subject: { in: rows.map((v) => v.id) } },
        take: 60,
        orderBy,
        select: { action: true, actorId: true, subject: true, createdAt: true },
      });
      const live = await prisma.platformVersion.findFirst({ where: { kind, state: 'PUBLISHED' } });
      const policies =
        kind === 'SETTINGS'
          ? await prisma.platformVersion.findMany({ where: { state: 'APPROVED' }, orderBy, take: 100 })
          : [];
      result = { rows, events, live, policies };
    } else return failure('Unknown view', 400);
    return success({ ...result, control }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return handleApiError(error);
  }
}

async function operate(tx, body, actorId) {
  const { action, id } = body;
  if (action === 'activate') return activate(tx, body, actorId);
  if (body.kind) return versionChange(tx, body, actorId);
  const now = await databaseTime(tx);
  if (action === 'invite') {
    if (await tx.adminUser.findFirst({ where: { email: { equals: body.email, mode: 'insensitive' } } }))
      invalid('Use a dedicated new address');
    return issueTicket(tx, { purpose: 'OPERATOR', recipient: body.email, groups: body.groups, sponsor: actorId });
  }
  if (action === 'access') {
    if (id === actorId) throw blocked();
    await tx.$queryRaw`SELECT id FROM "AdminUser" WHERE id=${id} FOR UPDATE`;
    const user = await tx.adminUser.findUnique({ where: { id } });
    if (!user?.groups.length || !user.mfaCipher || user.sessionVersion !== body.version) throw blocked();
    if (
      !(await tx.adminUser.count({
        where: {
          id: { not: id },
          role: 'ADMIN',
          isActive: true,
          groups: { has: 'OWNER' },
          mfaCipher: { not: null },
        },
      }))
    )
      throw blocked();
    await tx.adminUser.update({
      where: { id },
      data: { groups: body.groups, isActive: body.active, sessionVersion: { increment: 1 } },
    });
    await tx.securityTicket.updateMany({
      where: { OR: [{ sponsor: id }, { accountId: id }], usedAt: null, revokedAt: null },
      data: { revokedAt: now, pendingCipher: null },
    });
    await record(tx, actorId, id, body.active ? 'ACCESS_CHANGED' : 'DEACTIVATED', {
      prior: user.groups,
      groups: body.groups,
    });
  } else if (action === 'cancel') {
    const changed = await tx.securityTicket.updateMany({
      where: { id, purpose: 'OPERATOR', usedAt: null, revokedAt: null },
      data: { revokedAt: now, pendingCipher: null },
    });
    if (!changed.count) throw blocked();
    await record(tx, actorId, id, 'INVITATION_CANCELLED');
  } else if (action === 'retry') {
    const changed = await tx.deliveryJob.updateMany({
      where: {
        id,
        state: { in: ['QUEUED', 'FAILED'] },
        expiresAt: { gt: now },
        ciphertext: { not: null },
        attempts: { gt: 0, lt: 8 },
      },
      data: { state: 'QUEUED', nextAt: now },
    });
    if (!changed.count) throw blocked();
    await record(tx, actorId, id, 'RETRY_REQUESTED');
  } else throw blocked();
  return { saved: true };
}
export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const actor = await requireOperator(request, 'policy');
    const raw = await readBody(request);
    if (raw instanceof Response) return raw;
    const parsed = command.safeParse(raw);
    if (!parsed.success) return failure('Check required fields and authorized action', 400);
    const input = parsed.data;
    const permission = input.action === 'save' && ['TERMS', 'TAX'].includes(input.kind) ? 'policy' : 'control';
    if (!can(actor.groups,permission)) throw blocked();
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
      if (['invite', 'access', 'cancel'].includes(input.action))
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(8080)`;
      await authorizeAdmin(tx, request, actor.id, permission);
      return operate(tx, input, actor.id);
    });
    if (['invite', 'retry'].includes(input.action)) await flushSynthetic(prisma);
    return success(result);
  } catch (error) {
    if (error.code === 'NO_DELIVERY') return failure('Delivery not configured', 503);
    return handleApiError(error);
  }
}
