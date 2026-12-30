import { management, interpretPlan } from '../../../../lib/manager-service';
import { guestDesk, peopleDesk } from '../../../../lib/agent-people';
import { prisma } from '../../../../lib/prisma';
import { limit, checkOrigin, readBody } from '../../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../../lib/api-response';
import {
  requireRestaurantStaffAccess,
  getRestaurantSlugFromRequest,
} from '../../../../lib/restaurant-staff-access';
import { workforce } from '../../../../lib/agents';
async function run(request, write) {
  try {
    const staff = await requireRestaurantStaffAccess(request, getRestaurantSlugFromRequest(request), { write });
    const denied = await limit(request, 'staffAgents', staff.id);
    if (denied) return denied;
    const raw = write ? await readBody(request, 'staffAgents') : null;
    if (raw instanceof Response) return raw;
    const params = new URL(request.url).searchParams;
    const page = Number(params.get('page') || 0);
    if (!Number.isInteger(page) || page < 0 || page > 5000 || (write && !raw))
      return failure('Invalid request', 400);
    if (raw?.op === 'INTERPRET')
      return success(await interpretPlan(staff, raw, request.signal), {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    const command = write
      ? ['GUIDE', 'MANAGEMENT'].includes(raw.action)
      : ['GUIDES', 'MANAGEMENT'].includes(params.get('view'));
    const data = await prisma.$transaction(
      (tx) =>
        command
          ? management(tx, staff, raw, params)
          : raw?.action === 'GUEST_REVIEW'
            ? guestDesk(tx, staff, raw, write)
            : raw?.action === 'PEOPLE_REVIEW'
              ? peopleDesk(tx, staff, raw, write)
              : workforce(tx, staff, raw, page, params.get('view')),
      {
        timeout: 12000,
        ...(command && {
          isolationLevel:
            write && raw.op === 'APPROVED' ? 'Serializable' : !write ? 'RepeatableRead' : 'ReadCommitted',
        }),
        ...(raw?.op === 'DECIDE' && !['GUEST_REVIEW', 'PEOPLE_REVIEW'].includes(raw?.action)
          ? { isolationLevel: 'Serializable' }
          : {}),
      }
    );
    return success(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  } catch (e) {
    if (e?.code === 'P2010' && ['40001', '40P01'].includes(e.meta?.code)) return failure('Concurrent change', 409);
    if (e?.name === 'ZodError') return failure('Check fields', 400);
    return handleApiError(e);
  }
}
export async function POST(request) {
  return checkOrigin(request) || run(request, true);
}
export async function GET(request) {
  return run(request, false);
}
