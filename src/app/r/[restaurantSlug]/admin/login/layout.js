import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireRestaurantStaffAccess } from '../../../../../lib/restaurant-staff-access';

export default async function StaffLoginLayout({ children, params }) {
  const { restaurantSlug } = await params;
  const staff = await requireRestaurantStaffAccess(await cookies(), restaurantSlug).catch(() => null);
  if (staff) redirect(`/r/${restaurantSlug}/admin`);
  return children;
}
