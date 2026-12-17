import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';
import TenantAdminNav from '../TenantAdminNav';
import TenantSettingsClient from './TenantSettingsClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tenant Profile Settings Admin' };

export default async function TenantSettingsAdminPage({ params: pendingParams }) {
  const params = await pendingParams;
  const staff = await requireRestaurantStaffAccess(await cookies(), params.restaurantSlug, { page: 'settings' }).catch(() => null);

  if (!staff || staff.restaurantSlug !== params.restaurantSlug) {
    redirect(`/r/${params.restaurantSlug}/admin/login`);
  }

  return (
    <main className="min-h-screen bg-neutral-100 text-neutral-950">
      <TenantAdminNav restaurantSlug={params.restaurantSlug} active="settings" staff={staff} />
      <section className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-normal text-emerald-700">Tenant-scoped setup</p>
          <h2 className="mt-1 text-2xl font-semibold">Profile and settings</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-neutral-600">
            Update public restaurant profile details and safe display settings for {params.restaurantSlug}. Platform-owned tenant
            state, billing, domains, staff management, and feature activation are not editable here.
          </p>
        </div>
        <TenantSettingsClient restaurantSlug={params.restaurantSlug} staffRole={staff.role} readOnly={staff.readOnly} />
      </section>
    </main>
  );
}
