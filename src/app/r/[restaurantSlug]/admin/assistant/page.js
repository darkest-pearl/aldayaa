import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';

import TenantAdminNav from '../TenantAdminNav';
import Assistant from '../../../../../components/Assistant';
export default async function AssistantPage({ params }) {
  const { restaurantSlug } = await params;
  let staff;
  try {
    staff = await requireRestaurantStaffAccess(await cookies(), restaurantSlug, { page: 'assistant', write: true });
  } catch {
    redirect('/r/' + restaurantSlug + '/admin');
  }

  return (
    <main className="min-h-screen bg-stone-100 text-emerald-950">
      <div className="print:hidden">
        <TenantAdminNav staff={staff} restaurantSlug={restaurantSlug} active="assistant" />
      </div>
      <div className="mx-auto max-w-4xl p-4">
        <Assistant slug={restaurantSlug} staff />
      </div>
    </main>
  );
}
