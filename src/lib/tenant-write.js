import { prisma } from './prisma';
import { effectiveModules } from './entitlements';
import { operationAllowed, blocked } from './module-policy';

// Lock lifecycle before account, then application rows. Never trust a prior UI decision.
export async function lockTenantWrite(tx, staff) {
  const [restaurant] = await tx.$queryRaw`SELECT id, slug, status FROM "Restaurant"
    WHERE id = ${staff.restaurantId} FOR SHARE`;
  const [user] = await tx.$queryRaw`SELECT role, email, "sessionVersion", "isActive" FROM "RestaurantUser"
    WHERE id = ${staff.id} AND "restaurantId" = ${staff.restaurantId} FOR SHARE`;
  if (restaurant?.status !== 'ACTIVE' || restaurant.slug !== staff.restaurantSlug ||
      !user?.isActive || user.sessionVersion !== staff.sessionVersion || user.role !== staff.role ||
      user.email.toLowerCase() !== staff.email || !['OWNER', 'MANAGER'].includes(user.role)) {
    throw Object.assign(new Error('Access changed'), { code: 'FORBIDDEN' });
  }
  const modules = await effectiveModules(tx, staff.restaurantId);
  if (!operationAllowed(staff.operation, modules, user.role, true)) throw blocked();
}

export function tenantWrite(staff, apply) {
  return prisma.$transaction(async tx => {
    await lockTenantWrite(tx, staff);
    return apply(tx);
  });
}
