import { historyPage, historyResult } from '../../../../lib/tenant-history';
export const dynamic = 'force-dynamic';

import { handleApiError, success } from '../../../../lib/api-response';
import { prisma } from '../../../../lib/prisma';
import {
  getRestaurantSlugFromRequest,
  requireRestaurantStaffAccess,
} from '../../../../lib/restaurant-staff-access';
import { normalizeTenantOrders, TENANT_ORDER_INCLUDE } from '../../../../lib/tenant-orders';

export async function GET(request) {
  try {
    const restaurantSlug = getRestaurantSlugFromRequest(request);
    const staff = await requireRestaurantStaffAccess(request, restaurantSlug);
    const { page, boundary } = historyPage(request);
    const params = new URL(request.url).searchParams;
    const status = params.get('status');
    const orderContext = params.get('context');
    const rows = await prisma.order.findMany({
      where: { restaurantId: staff.restaurantId, ...boundary,
        ...(status && status !== 'ALL' ? { status } : {}),
        ...(orderContext && orderContext !== 'ALL' ? { orderContext } : {}),
      },
      ...page,
      include: TENANT_ORDER_INCLUDE,
    });

    const { records: orders, next } = historyResult(rows);
    return success({
      next,
      orders: normalizeTenantOrders(orders),
      staffRole: staff.role,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
