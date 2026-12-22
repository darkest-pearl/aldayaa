import {headers,cookies} from 'next/headers';
import {mapped} from '../../../lib/domains';
import { renderModules } from '../../../lib/entitlements';
import { publicRestaurant } from '../../../lib/tenant-policy';
import { notFound } from 'next/navigation';
import { prisma } from '../../../lib/prisma';
import { getRestaurantProfile, toPublicRestaurantProfile } from '../../../lib/restaurant-profile';
import { getDisplayHours, getRestaurantSettings } from '../../../lib/restaurant-settings';
import {
  DEMO_RESTAURANT_SLUG,
  getDemoRestaurantFilter,
  getRestaurantBySlug,
  withDemoRestaurantWhere,
} from '../../../lib/restaurants';

export async function getTenantRestaurantProfile(restaurant) {
  if (restaurant.slug === DEMO_RESTAURANT_SLUG) {
    return getRestaurantProfile({ fallbackOnError: false });
  }

  const restaurantId = restaurant.id;
  return prisma.restaurantProfile.findUnique({
    where: { restaurantId },
  });
}

export async function getTenantRestaurantSettings(restaurant) {
  if (restaurant.slug === DEMO_RESTAURANT_SLUG) {
    return getRestaurantSettings();
  }

  const restaurantId = restaurant.id;
  return prisma.restaurantSettings.findUnique({
    where: { restaurantId },
  });
}

export function getTenantContentWhere(context, extraWhere = {}) {
  if (context.isDemoRestaurant) {
    return withDemoRestaurantWhere(extraWhere);
  }

  return {
    ...extraWhere,
    restaurantId: context.restaurant.id,
  };
}

export function getTenantRelationWhere(context, extraWhere = {}) {
  if (context.isDemoRestaurant) {
    return {
      ...extraWhere,
      ...getDemoRestaurantFilter(),
    };
  }

  return {
    ...extraWhere,
    restaurantId: context.restaurant.id,
  };
}

export async function getTenantRestaurantContext(params = {}, capability = 'WEBSITE') {
  const restaurantSlug = typeof params?.restaurantSlug === 'string' ? params.restaurantSlug : '';
  const domain=(await headers()).get('x-tenant-domain');
  if(domain&&!await mapped(prisma,domain,restaurantSlug))notFound();
  const restaurant = await getRestaurantBySlug(restaurantSlug, { fallbackOnError: false });

  if (!publicRestaurant(restaurant)) {
    notFound();
  }

  const modules = await renderModules(restaurant.id);
  if (!modules.has(capability)) notFound();
  const [profileRecord, settingsRecord] = await Promise.all([
    getTenantRestaurantProfile(restaurant),
    getTenantRestaurantSettings(restaurant),
  ]);

  if (!profileRecord || !settingsRecord) {
    notFound();
  }

  const number=settingsRecord.bulletin?.phone;
  const contact=modules.has('CONTACT_WHATSAPP')&&/^\+[1-9]\d{7,14}$/.test(number);
  const clientLinks=restaurant.slug===DEMO_RESTAURANT_SLUG?{}:{whatsappNumber:contact?number:'',whatsappLink:contact?'https://wa.me/'+number.slice(1):''};
  const translated=(await cookies()).get('language')?.value==='ar'?profileRecord.arabic:{};
  const copy=Object.fromEntries(['restaurantName','tagline','description','address','cuisineType'].filter(k=>translated?.[k]).map(k=>[k,translated[k]]));
  return {
    restaurant,
    profile: { ...toPublicRestaurantProfile(profileRecord),...copy,...clientLinks, enabledFeatures: [...modules] },
    settings: settingsRecord,
    displayHours: getDisplayHours(settingsRecord),
    isDemoRestaurant: restaurant.slug === DEMO_RESTAURANT_SLUG,
  };
}

export async function requireDemoTenantRestaurant(params = {}) {
  const context = await getTenantRestaurantContext(params);

  if (!context.isDemoRestaurant) {
    notFound();
  }

  return context.restaurant;
}
