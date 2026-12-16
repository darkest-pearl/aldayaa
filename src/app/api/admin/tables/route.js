import { demoWrite } from '../../../../lib/demo-write';
import { demoDenied, demoModules } from '../../../../lib/entitlements';
import { getRestaurantProfile } from '../../../../lib/restaurant-profile';
import { FEATURE_KEYS, isFeatureEnabled } from '../../../../lib/features';
import { requireFeatureEnabled } from '../../../../lib/module-access';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { requireAdmin } from '../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../lib/api-response';
import { prisma } from '../../../../lib/prisma';
import {
  generateQrToken,
  generateTableSlug,
  normalizeTable,
} from '../../../../lib/tables';
import { getDemoRestaurantId, withDemoRestaurantData, withDemoRestaurantWhere } from '../../../../lib/restaurants';

const tableSchema = z.object({
  label: z.string().trim().min(1).max(80),
  seats: z.number().int().min(1).max(999).optional().nullable(),
  zone: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});

function cleanOptionalString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

async function generateUniqueSlug(label, restaurantId) {
  const baseSlug = generateTableSlug(label);
  let slug = baseSlug;
  let suffix = 2;

  while (await prisma.restaurantTable.findUnique({ where: { restaurantId_slug: { restaurantId, slug } }, select: { id: true } })) {
    if (suffix > 20) throw new Error('Table slug collision limit reached');
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

async function generateUniqueQrToken() {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const qrToken = generateQrToken();
    const existing = await prisma.restaurantTable.findUnique({
      where: { qrToken },
      select: { id: true },
    });
    if (!existing) return qrToken;
  }

  throw new Error('Unable to generate unique table token');
}

function getBaseUrl(request) {
  return process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl?.origin || '';
}

export async function GET(request) {
  try {
    const admin = await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const profile = await getRestaurantProfile({ fallbackOnError: false });
    const enabled = await demoModules();
    profile.enabledFeatures = [...enabled];
    if (!isFeatureEnabled(profile.enabledFeatures, FEATURE_KEYS.TABLE_QR_ORDERING)) {
      // Waiter entry needs labels, never the QR credential.
      if (admin.role === 'SUPPORT') return failure('Table management disabled', 403);
      requireFeatureEnabled(profile, FEATURE_KEYS.WAITER_ASSISTED_ORDERING);
      const tables = await prisma.restaurantTable.findMany({
        where: withDemoRestaurantWhere({ isActive: true }),
        select: { id: true, label: true, zone: true, isActive: true },
        orderBy: { label: 'asc' },
      });
      return success({ tables });
    }
    const tables = await prisma.restaurantTable.findMany({
      where: withDemoRestaurantWhere(),
      orderBy: [{ isActive: 'desc' }, { zone: 'asc' }, { label: 'asc' }],
    });
    const baseUrl = getBaseUrl(request);
    return success({ tables: tables.map((table) => normalizeTable(table, baseUrl)) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request) {
  const unavailable = await demoDenied('TABLE_QR_ORDERING');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    requireFeatureEnabled(await getRestaurantProfile({ fallbackOnError: false }), FEATURE_KEYS.TABLE_QR_ORDERING);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = tableSchema.safeParse(body);

    if (!parsed.success) {
      return failure('Invalid table payload', 400, { details: parsed.error.flatten() });
    }

    const slug = await generateUniqueSlug(parsed.data.label, getDemoRestaurantId());
    const qrToken = await generateUniqueQrToken();
    const table = await demoWrite(request, 'TABLE_QR_ORDERING', (prisma) => prisma.restaurantTable.create({
      data: withDemoRestaurantData({
        label: parsed.data.label.trim(),
        slug,
        qrToken,
        seats: parsed.data.seats ?? null,
        zone: cleanOptionalString(parsed.data.zone),
        notes: cleanOptionalString(parsed.data.notes),
        isActive: parsed.data.isActive ?? true,
      }),
    }));

    return success({ table: normalizeTable(table, getBaseUrl(request)) });
  } catch (error) {
    return handleApiError(error);
  }
}
