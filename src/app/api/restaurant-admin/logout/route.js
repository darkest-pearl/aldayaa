import { checkOrigin } from '../../../../lib/request-policy';
export const dynamic = 'force-dynamic';

import { success } from '../../../../lib/api-response';
import { clearRestaurantStaffSessionCookie } from '../../../../lib/restaurant-staff-auth';

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const response = success({});
  clearRestaurantStaffSessionCookie(response);
  return response;
}
