import { demoModules } from '../../../../lib/entitlements';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAdminFromRequest } from '../../../../lib/auth';
import { withDemoRestaurantWhere } from '../../../../lib/restaurants';
export const dynamic = "force-dynamic";

// src/app/admin/(protected)/dashboard/page.jsx
import { prisma } from '../../../../lib/prisma';
import DashboardClient from './DashboardClient.jsx';

export const metadata = {
  title: 'Admin Dashboard',
};

function getDubaiDayRange() {
  const now = new Date();

  // Dubai is UTC+4
  const dubaiOffsetMs = 4 * 60 * 60 * 1000;

  // Convert "now" to Dubai time
  const dubaiNow = new Date(now.getTime() + dubaiOffsetMs);

  // Start of Dubai day
  const dubaiStart = new Date(dubaiNow);
  dubaiStart.setHours(0, 0, 0, 0);

  // End of Dubai day
  const dubaiEnd = new Date(dubaiNow);
  dubaiEnd.setHours(23, 59, 59, 999);

  // Convert back to UTC for database comparison
  const startUtc = new Date(dubaiStart.getTime() - dubaiOffsetMs);
  const endUtc = new Date(dubaiEnd.getTime() - dubaiOffsetMs);

  return { startUtc, endUtc };
}


async function getStats(showGallery) {
  const { startUtc, endUtc } = getDubaiDayRange();

  const [reservationsToday, ordersToday, menuCount, photoCount] = await Promise.all([
    prisma.reservation.count({
      where: withDemoRestaurantWhere({
        date: {
          gte: startUtc,
          lte: endUtc,
        },
      }),
    }),
    prisma.order.count({
      where: withDemoRestaurantWhere({
        createdAt: {
          gte: startUtc,
          lte: endUtc,
        },
      }),
    }),

    prisma.menuItem.count({ where: withDemoRestaurantWhere() }),
    showGallery ? prisma.photo.count({ where: withDemoRestaurantWhere() }) : null,
  ]);

  const latestReservations = await prisma.reservation.findMany({
    where: withDemoRestaurantWhere(),
    orderBy: { createdAt: 'desc' },
    take: 5,
  });

  const latestOrders = await prisma.order.findMany({
    where: withDemoRestaurantWhere(),
    orderBy: { createdAt: 'desc' },
    take: 5,
    include: {
      items: { where: withDemoRestaurantWhere() },
    },
  });

  return {
    reservationsToday,
    ordersToday,
    menuCount,
    photoCount,
    latestReservations: latestReservations.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : r.date,
      time: r.time,
      status: r.status,
    })),
    latestOrders: latestOrders.map((o) => ({
      id: o.id,
      name: o.name,
      phone: o.phone,
      deliveryType: o.deliveryType,
      totalPrice: o.totalPrice,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
    })),
  };
}

export default async function DashboardPage() {
  const modules = await demoModules();
  if (!modules.has('INSIGHTS')) return <p>Demo reports are unavailable.</p>;
  const admin = await getAdminFromRequest(await cookies());
  if (!admin) redirect('/admin/login');
  const stats = await getStats(modules.has('GALLERY'));
  return <DashboardClient stats={stats} />;
}
