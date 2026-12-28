import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';

import TenantAdminNav from '../TenantAdminNav';
import AgentCenter from '../../../../../components/AgentCenter';
export default async function AgentCenterPage({ params }) {
  const { restaurantSlug } = await params;
  let staff;
  try {
    staff = await requireRestaurantStaffAccess(await cookies(), restaurantSlug, { page: 'agents', write: true });
  } catch {
    redirect('/r/' + restaurantSlug + '/admin');
  }

  return (
    <main className="min-h-screen bg-stone-100 text-emerald-950">
      <div className="print:hidden">
        <TenantAdminNav staff={staff} restaurantSlug={restaurantSlug} active="agents" />
      </div>
      <div className="mx-auto max-w-7xl p-4">
        <AgentCenter slug={restaurantSlug} />
      </div>
    </main>
  );
}
