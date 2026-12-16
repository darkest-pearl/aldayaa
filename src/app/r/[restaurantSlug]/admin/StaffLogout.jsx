'use client';

import { logout } from '../../../../components/logout';

export default function StaffLogout({ restaurantSlug }) {
  return (
    <button
      type="button"
      className="rounded-md border border-red-200/40 px-3 py-2 text-sm font-semibold text-red-200"
      onClick={() => {
        if (window.confirm('Sign out of this restaurant account on all devices?')) {
          logout('/api/restaurant-admin/logout', `/r/${encodeURIComponent(restaurantSlug)}/admin/login`);
        }
      }}
    >
      Logout on all devices
    </button>
  );
}
