import { demoModules } from '../../lib/entitlements';
export const dynamic = "force-dynamic";

import HomeClient from './HomeClient';
import { prisma } from '../../lib/prisma';
import { getRestaurantProfile, toPublicRestaurantProfile } from '../../lib/restaurant-profile';
import { withDemoRestaurantWhere } from '../../lib/restaurants';

async function getRecommendedDishes() {
  const dishes = await prisma.menuItem.findMany({
    where: withDemoRestaurantWhere({ recommended: true }),
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
      imageUrl: true,
    },
  });

  return dishes.sort(() => Math.random() - 0.5).slice(0, 6);
}

export default async function HomePage() {
  const enabled = await demoModules();
  const [recommendedDishes, profileRecord] = await Promise.all([
    enabled.has('MENU') ? getRecommendedDishes() : [],
    getRestaurantProfile(),
  ]);
  const profile = { ...toPublicRestaurantProfile(profileRecord), enabledFeatures: [...enabled] };

  return <HomeClient recommendedDishes={recommendedDishes} profile={profile} />;
}
