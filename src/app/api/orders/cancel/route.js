import { readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../../lib/prisma';
import { getRestaurantSettings } from '../../../../lib/restaurant-settings';
import { success, failure } from '../../../../lib/api-response';
import { withDemoRestaurantWhere } from '../../../../lib/restaurants';

const cancelSchema = z.object({ id: z.string().min(3) });

export async function POST(request) {
  try {
    const body = await readBody(request, 'cancellation');
    if (body instanceof Response) return body;
    const parsed = cancelSchema.safeParse(body);

    if (!parsed.success) {
      return failure('Invalid order reference', 400);
    }

    const { id } = parsed.data;

    const order = await prisma.order.findFirst({
      where: withDemoRestaurantWhere({ reference: id }),
    });

    if (!order) return failure('Order not found', 404);

    const settings = await getRestaurantSettings();
    const now = new Date();
    const minutesSincePlaced = (now - order.createdAt) / 60000;

    if (order.status === 'COMPLETED') return failure('Order already completed', 400);
    if (order.status === 'CANCELLED') return failure('Order already cancelled', 400);
    if (order.paidOnline && !settings.allowCancelPaid) return failure('Paid orders cannot be canceled', 400);
    if (order.status === 'IN_PROGRESS' && !settings.allowCancelInProgress)
      return failure('Order already in progress', 400);
    if (minutesSincePlaced > 30) return failure('Orders can only be canceled within 30 minutes', 400);

    const updated = await prisma.order.updateMany({
      where: withDemoRestaurantWhere({ id: order.id, status: order.status }),
      data: { status: 'CANCELLED' },
    });

    if (updated.count !== 1) return failure('Order not found', 404);

    const data = { cancelled: true };
    if (settings.cancellationFee > 0) {
      data.fee = settings.cancellationFee;
    }

    return success(data);
  } catch (error) {
    console.error('Order cancellation error:');
    return failure('Unable to cancel order', 500);
  }
}
