import 'server-only';
import { graph, blocked, invalid, validateSet } from './module-policy';
import { normalizeEnabledFeatures } from './features';

export function grantStatus(row, now = new Date()) {
  if (row.state === 'REVOKED') return 'REVOKED';
  if (row.expiresAt && row.expiresAt <= now) return 'EXPIRED';
  if (row.state === 'ACTIVE' && row.startsAt > now) return 'SCHEDULED';
  return row.state;
}

// All grant changes serialize on this same row before touching configuration or grants.
export async function changeGrants(tx, body, actorId, activation = false) {
  await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
  const restaurantId = body.restaurantId;
  const [tenant] = await tx.$queryRaw`SELECT id,status,slug FROM "Restaurant" WHERE id=${restaurantId} FOR UPDATE`;
  if (!tenant) throw blocked();
  const demo = tenant.id === 'demo-restaurant' && tenant.slug === tenant.id;
  if (!demo && (tenant.id === 'demo-restaurant' || tenant.slug === 'demo-restaurant' || tenant.status === 'DEMO')) throw blocked();
  const catalog = graph(await tx.commercialModule.findMany(), demo);
  // Force a new parent tuple so pre-existing serializable snapshots conflict.
  await tx.restaurant.update({ where: { id: restaurantId }, data: { updatedAt: new Date() } });
  const [{ epoch }] = await tx.$queryRaw`SELECT floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint AS epoch`;
  const now = new Date(Number(epoch));
  let subject;
  let detail;
  if (body.action === 'grant') {
    if (!['TRIAL','DEMO','MANUAL'].includes(body.source)) throw blocked();
    if (!activation && await tx.onboarding.findUnique({where:{restaurantId}})) throw blocked();
    if ((body.source === 'DEMO') !== demo || !['ACTIVE','DEMO'].includes(tenant.status)) throw blocked();
    const startsAt = body.startsAt ? new Date(body.startsAt) : now;
    const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    if (!activation && await tx.onboarding.findUnique({where:{restaurantId}})) throw blocked();
    if ((body.source === 'TRIAL' && !expiresAt) || (expiresAt && (expiresAt <= startsAt || expiresAt <= now))) {
      invalid('Choose a future expiry after the start. Trials require expiry.');
    }
    const existing = await tx.moduleGrant.findMany({ where: {
      restaurantId, state: { in: ['ACTIVE','SUSPENDED'] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: startsAt } }],
      ...(expiresAt ? { startsAt: { lt: expiresAt } } : {}),
    }, take: 101 });
    if (existing.length > 100) invalid('Review grant schedule before assigning more access');
    if (existing.some(g => body.keys.includes(g.moduleKey))) invalid('An overlapping grant already exists');
    const covered = existing.filter(g => g.state === 'ACTIVE' && g.startsAt <= startsAt &&
      (!g.expiresAt || (expiresAt && g.expiresAt >= expiresAt))).map(g => g.moduleKey);
    const selected = new Set([...covered, ...body.keys]);
    // Validate only the requested dependency closure. A suspended unrelated grant
    // should not prevent restoration of its prerequisite.
    const needed = new Set();
    function include(key) {
      if (!selected.has(key) || !catalog.has(key)) invalid('Missing or unavailable prerequisite ' + key);
      needed.add(key);
      catalog.get(key).dependencies.forEach(include);
    }
    body.keys.forEach(include);
    validateSet(catalog, [...needed]);
    const profile = await tx.restaurantProfile.findUnique({ where: { restaurantId } });
    if (!profile) invalid('Initialize this restaurant first');
    const preferences = normalizeEnabledFeatures(profile.enabledFeatures);
    if (body.configure) await tx.restaurantProfile.update({ where: { restaurantId },
      data: { enabledFeatures: JSON.stringify([...new Set([...preferences, ...needed])]) } });
    const created = await tx.moduleGrant.createManyAndReturn({ data: body.keys.map(moduleKey => ({
      restaurantId, moduleKey, actorId, startsAt, expiresAt, state: 'ACTIVE', source: body.source, reason: body.reason,
    })), select: { id: true } });
    subject = created[0].id;
    detail = { ...body, ids: created.map(r => r.id) };
  } else {
    const grant = await tx.moduleGrant.findFirst({ where: { id: body.grantId, restaurantId } });
    if (!grant || ['REVOKED','EXPIRED'].includes(grantStatus(grant, now))) invalid('Grant unavailable');
    const state = { suspend: 'SUSPENDED', resume: 'ACTIVE', revoke: 'REVOKED' }[body.action];
    if (!state || state === grant.state) invalid('Invalid state change');
    if (state === 'ACTIVE') {
      if (['SANDBOX','RENEWAL'].includes(grant.source)) throw blocked();
      if (!['ACTIVE','DEMO'].includes(tenant.status) || !catalog.has(grant.moduleKey)) throw blocked();
      const parents = await tx.moduleGrant.findMany({ where: {
        restaurantId, state: 'ACTIVE', startsAt: { lte: grant.startsAt > now ? grant.startsAt : now },
        OR: [{ expiresAt: null }, ...(grant.expiresAt ? [{ expiresAt: { gte: grant.expiresAt } }] : [])],
      }, distinct: ['moduleKey'], select: { moduleKey: true }, take: 64 });
      const available = new Set(parents.map(g => g.moduleKey));
      const valid = k => available.has(k) && catalog.get(k).dependencies.every(valid);
      if (!catalog.get(grant.moduleKey).dependencies.every(valid)) invalid('Restore prerequisites first');
    }
    await tx.moduleGrant.update({ where: { id: grant.id, restaurantId }, data: { state } });
    subject = grant.id;
    detail = { key: grant.moduleKey, previous: grant.state, state, reason: body.reason };
  }
  await tx.commercialAudit.create({ data: { actorId, restaurantId, action: body.action, subject, detail } });
}
