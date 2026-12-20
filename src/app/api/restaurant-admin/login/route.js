import { checkOrigin, limit, readBody } from '../../../../lib/request-policy';
export const dynamic = 'force-dynamic';

import { z } from 'zod';
import { success, failure } from '../../../../lib/api-response';
import {
  authenticateRestaurantStaff,
  setRestaurantStaffSessionCookie,
} from '../../../../lib/restaurant-staff-auth';

const loginSchema = z.object({
  restaurantSlug: z.string().min(1).max(160),
  email: z.string().email().max(254),
  otp: z.string().max(64).optional(),
  password: z.string().min(10).max(1024),
});

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const body = await readBody(request, 'staffLogin');
    if (body instanceof Response) return body;
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return failure('Restaurant, email, and password are required', 400);
    }

    const blocked = await limit(request, 'staffLogin', [parsed.data.restaurantSlug.trim().toLowerCase(), parsed.data.email.trim().toLowerCase()]);
    if (blocked) return blocked;

    const staff = await authenticateRestaurantStaff(
      parsed.data.restaurantSlug,
      parsed.data.email,
      parsed.data.password,
      parsed.data.otp,
    );

    if (!staff) {
      return failure('Invalid restaurant staff credentials', 401);
    }

    const response = success({
      staff: {
        id: staff.id,
        restaurantId: staff.restaurantId,
        restaurantSlug: staff.restaurantSlug,
        email: staff.email,
        role: staff.role,
      },
    });
    setRestaurantStaffSessionCookie(response, staff);

    return response;
  } catch (error) {
    return failure('Server error', 500);
  }
}
