import {receiveAll} from '../../../../../../lib/supply';
import { lockTenantWrite } from '../../../../../../lib/tenant-write';
import { checkOrigin, readBody } from '../../../../../../lib/request-policy';
export const dynamic = 'force-dynamic';

import { z } from 'zod';
import { failure, handleApiError, success } from '../../../../../../lib/api-response';
import {
  normalizeInventoryItem,
  normalizeInventoryMovement,
} from '../../../../../../lib/inventory';
import {
  normalizePurchaseRequest,
} from '../../../../../../lib/purchase-requests';
import { prisma } from '../../../../../../lib/prisma';
import { requireRestaurantStaffAccess } from '../../../../../../lib/restaurant-staff-access';
import { TENANT_AUDIT_ACTIONS, createTenantAuditLog } from '../../../../../../lib/tenant-audit';



const receivePurchaseRequestSchema = z.object({
  restaurantSlug: z.string().trim().min(1),
});

export async function POST(request, { params: pendingParams }) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = receivePurchaseRequestSchema.safeParse(body);
    if (!parsed.success) {
      return failure('Invalid purchase receive payload', 400, { details: parsed.error.flatten() });
    }

    const staff = await requireRestaurantStaffAccess(request, parsed.data.restaurantSlug, { write: true });
    const { receivedPurchaseRequest, movements, updatedItems } = await prisma.$transaction(async (tx) => {
      await lockTenantWrite(tx, staff);
      return receiveAll(tx,staff,params.id);
    });

    await createTenantAuditLog({
      staff,
      request,
      action: TENANT_AUDIT_ACTIONS.PURCHASE_REQUEST_RECEIVED,
      entityType: 'PURCHASE_REQUEST',
      entityId: receivedPurchaseRequest.id,
      summary: `Received purchase request ${receivedPurchaseRequest.reference}`,
      metadata: {
        reference: receivedPurchaseRequest.reference,
        status: receivedPurchaseRequest.status,
        movementCount: movements.length,
        updatedItemCount: updatedItems.length,
      },
    });

    return success({
      purchaseRequest: normalizePurchaseRequest(receivedPurchaseRequest),
      movements: movements.map(normalizeInventoryMovement),
      items: updatedItems.map(normalizeInventoryItem),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
