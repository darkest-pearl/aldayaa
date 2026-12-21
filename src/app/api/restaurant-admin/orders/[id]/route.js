import {transition} from '../../../../../lib/order-service';
import { lockTenantWrite } from '../../../../../lib/tenant-write';
import { checkOrigin, readBody } from '../../../../../lib/request-policy';
export const dynamic = 'force-dynamic';

import { z } from 'zod';
import { failure, handleApiError, success } from '../../../../../lib/api-response';
import { prisma } from '../../../../../lib/prisma';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';
import { TENANT_AUDIT_ACTIONS, createTenantAuditLog } from '../../../../../lib/tenant-audit';
import {
  isValidOrderStatus,
} from '../../../../../lib/order-status';
import { normalizeTenantOrder, TENANT_ORDER_INCLUDE } from '../../../../../lib/tenant-orders';

const updateSchema = z.object({
  restaurantSlug: z.string().trim().min(1),
  version:z.number().int().optional(),status: z.string().refine(isValidOrderStatus, 'Invalid order status'),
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
      return failure('Invalid order update', 400, { details: parsed.error.flatten() });
    }

    const staff = await requireRestaurantStaffAccess(request, parsed.data.restaurantSlug, { write: true });
    const {order,shortage,beforeStatus}=await prisma.$transaction(async tx=>{
      await lockTenantWrite(tx,staff);
      const change=await transition(tx,staff,{...parsed.data,id:params.id});
      if(change.shortage)return change;
      return {...change,order:await tx.order.findFirstOrThrow({where:{restaurantId:staff.restaurantId,id:params.id},include:TENANT_ORDER_INCLUDE})};
    });
    if(shortage)return failure('Stock shortage',409);

    await createTenantAuditLog({
      staff,
      request,
      action: TENANT_AUDIT_ACTIONS.ORDER_STATUS_UPDATED,
      entityType: 'ORDER',
      entityId: order.id,
      summary: `Updated order ${order.reference || order.id} status`,
      metadata: {
        reference: order.reference,
        beforeStatus,
        afterStatus: order.status,
      },
    });

    return success({ order: normalizeTenantOrder(order) });
  } catch (error) {
    return handleApiError(error);
  }
}
