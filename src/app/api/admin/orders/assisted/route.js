import { place, receipt } from '../../../../../lib/order-service';
import { demoWrite } from '../../../../../lib/demo-write';
import { demoDenied } from '../../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { requireAdmin } from '../../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../../lib/api-response';
import { prisma } from '../../../../../lib/prisma';
import { FEATURE_KEYS } from '../../../../../lib/features';
import { requireFeatureEnabled } from '../../../../../lib/module-access';
import { getRestaurantProfile } from '../../../../../lib/restaurant-profile';
import {  ORDER_SOURCES } from '../../../../../lib/order-status';
import {
  DEMO_RESTAURANT_ID,

  withDemoRestaurantWhere,
} from '../../../../../lib/restaurants';

const itemSchema = z.object({
  id: z.string().trim().min(1),
  preparationNotes:z.string().trim().max(240).optional(),
  quantity: z.coerce.number().int().min(1).max(99),
});

const assistedOrderSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional().nullable(),
  tableId: z.string().trim().min(1).optional().nullable(),
  tableSlug: z.string().trim().min(1).max(80).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  acceptedTax:z.string().max(100).optional(),locale:z.enum(["en","ar"]).optional(),submissionKey:z.uuid().optional(),discount:z.never().optional(),adjustment:z.never().optional(),
  items: z.array(itemSchema).min(1),
});

function cleanOptionalString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export async function POST(request) {
  const unavailable = await demoDenied('WAITER_ASSISTED_ORDERING');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const admin = await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const profile = await getRestaurantProfile({ fallbackOnError: false });
    requireFeatureEnabled(profile, FEATURE_KEYS.WAITER_ASSISTED_ORDERING);

    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = assistedOrderSchema.safeParse(body);

    if (!parsed.success) {
      return failure('Invalid assisted order payload', 400, { details: parsed.error.flatten() });
    }

    const requestedTableId = cleanOptionalString(parsed.data.tableId);
    const requestedTableSlug = cleanOptionalString(parsed.data.tableSlug);
    let tableContext = null;

    if (requestedTableId || requestedTableSlug) {
      tableContext = await prisma.restaurantTable.findFirst({
        where: withDemoRestaurantWhere({
          ...(requestedTableId ? { id: requestedTableId } : {}),
          ...(requestedTableSlug ? { slug: requestedTableSlug } : {}),
          isActive: true,
        }),
        select: { id: true, label: true, slug: true },
      });

      if (!tableContext) {
        return failure('Table ordering is not available for this table', 400);
      }
    }

    return await demoWrite(request, 'WAITER_ASSISTED_ORDERING', async (prisma) => {
      return success(receipt(await place(prisma,DEMO_RESTAURANT_ID,parsed.data,ORDER_SOURCES.STAFF_ASSISTED,tableContext,admin)));
    });
  } catch (error) {
    if(error?.quote)return failure('Confirm order',409,{quote:error.quote});
    return handleApiError(error);
  }
}
