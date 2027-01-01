import { externalDesk } from './integrations';
import { prisma } from './prisma';
import { effectiveModules } from './entitlements';
import { operationAllowed, blocked } from './module-policy';

// Lock lifecycle before account, then application rows. Never trust a prior UI decision.
export async function lockTenantWrite(tx, staff) {
  const [restaurant] = await tx.$queryRaw`SELECT id, slug, status FROM "Restaurant"
    WHERE id = ${staff.restaurantId} FOR SHARE`;
  const [user] =
    await tx.$queryRaw`SELECT role, permissions, email, "sessionVersion", "isActive" FROM "RestaurantUser"
    WHERE id = ${staff.id} AND "restaurantId" = ${staff.restaurantId} FOR SHARE`;
  if (
    restaurant?.status !== 'ACTIVE' ||
    restaurant.slug !== staff.restaurantSlug ||
    !user?.isActive ||
    user.sessionVersion !== staff.sessionVersion ||
    user.role !== staff.role ||
    (['agents','assistant', 'workforce', 'finance', 'service'].includes(staff.operation) &&
      JSON.stringify(user.permissions) !== JSON.stringify(staff.permissions)) ||
    user.email.toLowerCase() !== staff.email ||
    !['OWNER', 'MANAGER', 'OPERATOR'].includes(user.role)
  ) {
    throw Object.assign(new Error('Access changed'), { code: 'FORBIDDEN' });
  }
  if (staff.operation === 'agents' || staff.operation === 'assistant' || staff.operation === 'service' || staff.operation === 'workforce' || staff.operation === 'finance')
    await tx.$queryRaw`SELECT id FROM "RestaurantProfile" WHERE "restaurantId"=${staff.restaurantId} FOR SHARE`;
  const modules = await effectiveModules(tx, staff.restaurantId);
  if(staff.operation==='agents' && staff.standalone && user.role==='OWNER' && await externalDesk(tx,staff.restaurantId))return modules;
  if (!operationAllowed(staff.operation, modules, user.role, true, user.permissions)) throw blocked();
  return modules;
}

export function tenantWrite(staff, apply) {
  return prisma.$transaction(async (tx) => {
    await lockTenantWrite(tx, staff);
    return apply(tx);
  });
}
