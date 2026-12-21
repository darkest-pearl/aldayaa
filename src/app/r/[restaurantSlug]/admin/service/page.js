import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';
import { sectionsFor } from '../../../../../lib/module-policy';
import TenantAdminNav from '../TenantAdminNav';
import Board from './Board';
export default async function Service({ params }) {
  const { restaurantSlug } = await params;
  let staff;
  try {
    staff = await requireRestaurantStaffAccess(await cookies(), restaurantSlug, { page: 'service' });
  } catch {
    redirect('/r/' + restaurantSlug + '/admin');
  }
  const sections = sectionsFor(staff.modules, staff.role, staff.permissions);
  return (
    <main className="min-h-screen bg-stone-100 text-emerald-950">
      <TenantAdminNav staff={staff} restaurantSlug={restaurantSlug} active="service" />
      <Board slug={restaurantSlug} sections={sections} />
    </main>
  );
}
