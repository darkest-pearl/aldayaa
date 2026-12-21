import {safeLink,brandImage,palette} from './branding';
import { prisma } from './prisma';
import { getDefaultEnabledFeatures, normalizeEnabledFeatures } from './features';
import { DEMO_RESTAURANT_ID, getDemoRestaurantFilter, withDemoRestaurantData } from './restaurants';
import { strings } from './strings';

export function getNeutralDemoRestaurantProfile(overrides = {}) {
  return {
    description:'',faviconUrl:'',coverUrl:'',typography:'modern',arabic:{},
    id: 1,
    restaurantName: strings.restaurantName,
    tagline: strings.tagline,
    cuisineType: 'Demo cuisine',
    whatsappNumber: strings.whatsapp,
    whatsappLink: strings.whatsappLink,
    address: strings.address,
    googleMapsUrl: strings.googleMaps,
    googleMapsEmbedUrl: strings.googleMapsEmbed,
    instagramUrl: 'https://example.com/demo-restaurant/instagram',
    facebookUrl: 'https://example.com/demo-restaurant/facebook',
    tiktokUrl: 'https://example.com/demo-restaurant/tiktok',
    linktreeUrl: strings.linktree,
    logoUrl: '/images/food-mezze.jpg',
    primaryColor: '#d6b15f',
    secondaryColor: '#183b32',
    currency: 'AED',
    enabledFeatures: getDefaultEnabledFeatures(),
    ...overrides,
  };
}

export const defaultRestaurantProfile = getNeutralDemoRestaurantProfile();

export const neutralDemoRestaurantProfile = defaultRestaurantProfile;

const profileStringFields = [
  'restaurantName',
  'tagline',
  'cuisineType',
  'whatsappNumber',
  'whatsappLink',
  'address',
  'googleMapsUrl',
  'googleMapsEmbedUrl',
  'instagramUrl',
  'facebookUrl',
  'tiktokUrl',
  'linktreeUrl',
  'logoUrl',
  'primaryColor',
  'secondaryColor',
  'currency',
];

function pickString(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

let pendingProfileLoad = null;
let pendingDefaultProfileCreate = null;

export function normalizeRestaurantProfile(profile = {}) {
  const normalized = { ...defaultRestaurantProfile };

  for (const field of profileStringFields) {
    normalized[field] = profile[field]===''&&/(Url|Link)$/.test(field)?'':pickString(profile[field], defaultRestaurantProfile[field]);
  }

  for(const k of ['description','typography','faviconUrl','coverUrl'])normalized[k]=profile[k]||normalized[k];
  normalized.arabic=profile.arabic||{};
  normalized.id = profile.id || defaultRestaurantProfile.id;
  normalized.enabledFeatures = normalizeEnabledFeatures(profile.enabledFeatures);
  normalized.createdAt = profile.createdAt;
  normalized.updatedAt = profile.updatedAt;

  return normalized;
}

export function toPublicRestaurantProfile(profile = {}) {
  const normalized = normalizeRestaurantProfile(profile);
  const publicProfile = profileStringFields.reduce(
    (publicProfile, field) => ({
      ...publicProfile,
      [field]: normalized[field],
    }),
    { id: normalized.id },
  );

  return {
    ...publicProfile,
    ...Object.fromEntries(profileStringFields.filter(k=>k!=='logoUrl'&&/(Url|Link)$/.test(k)).map(k=>[k,safeLink(normalized[k])?normalized[k]:''])),
    ...Object.fromEntries(['logoUrl','coverUrl','faviconUrl'].map(k=>[k,brandImage(normalized[k])?normalized[k]:''])),
    description:normalized.description,arabic:normalized.arabic,typography:normalized.typography,
    primaryColor:palette(normalized.primaryColor,'#d6b15f'),secondaryColor:palette(normalized.secondaryColor,'#183b32'),
    enabledFeatures: normalized.enabledFeatures,
  };
}

export function toPrismaRestaurantProfileData(profile = {}) {
  const normalized = normalizeRestaurantProfile(profile);
  return {
    ...profileStringFields.reduce(
      (data, field) => ({
        ...data,
        [field]: normalized[field],
      }),
      {},
    ),
    enabledFeatures: JSON.stringify(normalized.enabledFeatures),
  };
}

export function setRestaurantProfileCache(profile = {}) {
  return normalizeRestaurantProfile(profile);
}

export function clearRestaurantProfileCache() {
  pendingProfileLoad = null;
  pendingDefaultProfileCreate = null;
}

async function createDefaultRestaurantProfile() {
  try {
    const profile = await prisma.restaurantProfile.create({
      data: withDemoRestaurantData(toPrismaRestaurantProfileData(defaultRestaurantProfile)),
    });

    return setRestaurantProfileCache(profile);
  } catch (error) {
    if (error?.code === 'P2002') {
      const profile = await prisma.restaurantProfile.findFirst({
        where: { restaurantId: DEMO_RESTAURANT_ID },
      });

      if (profile) {
        return setRestaurantProfileCache(profile);
      }
    }

    throw error;
  }
}

export async function ensureRestaurantProfile() {
  if (!process.env.DATABASE_URL) {
    return normalizeRestaurantProfile();
  }

  if (!pendingDefaultProfileCreate) {
    pendingDefaultProfileCreate = createDefaultRestaurantProfile().finally(() => {
      pendingDefaultProfileCreate = null;
    });
  }

  return pendingDefaultProfileCreate;
}

async function loadRestaurantProfileFromDatabase({ ensureExists }) {
  const profile = await prisma.restaurantProfile.findFirst({
    where: getDemoRestaurantFilter(),
    orderBy: { restaurantId: 'asc' },
  });

  if (profile) {
    return setRestaurantProfileCache(profile);
  }

  if (ensureExists) {
    return await ensureRestaurantProfile();
  }

  return normalizeRestaurantProfile();
}

export async function getRestaurantProfile({ fallbackOnError = true, ensureExists = true } = {}) {
  if (!process.env.DATABASE_URL) {
    return normalizeRestaurantProfile();
  }

  try {
    if (!pendingProfileLoad) {
      pendingProfileLoad = loadRestaurantProfileFromDatabase({ ensureExists }).finally(() => {
        pendingProfileLoad = null;
      });
    }

    return await pendingProfileLoad;
  } catch (error) {
    if (!fallbackOnError) {
      throw error;
    }

    console.error('Failed to load restaurant profile');
    return normalizeRestaurantProfile();
  }
}
