import {changeBooking} from '../../../../../lib/booking';
import { tenantWrite } from '../../../../../lib/tenant-write';
import { checkOrigin, readBody } from '../../../../../lib/request-policy';
export const dynamic = 'force-dynamic';

import { z } from 'zod';
import { failure, handleApiError, success } from '../../../../../lib/api-response';
import { prisma } from '../../../../../lib/prisma';
import { normalizeReservation, RESERVATION_STATUSES } from '../../../../../lib/reservations';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';
import { TENANT_AUDIT_ACTIONS, createTenantAuditLog } from '../../../../../lib/tenant-audit';

const updateSchema = z.object({
  restaurantSlug: z.string().trim().min(1),
  status: z.enum(RESERVATION_STATUSES),
});

export async function PUT(request, { params: pendingParams }) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return failure('Invalid reservation update', 400, { details: parsed.error.flatten() });
    }

    const staff = await requireRestaurantStaffAccess(request, parsed.data.restaurantSlug, { write: true });
    const existingReservation = await prisma.reservation.findFirst({
      where: { id: params.id, restaurantId: staff.restaurantId },
      select: { id: true, status: true, reference: true },
    });
    if (!existingReservation) return failure('Reservation not found', 404);

    const reservation=await tenantWrite(staff,tx=>changeBooking(tx,staff.restaurantId,params.id,parsed.data.status,existingReservation.status));

    await createTenantAuditLog({
      staff,
      request,
      action: TENANT_AUDIT_ACTIONS.RESERVATION_STATUS_UPDATED,
      entityType: 'RESERVATION',
      entityId: reservation.id,
      summary: `Updated reservation ${reservation.reference} status`,
      metadata: {
        reference: reservation.reference,
        beforeStatus: existingReservation.status,
        afterStatus: reservation.status,
      },
    });

    return success({ reservation: normalizeReservation(reservation) });
  } catch (error) {
    return handleApiError(error);
  }
}
