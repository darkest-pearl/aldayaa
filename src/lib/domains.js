import { domainToASCII } from 'node:url';
import { randomBytes } from 'node:crypto';
import { blocked } from './module-policy.js';

export function normalizeHost(value) {
  if (typeof value !== 'string' || value.length > 253 || !/^[\p{L}\p{N}.-]+$/u.test(value)) throw blocked();
  const host = domainToASCII(value.toLowerCase().replace(/\.$/, ''));
  if (
    !host ||
    host.length > 253 ||
    !host.includes('.') ||
    host.split('.').some((label) => !/^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(label)) ||
    !/[a-z]/.test(host.split('.').at(-1)) ||
    /(^|\.)(localhost|local|internal|invalid|vercel\.app)$/.test(host)
  )
    throw blocked();
  return host;
}
export function routes(env = process.env) {
  try {
    const pairs = JSON.parse(env.TENANT_DOMAIN_ROUTES || '{}');
    return Object.entries(pairs).filter(
      ([host, slug]) =>
        normalizeHost(host) === host &&
        typeof slug === 'string' &&
        /^[a-z0-9-]+$/.test(slug) &&
        slug !== 'demo-restaurant'
    );
  } catch {
    return [];
  }
}
export function eligible(host, slug, env = process.env) {
  const isolated =
    env.COMMERCIAL_TEST_IPC === 'isolated' &&
    !env.VERCEL &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(env.APP_ORIGIN) &&
    host.endsWith('.test');
  return (
    (isolated || (env.DOMAIN_ROUTING_APPROVED === 'true' && env.APP_ORIGIN?.startsWith('https://'))) &&
    routes(env).some(([h, s]) => host === h && s === slug)
  );
}
export async function mapped(db, host, slug) {
  if (!eligible(host, slug)) return false;
  const row = await db.tenantDomain.findFirst({
    where: {
      host,
      state: 'ACTIVE',
      verifiedAt: { gt: new Date(Date.now() - 30 * 86400000) },
      restaurant: { slug, type: 'CLIENT', status: 'ACTIVE' },
    },
    select: { id: true },
  });
  return !!row;
}
export async function claim(tx, staff, value) {
  const host = normalizeHost(value);
  const root = new URL(process.env.APP_ORIGIN).hostname;
  if (host === root || root.endsWith('.' + host) || host.endsWith('.' + root)) throw blocked();
  const restaurantId = staff.restaurantId;
  if ((await tx.tenantDomain.count({ where: { restaurantId, state: { not: 'REVOKED' } } })) >= 8) throw blocked();
  return tx.tenantDomain.create({ data: { restaurantId, host, challenge: randomBytes(24).toString('hex') } });
}
// Only an offline operator with a DNS proof provider can mark verification or activate.
export async function verifyOwnership(db, id, resolver, activate = false, env = process.env) {
  const row = await db.tenantDomain.findUniqueOrThrow({
    where: { id },
    include: { restaurant: { select: { slug: true } } },
  });
  if (row.state === 'REVOKED' || !['PENDING', 'VERIFIED', 'ACTIVE'].includes(row.state)) throw blocked();
  if (activate && (row.state === 'PENDING' || !eligible(row.host, row.restaurant.slug, env))) throw blocked();
  let answers;
  try {
    answers = await resolver('_aldayaa.' + row.host);
  } catch (e) {
    if (!['ENODATA', 'ENOTFOUND'].includes(e.code)) throw e;
    answers = [];
  }
  const verified = answers.some((parts) => parts.join('') === 'aldayaa=' + row.challenge);
  if (!verified) {
    await db.tenantDomain.updateMany({
      where: { id, updatedAt: row.updatedAt, state: 'ACTIVE' },
      data: { canonical: false, state: 'REVOKED' },
    });
    throw blocked();
  }
  const changed = await db.tenantDomain.updateMany({
    where: {
      id,
      restaurantId: row.restaurantId,
      updatedAt: row.updatedAt,
      state: row.state,
      challenge: row.challenge,
    },
    data: { verifiedAt: new Date(), state: activate || row.state === 'ACTIVE' ? 'ACTIVE' : 'VERIFIED' },
  });
  if (!changed.count) throw blocked();
}
