import { demoWrite } from '../../../../../lib/demo-write';
import { demoDenied } from '../../../../../lib/entitlements';
import { getRestaurantProfile } from '../../../../../lib/restaurant-profile';
import { FEATURE_KEYS } from '../../../../../lib/features';
import { requireFeatureEnabled } from '../../../../../lib/module-access';
import { checkOrigin, readBody } from '../../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { requireAdmin } from '../../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../../lib/api-response';
import { prisma } from '../../../../../lib/prisma';
import { normalizeTable } from '../../../../../lib/tables';
import { withDemoRestaurantData, withDemoRestaurantWhere } from '../../../../../lib/restaurants';

const updateSchema = z.object({
  label: z.string().trim().min(1).max(80).optional(),
  seats: z.number().int().min(1).max(999).optional().nullable(),
  zone: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});

function cleanOptionalString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function getBaseUrl(request) {
  return process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl?.origin || '';
}

export async function PUT(request, { params: pendingParams }) {
  const unavailable = await demoDenied('TABLE_QR_ORDERING');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    requireFeatureEnabled(await getRestaurantProfile({ fallbackOnError: false }), FEATURE_KEYS.TABLE_QR_ORDERING);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return failure('Invalid table payload', 400, { details: parsed.error.flatten() });
    }

    const existing = await prisma.restaurantTable.findFirst({ where: withDemoRestaurantWhere({ id: params.id }) });
    if (!existing) return failure('Table not found', 404);

    const table = await demoWrite(request, 'TABLE_QR_ORDERING', (prisma) => prisma.restaurantTable.update({
      where: { id: params.id, ...withDemoRestaurantWhere() },
      data: withDemoRestaurantData({
        ...(parsed.data.label !== undefined ? { label: parsed.data.label.trim() } : {}),
        ...(parsed.data.seats !== undefined ? { seats: parsed.data.seats ?? null } : {}),
        ...(parsed.data.zone !== undefined ? { zone: cleanOptionalString(parsed.data.zone) } : {}),
        ...(parsed.data.notes !== undefined ? { notes: cleanOptionalString(parsed.data.notes) } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
      }),
    }));

    return success({ table: normalizeTable(table, getBaseUrl(request)) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request, { params: pendingParams }) {
  const unavailable = await demoDenied('TABLE_QR_ORDERING');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    requireFeatureEnabled(await getRestaurantProfile({ fallbackOnError: false }), FEATURE_KEYS.TABLE_QR_ORDERING);
    const existing = await prisma.restaurantTable.findFirst({ where: withDemoRestaurantWhere({ id: params.id }) });
    if (!existing) return failure('Table not found', 404);

    const table = await demoWrite(request, 'TABLE_QR_ORDERING', (prisma) => prisma.restaurantTable.update({
      where: { id: params.id, ...withDemoRestaurantWhere() },
      data: withDemoRestaurantData({ isActive: false }),
    }));

    return success({ table: normalizeTable(table, getBaseUrl(request)) });
  } catch (error) {
    return handleApiError(error);
  }
}
