import {verifyAssets} from '../../../../lib/media';
import {safeLink,brandImage} from '../../../../lib/branding';
import { validateCurrencyChange, repricingSchema } from '../../../../lib/menu-repricing';
import { tenantWrite } from '../../../../lib/tenant-write';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = 'force-dynamic';

import { z } from 'zod';
import { failure, handleApiError, success } from '../../../../lib/api-response';
import { prisma } from '../../../../lib/prisma';
import {
  toPublicRestaurantProfile,
} from '../../../../lib/restaurant-profile';
import {
  getRestaurantSlugFromRequest,
  requireRestaurantStaffAccess,
} from '../../../../lib/restaurant-staff-access';
import { TENANT_AUDIT_ACTIONS, createTenantAuditLog } from '../../../../lib/tenant-audit';

const optionalUrlSchema=z.string().trim().refine(safeLink);
const image=z.string().trim().max(240).refine(brandImage);
const copy=z.string().trim().max(1200).regex(/^[^<>]*$/);
const colorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Must be a 6-digit hex color');

const profileSchema = z.object({
  restaurantSlug: z.string().trim().min(1),
  restaurantName: z.string().trim().min(2).max(120),
  tagline: z.string().trim().min(2).max(240),
  cuisineType: z.string().trim().min(2).max(120),
  whatsappNumber: z.string().trim().min(4).max(40),
  whatsappLink: optionalUrlSchema,
  address: z.string().trim().min(2).max(500),
  googleMapsUrl: optionalUrlSchema,
  googleMapsEmbedUrl: optionalUrlSchema,
  instagramUrl: optionalUrlSchema,
  facebookUrl: optionalUrlSchema,
  tiktokUrl: optionalUrlSchema,
  linktreeUrl: optionalUrlSchema,
  logoUrl:image,coverUrl:image.optional(),faviconUrl:image.optional(),
  description:copy.optional(),typography:z.enum(['modern','classic','humanist']).optional(),
  arabic:z.strictObject({restaurantName:copy.optional(),address:copy.optional(),tagline:copy.optional(),description:copy.optional(),cuisineType:copy.optional()}).optional(),
  primaryColor: colorSchema,
  secondaryColor: colorSchema,
  repricing:repricingSchema,
  currency: z.string().trim().min(2).max(8),
});

function stripPlatformOwnedProfileFields(profile) {
  const safeProfile = { ...profile };
  delete safeProfile.repricing;
  delete safeProfile.restaurantSlug;
  delete safeProfile.enabledFeatures;
  delete safeProfile.restaurantId;
  delete safeProfile.restaurant;
  delete safeProfile.id;
  delete safeProfile.createdAt;
  delete safeProfile.updatedAt;
  return safeProfile;
}

async function loadTenantProfile(staff) {
  return prisma.restaurantProfile.findUnique({
    where: { restaurantId: staff.restaurantId },
  });
}

export async function GET(request) {
  try {
    const restaurantSlug = getRestaurantSlugFromRequest(request);
    const staff = await requireRestaurantStaffAccess(request, restaurantSlug);
    const profile = await loadTenantProfile(staff);

    if (!profile) {
      return failure('Restaurant profile is not initialized for this tenant', 404);
    }

    return success({
      profile: toPublicRestaurantProfile(profile),
      staffRole: staff.role,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = profileSchema.safeParse(body);
    if (!parsed.success||Object.values(parsed.data).some(v=>typeof v==='string'&&/[<>]/.test(v))) {
      return failure('Invalid restaurant profile payload', 400, { details: parsed.error?.flatten() });
    }

    const staff = await requireRestaurantStaffAccess(request, parsed.data.restaurantSlug, { write: true });
    const existingProfile = await loadTenantProfile(staff);

    if (!existingProfile) {
      return failure('Restaurant profile is not initialized for this tenant', 404);
    }

    const safeProfile = stripPlatformOwnedProfileFields(parsed.data);
    const updatedProfile = await tenantWrite(staff, async (prisma) => {
      await prisma.$queryRaw`SELECT id FROM "RestaurantProfile" WHERE "restaurantId"=${staff.restaurantId} FOR UPDATE`;
      await verifyAssets(prisma,staff,safeProfile);
      await validateCurrencyChange(prisma, staff.restaurantId, safeProfile.currency,parsed.data.repricing);
      return prisma.restaurantProfile.update({
        where: { restaurantId: staff.restaurantId },
        data:safeProfile,
      });
    });

    await createTenantAuditLog({
      staff,
      request,
      action: TENANT_AUDIT_ACTIONS.SETTINGS_UPDATED,
      entityType: 'PROFILE',
      entityId: String(updatedProfile.id),
      summary: 'Updated tenant restaurant profile',
      metadata: {
        restaurantName: updatedProfile.restaurantName,
        cuisineType: updatedProfile.cuisineType,
        currency: updatedProfile.currency,
      },
    });

    return success({ profile: toPublicRestaurantProfile(updatedProfile) });
  } catch (error) {
    return handleApiError(error);
  }
}
