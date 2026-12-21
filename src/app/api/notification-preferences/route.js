import { z } from 'zod';
import { checkOrigin, readBody } from '../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../lib/api-response';
import { prisma } from '../../../lib/prisma';
import { publicWrite } from '../../../lib/entitlements';
import { recordConsent, preference } from '../../../lib/operational-notices';
const schema = z.strictObject({
  restaurantSlug: z.string().trim().min(1).max(160),
  kind: z.enum(['ORDER', 'RESERVATION']),
  reference: z.string().trim().min(3).max(100),
  phone: z.string().trim().min(4).max(60),
  preference,
});
export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const raw = await readBody(request, 'tracking');
    if (raw instanceof Response) return raw;
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return failure('Check inputs', 400);
    const b = parsed.data,
      order = b.kind === 'ORDER';
    const { id } = await prisma.restaurant.findUniqueOrThrow({
      where: { slug: b.restaurantSlug },
      select: { id: true },
    });
    await publicWrite(id, order ? 'ONLINE_ORDERING' : 'RESERVATIONS', async (tx) => {
      const where = { restaurantId: id, reference: b.reference, phone: b.phone };
      const row = await (order ? tx.order : tx.reservation).findFirstOrThrow({
        where: { ...where, ...(order && { orderSource: 'CUSTOMER' }) },
        select: { id: true, restaurantId: true, phone: true },
      });
      if (order) await tx.$queryRaw`SELECT id FROM "Order" WHERE id=${row.id} AND "restaurantId"=${id} FOR UPDATE`;
      else await tx.$queryRaw`SELECT id FROM "Reservation" WHERE id=${row.id} AND "restaurantId"=${id} FOR UPDATE`;
      await recordConsent(tx, row, order, b.preference);
    });
    return success({ saved: true });
  } catch (e) {
    return handleApiError(e);
  }
}
