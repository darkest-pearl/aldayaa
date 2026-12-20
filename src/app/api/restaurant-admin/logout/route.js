import { checkOrigin } from '../../../../lib/request-policy';
export const dynamic = 'force-dynamic';

import { revokeSessions } from '../../../../lib/logout';
import { STAFF_TYPE } from '../../../../lib/session.js';
import { clearRestaurantStaffSessionCookie } from '../../../../lib/restaurant-staff-auth';

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const response = await revokeSessions(request, STAFF_TYPE);
  clearRestaurantStaffSessionCookie(response);
  return response;
}
