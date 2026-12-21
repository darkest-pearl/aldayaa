'use server';

import { requireMenuPrice } from '../../../../lib/menu-price';
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { checkOrigin } from '../../../../lib/request-policy';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { invite, deliveryReady, record } from '../../../../lib/commercial-identity';
import { effectiveModules } from '../../../../lib/entitlements';
import { databaseTime } from '../../../../lib/commercial-identity';
import { flushSynthetic } from '../../../../lib/delivery';
import { getOperator } from '../../../../lib/auth';
import { FEATURE_KEYS } from '../../../../lib/features';
import { prisma } from '../../../../lib/prisma';
import {
  getNeutralDemoRestaurantProfile,
  toPrismaRestaurantProfileData,
} from '../../../../lib/restaurant-profile';
import { getDefaultRestaurantSettingsData } from '../../../../lib/restaurant-settings';
import {
  DEMO_RESTAURANT_SLUG,
  RESTAURANT_STATUSES,
  validateRestaurantSlug,
} from '../../../../lib/restaurants';
import {
  RESTAURANT_STAFF_ROLES,
  normalizeRestaurantStaffEmail,
} from '../../../../lib/restaurant-staff-auth';

function cleanRequiredField(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function cleanOptionalField(value) {
  const cleaned = cleanRequiredField(value);
  return cleaned || null;
}

function normalizeRestaurantStatus(value) {
  const status = cleanRequiredField(value).toUpperCase() || 'ACTIVE';
  return RESTAURANT_STATUSES.includes(status) && status !== 'DEMO' ? status : 'ACTIVE';
}

function normalizeRestaurantType(value) {
  return cleanRequiredField(value).toUpperCase() || 'CLIENT';
}

function redirectWithError(message) {
  redirect(`/platform-admin/client-restaurants?error=${encodeURIComponent(message)}`);
}

function redirectWithInitialization(message) {
  redirect(`/platform-admin/client-restaurants?initialized=${encodeURIComponent(message)}`);
}

function redirectWithProvisioned(message) {
  redirect(`/platform-admin/client-restaurants?provisioned=${encodeURIComponent(message)}`);
}

function redirectWithOwner(message) {
  redirect(`/platform-admin/client-restaurants?owner=${encodeURIComponent(message)}`);
}

const ownerAccessSchema = z.object({
  restaurantId: z.string().min(1),
  name: z.string().trim().optional(),
  email: z.string().email(),
});

const STARTER_MENU_CATEGORIES = Object.freeze([
  { name: 'House Starters', description: 'Simple opening plates for the starter menu.', sortOrder: 10 },
  { name: 'Main Plates', description: 'Core dishes to shape the first public menu.', sortOrder: 20 },
]);

const STARTER_MENU_ITEMS = Object.freeze([
  {
    categoryName: 'House Starters',
    name: 'Signature Starter Plate',
    description: 'A placeholder starter item ready for the restaurant team to customize.',
    price: 28,
    imageUrl: '/images/food-mezze.jpg',
  },
  {
    categoryName: 'Main Plates',
    name: 'House Main Plate',
    description: 'A sample main dish for validating the tenant menu experience.',
    price: 48,
    imageUrl: '/images/food-grill.jpg',
  },
  {
    categoryName: 'Main Plates',
    name: 'Fresh Daily Special',
    description: 'A flexible starter menu item for future real menu setup.',
    price: 36,
    imageUrl: '/images/food-salads.jpg',
  },
]);

const STARTER_GALLERY_CATEGORY = 'Starter Gallery';

const STARTER_GALLERY_PHOTOS = Object.freeze([
  {
    title: 'Restaurant atmosphere placeholder',
    description: 'Starter gallery image for the tenant public page.',
    imageUrl: '/images/interior-1.jpg',
  },
  {
    title: 'Signature dish placeholder',
    description: 'Starter gallery food image for the tenant public page.',
    imageUrl: '/images/food-mezze.jpg',
  },
]);

async function provision(admin, restaurantId, operation, apply) {
  const incoming = await headers();
  const origin = process.env.APP_ORIGIN || ('http://' + incoming.get('host'));
  if (checkOrigin({ headers: incoming, url: origin })) redirectWithError('Invalid request origin.');
  const jar = await cookies();
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "AdminUser" WHERE id=${admin.id} FOR SHARE`;
    const current = await getOperator(jar, tx);
    if (current?.id !== admin.id || current.role !== 'ADMIN') redirectWithError('Administrator access changed.');
    if (restaurantId) {
      const [restaurant] = await tx.$queryRaw`SELECT status FROM "Restaurant" WHERE id=${restaurantId} FOR UPDATE`;
      if (await tx.onboarding.findUnique({where:{restaurantId}})) redirectWithError('Use customer activation for agreement-linked restaurants.');
      if (restaurant?.status !== 'ACTIVE') redirectWithError('Provisioning requires an active restaurant.');
    }
    const result = await apply(tx);
    if (operation) {
      const id = restaurantId || result.id;
      await record(tx, admin.id, id, operation, {}, id);
    }
    return result;
  });
}

export async function createClientRestaurant(formData) {
  const admin = await getOperator(await cookies());

  if (!admin || admin.role !== 'ADMIN') {
    redirectWithError('Only platform ADMIN users can create restaurant tenant anchors.');
  }

  const name = cleanRequiredField(formData.get('name'));
  const rawSlug = cleanRequiredField(formData.get('slug'));
  const slugValidation = validateRestaurantSlug(rawSlug);

  if (name.length < 2) {
    redirectWithError('Restaurant name must be at least 2 characters.');
  }

  if (!slugValidation.valid) {
    redirectWithError(slugValidation.error);
  }

  const existingRestaurant = await prisma.restaurant.findUnique({
    where: { slug: slugValidation.slug },
  });

  if (existingRestaurant) {
    redirectWithError('A restaurant with this slug already exists.');
  }

  const created = await provision(admin, null, 'REGISTRY_CREATED', (prisma) => prisma.restaurant.create({
    data: {
      name,
      slug: slugValidation.slug,
      status: normalizeRestaurantStatus(formData.get('status')),
      type: normalizeRestaurantType(formData.get('type')),
      notes: cleanOptionalField(formData.get('notes')),
    },
  }));

  revalidatePath('/platform-admin/client-restaurants');
  redirect(`/platform-admin/client-restaurants?created=${created.slug}`);
}

export async function initializeRestaurantBasics(formData) {
  const admin = await getOperator(await cookies());

  if (!admin || admin.role !== 'ADMIN') {
    redirectWithError('Only platform ADMIN users can initialize restaurant profile/settings.');
  }

  const restaurantId = cleanRequiredField(formData.get('restaurantId'));

  if (!restaurantId) {
    redirectWithError('Restaurant is required for profile/settings initialization.');
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });

  if (!restaurant) {
    redirectWithError('Restaurant was not found.');
  }

  if (restaurant.slug === DEMO_RESTAURANT_SLUG) {
    redirectWithError('Use Demo Restaurant reset controls for the demo tenant.');
  }

  if (restaurant.status !== 'ACTIVE') redirectWithError('Provisioning requires an active restaurant.');

  const [existingProfile, existingSettings] = await Promise.all([
    prisma.restaurantProfile.findUnique({
      where: { restaurantId: restaurant.id },
    }),
    prisma.restaurantSettings.findUnique({
      where: { restaurantId: restaurant.id },
    }),
  ]);

  if (existingProfile && existingSettings) {
    revalidatePath('/platform-admin/client-restaurants');
    redirectWithInitialization(`${restaurant.slug} already initialized`);
  }

  await provision(admin, restaurant.id, 'BASICS_INITIALIZED', async (prisma) => {
    if (!existingProfile) {
      await prisma.restaurantProfile.create({
        data: {
          ...toPrismaRestaurantProfileData(
            getNeutralDemoRestaurantProfile({
              restaurantName: restaurant.name,
              tagline: 'Digital restaurant profile coming soon.',
              cuisineType: 'Restaurant',
              instagramUrl: 'https://example.com',
              facebookUrl: 'https://example.com',
              tiktokUrl: 'https://example.com',
              linktreeUrl: 'https://example.com',
              logoUrl: '/images/food-mezze.jpg',
              enabledFeatures: [
                FEATURE_KEYS.WEBSITE,
                FEATURE_KEYS.MENU,
                FEATURE_KEYS.CONTACT_WHATSAPP,
              ],
            }),
          ),
          restaurantId: restaurant.id,
        },
      });
    }

    if (!existingSettings) {
      await prisma.restaurantSettings.create({
        data: {
          ...getDefaultRestaurantSettingsData(),
          restaurantId: restaurant.id,
        },
      });
    }

  });

  revalidatePath('/platform-admin/client-restaurants');

  if (existingProfile || existingSettings) {
    redirectWithInitialization(`${restaurant.slug} partially initialized`);
  }

  redirectWithInitialization(`${restaurant.slug} initialized`);
}

export async function provisionRestaurantStarterContent(formData) {
  const admin = await getOperator(await cookies());

  if (!admin || admin.role !== 'ADMIN') {
    redirectWithError('Only platform ADMIN users can provision starter menu/gallery content.');
  }

  const restaurantId = cleanRequiredField(formData.get('restaurantId'));

  if (!restaurantId) {
    redirectWithError('Restaurant is required for starter content provisioning.');
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
  });

  if (!restaurant) {
    redirectWithError('Restaurant was not found.');
  }

  if (restaurant.slug === DEMO_RESTAURANT_SLUG) {
    redirectWithError('Starter provisioning does not modify Demo Restaurant data.');
  }

  if (restaurant.status !== 'ACTIVE') redirectWithError('Provisioning requires an active restaurant.');

  const [existingProfile, existingSettings] = await Promise.all([
    prisma.restaurantProfile.findUnique({
      where: { restaurantId: restaurant.id },
    }),
    prisma.restaurantSettings.findUnique({
      where: { restaurantId: restaurant.id },
    }),
  ]);

  if (!existingProfile || !existingSettings) {
    redirectWithError('Initialize profile/settings before provisioning starter menu/gallery content.');
  }

  const { createdMenu, createdGallery } = await provision(admin, restaurantId, 'STARTER_CONTENT', async (prisma) => {
    const modules = await effectiveModules(prisma, restaurantId);
    if (!modules.has('MENU') && !modules.has('GALLERY')) redirectWithError('Grant menu or gallery access first.');
    const [existingMenuCategories, existingMenuItemCount, existingGalleryCategories, existingPhotoCount] =
      await Promise.all([
        prisma.menuCategory.findMany({
          where: { restaurantId: restaurant.id },
          select: { id: true, name: true },
        }),
        prisma.menuItem.count({
          where: { restaurantId: restaurant.id },
        }),
        prisma.galleryCategory.findMany({
          where: { restaurantId: restaurant.id },
          select: { id: true, name: true },
        }),
        prisma.photo.count({
          where: { restaurantId: restaurant.id },
        }),
      ]);

    let createdMenu = false;
    let createdGallery = false;

    if (modules.has('MENU') && existingMenuItemCount === 0) {
      const categoryByName = new Map(existingMenuCategories.map((category) => [category.name, category]));

      for (const starterCategory of STARTER_MENU_CATEGORIES) {
        if (!categoryByName.has(starterCategory.name)) {
          const category = await prisma.menuCategory.create({
            data: {
              ...starterCategory,
              restaurantId: restaurant.id,
            },
            select: { id: true, name: true },
          });
          categoryByName.set(category.name, category);
        }
      }

      for (const starterItem of STARTER_MENU_ITEMS) {
        const category = categoryByName.get(starterItem.categoryName);
        if (!category) continue;

        await prisma.menuItem.create({
          data: {
            name: starterItem.name,
            description: starterItem.description,
            price: starterItem.price,
            ...await requireMenuPrice(prisma,restaurant.id,starterItem.price),
            imageUrl: starterItem.imageUrl,
            isAvailable: false,
            recommended: false,
            isSignature: false,
            categoryId: category.id,
            restaurantId: restaurant.id,
          },
        });
      }

      createdMenu = true;
    }

    if (modules.has('GALLERY') && existingPhotoCount === 0) {
      let galleryCategory = existingGalleryCategories.find((category) => category.name === STARTER_GALLERY_CATEGORY);

      if (!galleryCategory) {
        galleryCategory = await prisma.galleryCategory.create({
          data: {
            name: STARTER_GALLERY_CATEGORY,
            restaurantId: restaurant.id,
          },
          select: { id: true, name: true },
        });
      }

      for (const starterPhoto of STARTER_GALLERY_PHOTOS) {
        await prisma.photo.create({
          data: {
            ...starterPhoto,
            categoryId: galleryCategory.id,
            restaurantId: restaurant.id,
          },
        });
      }

      createdGallery = true;
    }

    return { createdMenu, createdGallery };
  });

  revalidatePath('/platform-admin/client-restaurants');
  revalidatePath(`/r/${restaurant.slug}`);
  revalidatePath(`/r/${restaurant.slug}/menu`);
  revalidatePath(`/r/${restaurant.slug}/gallery`);

  if (!createdMenu && !createdGallery) {
    redirectWithProvisioned(`${restaurant.slug} already provisioned`);
  }

  if (!createdMenu || !createdGallery) {
    redirectWithProvisioned(`${restaurant.slug} partially provisioned`);
  }

  redirectWithProvisioned(`${restaurant.slug} provisioned`);
}

export async function createTenantOwnerAccess(formData) {
  const admin = await getOperator(await cookies());

  if (!admin || admin.role !== 'ADMIN') {
    redirectWithError('Only platform ADMIN users can create tenant owner access.');
  }

  const parsed = ownerAccessSchema.safeParse({
    restaurantId: cleanRequiredField(formData.get('restaurantId')),
    name: cleanOptionalField(formData.get('name')) || undefined,
    email: normalizeRestaurantStaffEmail(formData.get('email')),
  });

  if (!parsed.success) {
    redirectWithError('Select a restaurant and enter a valid owner email.');
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: parsed.data.restaurantId },
  });

  if (!restaurant) {
    redirectWithError('Restaurant was not found.');
  }

  if (restaurant.slug === DEMO_RESTAURANT_SLUG) {
    redirectWithError('Tenant owner access does not modify Demo Restaurant data.');
  }

  if (restaurant.status === 'ARCHIVED') {
    redirectWithError('Archived restaurants cannot receive tenant owner access.');
  }

  if (restaurant.status !== 'ACTIVE') redirectWithError('Provisioning requires an active restaurant.');

  const [existingProfile, existingSettings] = await Promise.all([
    prisma.restaurantProfile.findUnique({
      where: { restaurantId: restaurant.id },
    }),
    prisma.restaurantSettings.findUnique({
      where: { restaurantId: restaurant.id },
    }),
  ]);

  if (!existingProfile || !existingSettings) {
    redirectWithError('Initialize profile/settings before creating tenant owner access.');
  }

  const existingOwnerCount = await prisma.restaurantUser.count({
    where: {
      restaurantId: restaurant.id,
      role: RESTAURANT_STAFF_ROLES.OWNER,
    },
  });

  if (existingOwnerCount > 0) {
    redirectWithError('This restaurant already has an OWNER account.');
  }

  const existingStaffUser = await prisma.restaurantUser.findUnique({
    where: {
      restaurantId_email: {
        restaurantId: restaurant.id,
        email: parsed.data.email,
      },
    },
  });

  if (existingStaffUser) {
    redirectWithError('A staff user with this email already exists for this restaurant.');
  }

  const revoke = formData.get('mode') === 'revoke';
  if (!revoke && !deliveryReady(parsed.data.email)) redirectWithError('Secure delivery unavailable.');
  await provision(admin, restaurant.id, null, async tx => {
    if (await tx.restaurantUser.count({ where: { restaurantId: restaurant.id, role: 'OWNER' } }) ||
        await tx.onboarding.findUnique({ where: { restaurantId: restaurant.id } })) {
      redirectWithError('Review the existing owner or onboarding workflow.');
    }
    const original = await tx.commercialInvite.findFirst({where:{restaurantId:restaurant.id,purpose:'OWNER'}});
    if (!revoke && original && original.recipient!==parsed.data.email) redirectWithError('Recipient changes require separate verification.');
    if (revoke) {
      await tx.commercialInvite.updateMany({ where: { restaurantId: restaurant.id, purpose: 'OWNER', usedAt: null, revokedAt: null },
        data: { revokedAt: await databaseTime(tx) } });
      await record(tx, admin.id, restaurant.id, 'OWNER_INVITATIONS_REVOKED', {}, restaurant.id);
    } else {
      await invite(tx, { purpose: 'OWNER', restaurantId: restaurant.id, recipient: parsed.data.email,
        subject: restaurant.id, actorId: admin.id });
    }
  });
  revalidatePath('/platform-admin/client-restaurants');
  if (!revoke) await flushSynthetic(prisma);
  redirectWithOwner(revoke ? 'Owner invitations revoked' : 'Owner invitation issued');
}
