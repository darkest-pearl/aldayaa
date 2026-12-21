import { validateCurrencyChange, repricingSchema } from '../../../../lib/menu-repricing';
import { demoWrite } from '../../../../lib/demo-write';
import { demoDenied } from '../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { requireAdmin } from '../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../lib/api-response';
import { FEATURE_KEY_VALUES, normalizeEnabledFeatures } from '../../../../lib/features';
import { prisma } from '../../../../lib/prisma';
import {
  defaultRestaurantProfile,
  getRestaurantProfile,
  setRestaurantProfileCache,
  toPrismaRestaurantProfileData,
} from '../../../../lib/restaurant-profile';
import { DEMO_RESTAURANT_ID, withDemoRestaurantData } from '../../../../lib/restaurants';

const optionalUrlSchema = z
  .string()
  .trim()
  .refine((value) => value === '' || value.startsWith('/') || /^https?:\/\//i.test(value), {
    message: 'Must be empty, an absolute URL, or an app-relative path',
  });

const colorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Must be a 6-digit hex color');

const profileSchema = z.object({
  restaurantName: z.string().trim().min(2).max(120).optional(),
  tagline: z.string().trim().min(2).max(240).optional(),
  cuisineType: z.string().trim().min(2).max(120).optional(),
  whatsappNumber: z.string().trim().min(4).max(40).optional(),
  whatsappLink: optionalUrlSchema.optional(),
  address: z.string().trim().min(2).max(500).optional(),
  googleMapsUrl: optionalUrlSchema.optional(),
  googleMapsEmbedUrl: optionalUrlSchema.optional(),
  instagramUrl: optionalUrlSchema.optional(),
  facebookUrl: optionalUrlSchema.optional(),
  tiktokUrl: optionalUrlSchema.optional(),
  linktreeUrl: optionalUrlSchema.optional(),
  logoUrl: optionalUrlSchema.optional(),
  primaryColor: colorSchema.optional(),
  secondaryColor: colorSchema.optional(),
  repricing:repricingSchema,
  currency: z.string().trim().min(2).max(8).optional(),
  enabledFeatures: z.array(z.enum(FEATURE_KEY_VALUES)).optional(),
});

function cleanProfilePayload(payload) {
  const cleaned = Object.fromEntries(
    Object.entries(payload).map(([key, value]) => [
      key,
      typeof value === 'string' ? value.trim() : value,
    ]),
  );

  if (Object.prototype.hasOwnProperty.call(cleaned, 'enabledFeatures')) {
    cleaned.enabledFeatures = JSON.stringify(normalizeEnabledFeatures(cleaned.enabledFeatures));
  }

  return cleaned;
}

export async function GET(request) {
  const unavailable = await demoDenied('WEBSITE');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const profile = await getRestaurantProfile({ fallbackOnError: false });
    return success({ profile });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request) {
  const unavailable = await demoDenied('WEBSITE');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = profileSchema.safeParse(body);

    if (!parsed.success) {
      return failure('Invalid restaurant profile payload', 400, {
        details: parsed.error.flatten(),
      });
    }

    const updates = cleanProfilePayload(parsed.data);
    delete updates.repricing;
    const profile = await demoWrite(request, 'WEBSITE', async (prisma) => {
      await validateCurrencyChange(prisma, DEMO_RESTAURANT_ID, updates.currency,parsed.data.repricing);
      return prisma.restaurantProfile.upsert({
        where: { restaurantId: DEMO_RESTAURANT_ID },
        create: {
          ...withDemoRestaurantData(toPrismaRestaurantProfileData(defaultRestaurantProfile)),
          ...withDemoRestaurantData(updates),
        },
        update: withDemoRestaurantData(updates),
      });
    });

    return success({ profile: setRestaurantProfileCache(profile) });
  } catch (error) {
    return handleApiError(error);
  }
}
