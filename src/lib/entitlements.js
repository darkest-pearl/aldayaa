import { sandbox } from './payment-boundary.js';
import 'server-only';
import { cache } from 'react';
import { prisma } from './prisma';
import { graph, usable, blocked } from './module-policy';
import { publicRestaurant } from './tenant-policy';
import { normalizeEnabledFeatures } from './features';

export async function effectiveModules(db, restaurantId) {
  const boundary=sandbox();
  const demo = restaurantId === 'demo-restaurant';
  const rows = await db.$queryRaw`SELECT m.*, g."moduleKey" IS NOT NULL AS granted,
    p."enabledFeatures" AS preferences
    FROM "CommercialModule" m
    LEFT JOIN "RestaurantProfile" p ON p."restaurantId"=${restaurantId}
    LEFT JOIN "ModuleGrant" g ON g."restaurantId"=${restaurantId} AND g."moduleKey"=m.key
      AND (g.source NOT IN ('SANDBOX','RENEWAL') OR EXISTS (SELECT 1 FROM "PaymentSandbox" s WHERE s.id=${boundary?.id||''}
        AND s.merchant=${boundary?.merchant||''} AND s."databaseName"=current_database() AND s."databaseName"=${boundary?.databaseName||''}))
      AND g.state='ACTIVE' AND (g.source='DEMO')=${demo}
      AND g."startsAt" <= statement_timestamp()
      AND (g."expiresAt" IS NULL OR g."expiresAt" > statement_timestamp())`;
  const raw = rows[0]?.preferences;
  let prefs;
  try { prefs = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return new Set(); }
  if (!Array.isArray(prefs)) return new Set();
  return usable(graph(rows, demo), new Set(rows.filter(r => r.granted).map(r => r.key)),
    new Set(normalizeEnabledFeatures(prefs)));
}

// React memoization lasts only for the current server render. Writes always reload.
export const renderModules = cache(id => effectiveModules(prisma, id));
export async function publicModules(id, db = prisma, lock = false) {
  const restaurant = lock ? (await db.$queryRaw`SELECT id,slug,status FROM "Restaurant" WHERE id=${id} FOR SHARE`)[0]
    : await db.restaurant.findUnique({ where: { id }, select: { id: true, slug: true, status: true } });
  if (!publicRestaurant(restaurant)) return new Set();
  if (lock) await db.$queryRaw`SELECT id FROM "RestaurantProfile" WHERE "restaurantId"=${id} FOR SHARE`;
  return lock ? effectiveModules(db, id) : renderModules(id);
}

export async function publicWrite(id, key, operation) {
  return prisma.$transaction(async tx => {
    if (!(await publicModules(id, tx, true)).has(key)) throw blocked();
    return operation(tx);
  });
}

export const demoModules = cache(() => publicModules('demo-restaurant'));
export async function demoDenied(key) {
  const enabled = await demoModules();
  if (!enabled.has(key)) return Response.json({ success: false, error: 'Module unavailable' }, { status: 403 });
  return null;
}
