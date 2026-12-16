import { prisma } from './prisma';
import { getAdminFromRequest } from './auth';
import { publicModules } from './entitlements';
import { blocked } from './module-policy';

// Route-specific role checks run before this lock. The verified token also binds
// the role and version, so any intervening role change invalidates the request.
export async function lockDemoWrite(tx, request, key) {
  const modules = await publicModules('demo-restaurant', tx, true);
  if (!modules.has(key)) throw blocked();
  const actor = await getAdminFromRequest(request, tx);
  if (!actor) throw blocked();
  await tx.$queryRaw`SELECT id FROM "AdminUser" WHERE id=${actor.id} FOR SHARE`;
  if (!await getAdminFromRequest(request, tx)) throw blocked();
}
export function demoWrite(request, key, apply) {
  return prisma.$transaction(async tx => {
    await lockDemoWrite(tx, request, key);
    return apply(tx);
  });
}
