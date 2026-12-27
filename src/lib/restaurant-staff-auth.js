import { databaseTime } from './database-time.js';
import { staffAccess } from './tenant-policy.js';
import { validNewPassword, PASSWORD_GUIDANCE } from './password-policy.js';
import { STAFF_COOKIE_NAME, STAFF_TYPE, setCookie, signSession, verifySession } from './session.js';

export const RESTAURANT_STAFF_COOKIE_NAME = STAFF_COOKIE_NAME;
export const RESTAURANT_STAFF_TOKEN_TYPE = STAFF_TYPE;
const DEMO_RESTAURANT_SLUG = 'demo-restaurant';

export const RESTAURANT_STAFF_ROLES = Object.freeze({
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  SUPPORT: 'SUPPORT', OPERATOR:'OPERATOR',
});

export const RESTAURANT_STAFF_ROLE_VALUES = Object.freeze(Object.values(RESTAURANT_STAFF_ROLES));

export function isValidRestaurantStaffRole(role) {
  return RESTAURANT_STAFF_ROLE_VALUES.includes(role);
}

export function normalizeRestaurantStaffEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function createRestaurantStaffTokenPayload(staffUser) {
  if (
    !staffUser?.id ||
    !staffUser?.restaurantId ||
    !staffUser?.restaurantSlug ||
    !staffUser?.email ||
    !staffUser?.role
  ) {
    throw new Error('Invalid restaurant staff payload');
  }

  if (!isValidRestaurantStaffRole(staffUser.role)) {
    throw new Error('Invalid restaurant staff payload');
  }

  return {
    mfa: staffUser.mfa === true,
    tokenType: 'restaurant_staff',
    id: staffUser.id,
    sessionVersion: staffUser.sessionVersion,
    restaurantId: staffUser.restaurantId,
    restaurantSlug: staffUser.restaurantSlug,
    email: normalizeRestaurantStaffEmail(staffUser.email),
    role: staffUser.role,
  };
}

export function createRestaurantStaffToken(staffUser) {
  return signSession(createRestaurantStaffTokenPayload(staffUser));
}

export function verifyRestaurantStaffToken(token) {
  const payload = verifySession(token, STAFF_TYPE);
  return payload ? Object.defineProperty(createRestaurantStaffTokenPayload(payload),'factorAt',{value:payload.mfa===true ? payload.iat*1000 : null}) : null;
}

export function setRestaurantStaffSessionCookie(response, staffUser) {
  setCookie(response, RESTAURANT_STAFF_COOKIE_NAME, createRestaurantStaffToken(staffUser));
}

export function clearRestaurantStaffSessionCookie(response) {
  setCookie(response, RESTAURANT_STAFF_COOKIE_NAME);
}

export async function getRestaurantStaffFromRequest(request) {
  const cookieSource = request?.cookies?.get ? request.cookies : request?.get ? request : null;

  const token = cookieSource?.get?.(RESTAURANT_STAFF_COOKIE_NAME)?.value;
  return verifyRestaurantStaffToken(token);
}

export async function authenticateRestaurantStaff(restaurantSlug, email, password, otp) {
  const [{ default: bcrypt }, { prisma }] = await Promise.all([import('bcryptjs'), import('./prisma')]);
  const cleanSlug = typeof restaurantSlug === 'string' ? restaurantSlug.trim().toLowerCase() : '';
  const cleanEmail = normalizeRestaurantStaffEmail(email);

  if (
    !cleanSlug ||
    restaurantSlug === DEMO_RESTAURANT_SLUG ||
    cleanSlug === DEMO_RESTAURANT_SLUG ||
    !cleanEmail ||
    !password
  ) {
    return null;
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { slug: cleanSlug },
    select: { id: true, slug: true, status: true },
  });

  if (!restaurant || restaurant.status === 'ARCHIVED') {
    return null;
  }

  const staffUser = await prisma.restaurantUser.findUnique({
    where: {
      restaurantId_email: {
        restaurantId: restaurant.id,
        email: cleanEmail,
      },
    },
  });

  if (
    !staffUser ||
    !staffUser.isActive ||
    !isValidRestaurantStaffRole(staffUser.role) ||
    !staffAccess(restaurant.status, staffUser.role)
  ) {
    return null;
  }

  const passwordMatches = await bcrypt.compare(password, staffUser.passwordHash);
  if (!passwordMatches) {
    return null;
  }

  const { challenge } = await import('./mfa.js');
  return prisma.$transaction(async (tx) => {
    const [tenant] = await tx.$queryRaw`SELECT slug,status FROM "Restaurant" WHERE id=${restaurant.id} FOR SHARE`;
    await tx.$queryRaw`SELECT id FROM "RestaurantUser" WHERE id=${staffUser.id} FOR UPDATE`;
    const user = await tx.restaurantUser.findFirst({
      where: {
        id: staffUser.id,
        restaurantId: restaurant.id,
        isActive: true,
        sessionVersion: staffUser.sessionVersion,
      },
    });
    if (
      !user ||
      tenant?.slug !== cleanSlug ||
      !staffAccess(tenant.status, user.role) ||
      (requiredStaffFactor(user.role) && !user.mfaCipher)
    )
      return null;
    const now = await databaseTime(tx);
    const verified = await challenge(tx, user, otp, now, true);
    if (!verified) return null;
    await tx.restaurantUser.update({ where: { id: user.id }, data: { lastLoginAt: now } });
    return createRestaurantStaffTokenPayload({ ...verified, restaurantSlug: tenant.slug, mfa: !!user.mfaCipher });
  });
}

export const requiredStaffFactor = (role) =>
  process.env.STAFF_MFA_REQUIRED === 'true' && ['OWNER', 'MANAGER'].includes(role);

export async function hashRestaurantStaffPassword(password) {
  const { default: bcrypt } = await import('bcryptjs');

  if (!validNewPassword(password)) {
    throw new Error(PASSWORD_GUIDANCE);
  }

  return bcrypt.hash(password, 10);
}
