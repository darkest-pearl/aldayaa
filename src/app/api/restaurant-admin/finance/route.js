import { prisma } from '../../../../lib/prisma';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../../lib/api-response';
import {
  requireRestaurantStaffAccess,
  getRestaurantSlugFromRequest,
} from '../../../../lib/restaurant-staff-access';
import { financeDesk } from '../../../../lib/agents';
import { accounting } from '../../../../lib/accounting';
async function run(request, write) {
  try {
    const staff = await requireRestaurantStaffAccess(request, getRestaurantSlugFromRequest(request), { write });
    const q = new URL(request.url).searchParams;
    q.delete('restaurantSlug');
    const raw = write ? await readBody(request) : Object.fromEntries(q);
    if (raw instanceof Response) return raw;
    const review = write ? raw?.action === 'AGENT_REVIEW' : raw?.view === 'AGENTS';
    const data = await prisma.$transaction((tx) => (review ? financeDesk : accounting)(tx, staff, raw, write), {
      ...(review && write && { isolationLevel: 'Serializable' }),
      timeout: 30000,
      ...(!write && { isolationLevel: 'RepeatableRead' }),
    });
    return success(data, { headers: { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie' } });
  } catch (e) {
    if (e?.code === 'P2010' && ['40001', '40P01'].includes(e.meta?.code)) return failure('Retry review', 409);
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
