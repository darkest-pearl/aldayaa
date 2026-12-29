import { peopleDesk } from '../../../../lib/agent-people';
import { prisma } from '../../../../lib/prisma';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../../lib/api-response';
import {
  requireRestaurantStaffAccess,
  getRestaurantSlugFromRequest,
} from '../../../../lib/restaurant-staff-access';
import { workforce } from '../../../../lib/workforce';
async function run(request, write) {
  try {
    const staff = await requireRestaurantStaffAccess(request, getRestaurantSlugFromRequest(request), { write });
    const q = new URL(request.url).searchParams;
    q.delete('restaurantSlug');
    const raw = write ? await readBody(request) : Object.fromEntries(q);
    if (raw instanceof Response) return raw;
    const data = await prisma.$transaction(
      (tx) =>
        (write ? raw?.action === 'PEOPLE_REVIEW' : raw?.view === 'AGENTS')
          ? peopleDesk(tx, staff, raw, write)
          : workforce(tx, staff, raw, write),
      {
        timeout: 30000,
        ...(!write && { isolationLevel: 'RepeatableRead' }),
      }
    );
    return success(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie' } });
  } catch (e) {
    if (e?.name === 'ZodError') return failure('Check fields', 400);
    return handleApiError(e);
  }
}
export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  return run(request, true);
}
export async function GET(request) {
  return run(request, false);
}
