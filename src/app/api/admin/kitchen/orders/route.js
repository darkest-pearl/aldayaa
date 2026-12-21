import { demoDenied } from '../../../../../lib/entitlements';
export const dynamic = "force-dynamic";
import { requireAdmin } from '../../../../../lib/auth';
import { handleApiError, success } from '../../../../../lib/api-response';
import { FEATURE_KEYS } from '../../../../../lib/features';
import { requireFeatureEnabled } from '../../../../../lib/module-access';
import { prisma } from '../../../../../lib/prisma';
import { ORDER_STATUSES } from '../../../../../lib/order-status';
import { getRestaurantProfile } from '../../../../../lib/restaurant-profile';
import { withDemoRestaurantWhere } from '../../../../../lib/restaurants';

export async function GET(request) {
  const unavailable = await demoDenied('KITCHEN_QUEUE');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const profile = await getRestaurantProfile({ fallbackOnError: false });
    requireFeatureEnabled(profile, FEATURE_KEYS.KITCHEN_QUEUE);

    const orders = await prisma.order.findMany({
      where: withDemoRestaurantWhere({
        status: {
          in: [ORDER_STATUSES.NEW, ORDER_STATUSES.IN_PROGRESS, ORDER_STATUSES.ACCEPTED, ORDER_STATUSES.READY],
          notIn: [ORDER_STATUSES.COMPLETED, ORDER_STATUSES.CANCELLED],
        },
      }),
      orderBy: [
        { status: 'asc' },
        { createdAt: 'asc' },
      ],
      include: { items: { where: withDemoRestaurantWhere() }, table: true },
    });

    return success({ orders });
  } catch (error) {
    return handleApiError(error);
  }
}
