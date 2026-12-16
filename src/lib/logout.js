import { failure, success } from './api-response';
import { prisma } from './prisma';
import { ADMIN_COOKIE_NAME, ADMIN_TYPE, STAFF_COOKIE_NAME, STAFF_TYPE, verifySession } from './session.js';

export async function revokeSessions(request, type) {
  const staff = type === STAFF_TYPE;
  const token = request.cookies.get(staff ? STAFF_COOKIE_NAME : ADMIN_COOKIE_NAME)?.value;
  const session = verifySession(token, staff ? STAFF_TYPE : ADMIN_TYPE);
  if (!session) return success({});

  // Validate account and version in the write itself. Zero matches means this
  // token no longer grants access, including after a concurrent logout.
  const { id, email, role, sessionVersion, restaurantId, restaurantSlug } = session;
  const where = { id, email, role, sessionVersion, isActive: true };
  const data = { sessionVersion: { increment: 1 } };
  try {
    if (staff) {
      await prisma.restaurantUser.updateMany({
        where: {
          ...where, email: { equals: email, mode: 'insensitive' }, restaurantId,
          restaurant: { slug: restaurantSlug, status: { not: 'ARCHIVED' } },
        },
        data,
      });
    } else {
      await prisma.adminUser.updateMany({ where, data });
    }
    return success({});
  } catch {
    return failure('Could not confirm sign-out on other devices. Sign in again and retry logout.', 503);
  }
}
