import {effectiveModules} from './effective';
export {effectiveModules};
import 'server-only';
import { cache } from 'react';
import { prisma } from './prisma';
import { blocked } from './module-policy';
import { publicRestaurant } from './tenant-policy';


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
