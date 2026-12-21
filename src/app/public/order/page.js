import {Copy} from '../../../components/Language';
import { demoModules } from '../../../lib/entitlements';
export const dynamic = "force-dynamic";
import Section from '../../../components/Section';
import OrderClient from '../../../components/OrderClient';
import { FEATURE_KEYS, isFeatureEnabled } from '../../../lib/features';
import { prisma } from '../../../lib/prisma';
import { getRestaurantProfile, toPublicRestaurantProfile } from '../../../lib/restaurant-profile';
import { getDemoRestaurantFilter, withDemoRestaurantWhere } from '../../../lib/restaurants';
import { normalizeTable } from '../../../lib/tables';

export const metadata = {
  title: 'Order Online | Demo Restaurant'
};

async function getMenu() {
  return prisma.menuCategory.findMany({
    where: withDemoRestaurantWhere(),
    orderBy: { sortOrder: 'asc' },
    include: {
      items: {
        where: {...getDemoRestaurantFilter(),isAvailable:true,OR:[{unavailableUntil:null},{unavailableUntil:{lte:new Date()}}]},
      },
    },
  });
}

async function getActiveTable(slug, tableToken) {
  if (!process.env.DATABASE_URL || !slug || !tableToken) return null;

  try {
    return prisma.restaurantTable.findFirst({
      where: withDemoRestaurantWhere({ slug, qrToken: tableToken, isActive: true }),
    });
  } catch (error) {
    console.error('Failed to load restaurant table for order page');
    return null;
  }
}

export default async function OrderPage({ searchParams: pendingSearchParams = {} }) {
  const searchParams = await pendingSearchParams;
  const tableSlug = typeof searchParams.table === 'string' ? searchParams.table : '';
  const tableToken = typeof searchParams.tableToken === 'string' ? searchParams.tableToken : '';
  const [menu, profileRecord] = await Promise.all([
    getMenu(),
    getRestaurantProfile(),
  ]);
  const profile = { ...toPublicRestaurantProfile(profileRecord), enabledFeatures: [...await demoModules()] };
  const tableOrderingEnabled = isFeatureEnabled(profile.enabledFeatures, FEATURE_KEYS.TABLE_QR_ORDERING);
  const tableRecord = tableOrderingEnabled && tableSlug && tableToken
    ? await getActiveTable(tableSlug, tableToken)
    : null;
  const normalizedTable = tableRecord ? normalizeTable(tableRecord) : null;
  const table = normalizedTable
    ? {
        label: normalizedTable.label,
        slug: normalizedTable.slug,
        zone: normalizedTable.zone,
        tableToken,
      }
    : null;
  const categories = JSON.parse(JSON.stringify(menu));

  return (
    <Section className="space-y-6">
      <div className="text-center space-y-2">
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500"><Copy>Seamless ordering</Copy></p>
        <h1 className="text-2xl md:text-3xl font-semibold mb-1 text-secondary"><Copy>Order for Delivery or Pickup</Copy></h1>
        <p className="text-sm md:text-base text-neutral-600">
          Add your favorites to the cart and we will confirm via WhatsApp.
        </p>
      </div>

      {table && (
        <div className="mx-auto max-w-2xl rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 text-center text-sm text-secondary shadow-soft">
          <p className="font-semibold">
            Ordering for {table.label}
            {table.zone ? <span className="font-medium text-neutral-700"> - {table.zone}</span> : null}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-neutral-700">
            Staff will receive your table order. No delivery address is needed.
          </p>
        </div>
      )}

      <OrderClient currency={profile.currency} categories={categories} table={table} />
    </Section>
  );
}
