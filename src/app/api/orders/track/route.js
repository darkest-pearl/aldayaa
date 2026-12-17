import { demoOrderProof } from '../../../../lib/demo-order-support';
import { readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { prisma } from '../../../../lib/prisma';
import { success, failure } from '../../../../lib/api-response';
import { demoAcceptsPublicRequests, withDemoRestaurantWhere } from '../../../../lib/restaurants';

export async function POST(request) {
  const body = await readBody(request, 'tracking');
  if (body instanceof Response) return body;
  const proof = demoOrderProof.safeParse(body);
  if (!proof.success) return failure('Order not found', 404);

  try {
    if (!await demoAcceptsPublicRequests('ONLINE_ORDERING')) return failure('Order not found', 404);
    const order = await prisma.order.findFirst({
      where: withDemoRestaurantWhere(proof.data),
      select: { reference: true, status: true, createdAt: true, deliveryType: true },
    });
    if (!order) return failure('Order not found', 404);
    return success({ order });
  } catch {
    return failure('Tracking unavailable', 503);
  }
}
