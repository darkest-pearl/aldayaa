import {changeBooking} from '../../../../lib/booking';
import { publicWrite } from '../../../../lib/entitlements';
import { readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../../lib/prisma';
import { success, failure } from '../../../../lib/api-response';
import { demoAcceptsPublicRequests, withDemoRestaurantWhere } from '../../../../lib/restaurants';

const cancelSchema = z.object({
  reference: z.string().trim().min(3).max(100),
  phone: z.string().trim().min(4).max(60),
});

export async function POST(request) {
  try {
    const body = await readBody(request, 'cancellation');
    if (body instanceof Response) return body;
    const parsed = cancelSchema.safeParse(body);

    if (!parsed.success) {
      return failure('Reservation reference and phone number are required', 400);
    }

    const { reference, phone } = parsed.data;

    if (!await demoAcceptsPublicRequests('RESERVATIONS')) return failure('Reservation not found', 404);
    const reservation = await prisma.reservation.findFirst({
      where: withDemoRestaurantWhere({ reference }),
    });

    if (!reservation) return failure('Reservation not found', 404);

    if (reservation.phone !== phone) {
      return failure('Phone number does not match reservation', 400);
    }

    if (reservation.status === 'CANCELLED') {
      return failure('Reservation already cancelled', 400);
    }

    const reservationDateTime = new Date(reservation.date);
    if (reservationDateTime && reservationDateTime < new Date()) {
      return failure('Past reservations cannot be cancelled', 400);
    }

    await publicWrite('demo-restaurant', 'RESERVATIONS',tx=>changeBooking(tx,'demo-restaurant',reservation.id,'CANCELLED',reservation.status));

    return success({ cancelled: true });
  } catch (error) {
    if (error?.code === 'FORBIDDEN') return failure('Restaurant unavailable', 403);
    console.error('Reservation cancellation error:');
    return failure('Unable to cancel reservation', 500);
  }
}
