import { demoModules } from '../../../../lib/entitlements';
import { withDemoRestaurantWhere } from '../../../../lib/restaurants';
export const dynamic = "force-dynamic";
import { prisma } from '../../../../lib/prisma';
import { requireAdmin } from '../../../../lib/auth';
import { handleApiError, failure, success } from '../../../../lib/api-response';

export async function GET(request) {
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const modules = await demoModules();
    if (!modules.has('INSIGHTS')) return failure('Module unavailable', 403);
    const stats = await getStats(modules.has('GALLERY'));
    return success({ stats });
  } catch (error) {
    return handleApiError(error);
  }
}

async function getStats(showGallery) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  return {
    reservationsToday: await prisma.reservation.count({
      where: withDemoRestaurantWhere({
        date: {
          gte: startOfToday,
          lte: endOfToday,
        },
      }),
    }),
    ordersToday: await prisma.order.count({
      where: withDemoRestaurantWhere({
        createdAt: {
          gte: startOfToday,
          lte: endOfToday,
        },
      }),
    }),
    menuCount: await prisma.menuItem.count({ where: withDemoRestaurantWhere() }),
    photoCount: showGallery ? await prisma.photo.count({ where: withDemoRestaurantWhere() }) : null,
  };
}
