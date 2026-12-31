import { marketAdmin,marketAdminView } from '../../../../lib/service-market';
import { authorizeAdmin } from '../../../../lib/commercial-identity';
import { z } from 'zod';
import { requireOperator } from '../../../../lib/auth';
import { prisma } from '../../../../lib/prisma';
import { success, failure, handleApiError } from '../../../../lib/api-response';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
import { packageData, present } from '../../../../lib/commercial';
import { changeGrants, grantStatus } from '../../../../lib/grants';
import { graph, invalid } from '../../../../lib/module-policy';

const id = z.string().trim().min(1).max(128);
const money = z.string().max(24);
const prices = z.object({ setup: money, monthly: money, annual: money });
const keys = z.array(id).min(1).max(32).refine(list => new Set(list).size === list.length);
const reason = z.string().trim().min(3).max(320);
const change = z.union([
  prices.extend({
    action: z.literal('save'), packageId: id.optional(), revision: z.number().int().positive().optional(),
    name: z.string().trim().min(2).max(90), description: z.string().trim().min(3).max(700),
    included: keys, options: z.record(id, prices), currency: z.string().length(3),
    available: z.boolean(), published: z.boolean(),
  }),
  z.object({ action: z.literal('archive'), packageId: id, revision: z.number().int().positive() }),
  z.object({ action: z.literal('grant'), restaurantId: id, keys, reason,
    source: z.enum(['TRIAL','MANUAL','DEMO']), configure: z.boolean().default(false),
    startsAt: z.iso.datetime().optional(), expiresAt: z.iso.datetime().optional() }),
  z.object({ action: z.enum(['suspend','resume','revoke']), restaurantId: id, grantId: id, reason }),
]);

export async function GET(request) {
  try {
    const operator = await requireOperator(request, 'catalog');
    const control = operator.groups.includes('OWNER');
    const query = new URL(request.url).searchParams;
    const restaurantId = query.get('restaurantId') || null;
    if(query.has('market'))return success(await marketAdminView(prisma,control,restaurantId,query),{headers:{'Cache-Control':'private, no-store'}});
    const search = query.get('search')?.trim().slice(0, 80);
    const page = key => Math.min(500, Math.max(0, Number.parseInt(query.get(key), 10) || 0)) * 25;
    const history = { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 25 };
    const [modules, products, restaurants, grants, audit] = await Promise.all([
      prisma.commercialModule.findMany({ orderBy: { key: 'asc' }, take: 100 }),
      prisma.commercialPackage.findMany({ take: 25, skip: page('packages'), orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        include: { versions: { take: 1, orderBy: { number: 'desc' } } } }),
      control ? prisma.restaurant.findMany({ take: 25, where: search ? { OR: [
        { slug: { contains: search, mode: 'insensitive' } }, { name: { contains: search, mode: 'insensitive' } }] } : {},
        orderBy: { slug: 'asc' }, select: { id: true, name: true, slug: true, status: true } }) : [],
      control && restaurantId ? prisma.$transaction(async tx => {
        await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
        return tx.moduleGrant.findMany({ where: { restaurantId }, ...history, skip: page('grants') });
      }) : [],
      control ? prisma.commercialAudit.findMany({ where: { restaurantId }, ...history, skip: page('audit') }) : [],
    ]);
    return success({ control, modules, restaurants, audit,
      packages: products.map(row => ({ ...present(row.versions[0]), archived: row.archived })),
      grants: grants.map(g => ({ ...g, status: grantStatus(g) })) });
  } catch (error) { if(error.name==='ZodError')return failure('Check service fields',400);return handleApiError(error); }
}

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const admin = await requireOperator(request, 'catalog');
    const raw = await readBody(request);
    if (raw instanceof Response) return raw;
    if(['OFFER','STATUS','PASS','RESTRICT'].includes(raw?.action)){
      return success(await prisma.$transaction(async tx=>{
        await authorizeAdmin(tx,request,admin.id,raw.action==='OFFER'?'catalog':'control');
        return marketAdmin(tx,admin.id,raw);
      }));
    }
    const parsed = change.safeParse(raw);
    if (!parsed.success) return failure('Invalid commercial change. Check dates, modules and amounts.', 400);
    const body = parsed.data;
    const result = await prisma.$transaction(async tx => {
      const actorId = admin.id;
      await authorizeAdmin(tx, request, actorId, ['save','archive'].includes(body.action) ? 'catalog' : 'control');
      if (!['save','archive'].includes(body.action)) {
        await changeGrants(tx, body, actorId);
        return { saved: true };
      }
      let product;
      const archive = body.action === 'archive';
      if (body.packageId) {
        if (!body.revision) invalid('Package revision required');
        const changed = await tx.commercialPackage.updateMany({
          where: { id: body.packageId, revision: body.revision, archived: false },
          data: archive ? { archived: true } : { revision: { increment: 1 } },
        });
        if (!changed.count) return null;
        product = { id: body.packageId, revision: body.revision + (archive ? 0 : 1) };
      } else {
        product = await tx.commercialPackage.create({ data: { revision: 1 } });
      }
      let version;
      if (!archive) {
        const catalog = graph(await tx.commercialModule.findMany());
        version = await tx.packageVersion.create({ data: {
          ...packageData(body, catalog), packageId: product.id, number: product.revision,
        } });
      }
      await tx.commercialAudit.create({ data: { actorId, action: body.action, subject: product.id,
        detail: { revision: product.revision, ...(version ? { versionId: version.id, name: version.name, published: version.published } : {}) } } });
      return version ? present(version) : { archived: true };
    });
    if (!result) return failure('This package changed. Reload and retry.', 409);
    return success(result);
  } catch (error) { if(error.name==='ZodError')return failure('Check service fields',400);return handleApiError(error); }
}
