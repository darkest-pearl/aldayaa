import { guestRequest, intake } from '../../../lib/guest-service';
import { lockGuest } from '../../../lib/guest-policy';
import { publicModules } from '../../../lib/entitlements';
import { z } from 'zod';
import { checkOrigin, readBody } from '../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../lib/api-response';
import { prisma } from '../../../lib/prisma';
import { publicWrite } from '../../../lib/entitlements';
import { recordConsent, preference } from '../../../lib/operational-notices';
const schema = z
  .strictObject({
    restaurantSlug: z.string().trim().min(1).max(160),
    kind: z.enum(['ORDER', 'RESERVATION']),
    reference: z.string().trim().min(3).max(100),
    phone: z.string().trim().min(4).max(60),
    preference: preference.optional(),
    request: guestRequest.optional(),
  })
  .refine((b) => !!b.request !== !!b.preference);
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
    const result = await publicWrite(id, order ? 'ONLINE_ORDERING' : 'RESERVATIONS', async (tx) => {
      if (b.request) await lockGuest(tx, id);
      const where = { restaurantId: id, reference: b.reference, phone: b.phone };
      const row = await (order ? tx.order : tx.reservation).findFirstOrThrow({
        where: { ...where, ...(order && { orderSource: 'CUSTOMER' }) },
        select: { id: true, restaurantId: true, phone: true },
      });
      if (order) await tx.$queryRaw`SELECT id FROM "Order" WHERE id=${row.id} AND "restaurantId"=${id} FOR UPDATE`;
      else await tx.$queryRaw`SELECT id FROM "Reservation" WHERE id=${row.id} AND "restaurantId"=${id} FOR UPDATE`;
      const locked = await (order ? tx.order : tx.reservation).findFirstOrThrow({
        where: { ...where, id: row.id, ...(order && { orderSource: 'CUSTOMER' }) },
        select: { id: true, restaurantId: true, phone: true, status: true, version: true },
      });
      if (b.request) return intake(tx, locked, order, b.request, await publicModules(id, tx, true));
      await recordConsent(tx, locked, order, b.preference);
    });
    return success(result || { saved: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return handleApiError(e);
  }
}
