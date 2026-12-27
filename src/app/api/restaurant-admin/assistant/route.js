import { prisma } from '../../../../lib/prisma';
import { limit, checkOrigin, readBody } from '../../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../../lib/api-response';
import {
  requireRestaurantStaffAccess,
  getRestaurantSlugFromRequest,
} from '../../../../lib/restaurant-staff-access';
import { preferences, assist } from '../../../../lib/assistant';
async function run(request, write) {
  try {
    const staff = await requireRestaurantStaffAccess(request, getRestaurantSlugFromRequest(request), { write });
    const denied = await limit(request, 'staffAssistant', staff.id);
    if (denied) return denied;
    const raw = write ? await readBody(request, 'staffAssistant') : null;
    if (raw instanceof Response) return raw;
    const data =
      write && !raw.policy
        ? await assist(request, staff, raw)
        : await prisma.$transaction((tx) => preferences(tx, staff, raw));
    return success(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  } catch (e) {
    if (e?.name === 'ZodError') return failure('Check fields', 400);
    if (e?.status === 503) return failure('Assistant unavailable', 503);
    return handleApiError(e);
  }
}
export async function POST(request) {
  return checkOrigin(request) || run(request, true);
}
export async function GET(request) {
  return run(request, false);
}
