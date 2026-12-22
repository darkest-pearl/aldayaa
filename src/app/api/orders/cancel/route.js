import {enqueueNotice} from '../../../../lib/operational-notices';
import { publicWrite } from '../../../../lib/entitlements';
import { readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { demoOrderProof } from '../../../../lib/demo-order-support';
import { prisma } from '../../../../lib/prisma';
import { getRestaurantSettings } from '../../../../lib/restaurant-settings';
import { success, failure } from '../../../../lib/api-response';
import { demoAcceptsPublicRequests, withDemoRestaurantWhere } from '../../../../lib/restaurants';

export async function POST(request) {
  try {
    const body = await readBody(request, 'cancellation');
    if (body instanceof Response) return body;
    const proof = demoOrderProof.safeParse(body);
    if (!proof.success) return failure('Order not found', 404);

    if (!await demoAcceptsPublicRequests('ONLINE_ORDERING')) return failure('Order not found', 404);
    const order = await prisma.order.findFirst({
      where: withDemoRestaurantWhere(proof.data),
      select: { id: true, createdAt: true, status: true, paidOnline: true },
    });

    if (!order) return failure('Order not found', 404);

    const settings = await getRestaurantSettings();
    const now = new Date();
    const minutesSincePlaced = (now - order.createdAt) / 60000;

    if (['COMPLETED','READY'].includes(order.status)) return failure('Order already completed', 400);
    if (order.status === 'CANCELLED') return failure('Order already cancelled', 400);
    if (order.paidOnline && !settings.allowCancelPaid) return failure('Paid orders cannot be canceled', 400);
    if (order.status === 'IN_PROGRESS' && !settings.allowCancelInProgress)
      return failure('Order already in progress', 400);
    if (minutesSincePlaced > 30) return failure('Orders can only be canceled within 30 minutes', 400);

    const updated = await publicWrite('demo-restaurant', 'ONLINE_ORDERING', async (prisma)=>{
 const changed=await prisma.order.updateMany({
      where: withDemoRestaurantWhere({ ...proof.data, id: order.id, status: order.status, paidOnline: order.paidOnline }),
      data: { status: 'CANCELLED',version:{increment:1},finishedAt:new Date() },
    });
 if(changed.count)await enqueueNotice(prisma,await prisma.order.findFirstOrThrow({where:{id:order.id,restaurantId:'demo-restaurant'}}),'ORDER_CANCELLED');
 return changed;
 });

    if (updated.count !== 1) return failure('Order not found', 404);

    const data = { cancelled: true };
    if (settings.cancellationFee > 0) {
      data.fee = settings.cancellationFee;
    }

    return success(data);
  } catch (error) {
    if (error?.code === 'FORBIDDEN') return failure('Restaurant unavailable', 403);
    console.error('Order cancellation error:');
    return failure('Unable to cancel order', 500);
  }
}
