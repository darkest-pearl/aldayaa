import {Copy} from '../../../components/Language';
import { getRestaurantProfile } from '../../../lib/restaurant-profile';
export const dynamic = "force-dynamic";

import Section from '../../../components/Section';
import MenuClient from './BrowserMenu';
import { prisma } from '../../../lib/prisma';
import { getDemoRestaurantFilter, withDemoRestaurantWhere } from '../../../lib/restaurants';

export const metadata = {
  title: 'Menu | Demo Restaurant',
};

async function getMenu() {
  return prisma.menuCategory.findMany({
    where: withDemoRestaurantWhere(),
    orderBy: { sortOrder: 'asc' },
    include: {
      items: {
        where: getDemoRestaurantFilter(),
        orderBy: { name: 'asc' },
      },
    },
  });
}

export default async function MenuPage() {
  const profile = await getRestaurantProfile();
  const categories = await getMenu();

  return (
    <Section className="space-y-6">
      <div className="text-center space-y-2">
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">
          <Copy>Signature dishes</Copy>
        </p>
        <h1 className="text-2xl md:text-3xl lg:text-4xl font-semibold text-secondary">
          <Copy>Our Menu</Copy>
        </h1>
        <p className="text-sm md:text-base leading-relaxed text-neutral-600">
          <Copy>Explore our curated selection of Levantine and Indian favorites.</Copy>
        </p>
      </div>

      <MenuClient currency={profile.currency} categories={categories} />
    </Section>
  );
}
