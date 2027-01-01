import { renderModules } from './entitlements';
import { externalDesk } from './integrations';
import { blocked, operationAllowed, routeOperation } from './module-policy';
import { staffAccess } from './tenant-policy.js';
import { requiredStaffFactor, getRestaurantStaffFromRequest, RESTAURANT_STAFF_ROLES } from './restaurant-staff-auth';
import { prisma } from './prisma';

export const RESTAURANT_STAFF_WRITE_ROLES = Object.freeze([
  RESTAURANT_STAFF_ROLES.OWNER,
  RESTAURANT_STAFF_ROLES.MANAGER,
]);

export function isRestaurantStaffWriteRole(role) {
  return RESTAURANT_STAFF_WRITE_ROLES.includes(role);
}

export function isRestaurantStaffOwnerRole(role) {
  return role === RESTAURANT_STAFF_ROLES.OWNER;
}

export async function requireRestaurantStaffAccess(request, restaurantSlug, options = {}) {
  const staff = await getRestaurantStaffFromRequest(request);
  const cleanSlug = typeof restaurantSlug === 'string' ? restaurantSlug.trim() : '';

  if (!staff) {
    const error = new Error('Restaurant staff login required');
    error.code = 'UNAUTHORIZED';
    throw error;
  }

  if (!cleanSlug || staff.restaurantSlug !== cleanSlug) {
    const error = new Error('Restaurant staff session does not match this restaurant');
    error.code = 'FORBIDDEN';
    throw error;
  }

  const currentStaff = await prisma.restaurantUser.findUnique({
    where: { id: staff.id },
    select: {
      id: true, email: true, role: true, permissions:true, restaurantId: true, isActive: true, sessionVersion: true, mfaCipher:true,
      restaurant: {
        select: {
          id: true,
          slug: true,
          status: true,
        },
      },
    },
  });

  if (
    !currentStaff ||
    ((currentStaff.mfaCipher || requiredStaffFactor(currentStaff.role)) && !staff.mfa) ||
    currentStaff.sessionVersion !== staff.sessionVersion ||
    currentStaff.role !== staff.role ||
    currentStaff.email.toLowerCase() !== staff.email ||
    currentStaff.restaurantId !== staff.restaurantId ||
    !currentStaff.isActive ||
    !isValidCurrentRestaurantStaffRole(currentStaff.role) ||
    !currentStaff.restaurant ||
    currentStaff.restaurant.id !== staff.restaurantId ||
    currentStaff.restaurant.slug !== cleanSlug ||
    !staffAccess(currentStaff.restaurant.status, currentStaff.role, options.write)
  ) {
    const error = new Error('Restaurant staff access is no longer active for this restaurant');
    error.code = 'FORBIDDEN';
    throw error;
  }

  const operation = options.page ?? routeOperation(new URL(request.url).pathname, request.method);
  if (!options.page && (request.method !== 'GET') !== Boolean(options.write)) throw blocked();
  const modules = await renderModules(currentStaff.restaurantId);
  const standalone=currentStaff.role==='OWNER' && ['agents','overview'].includes(operation) && !modules.has('WEBSITE') && await externalDesk(prisma,currentStaff.restaurantId);
  if (!(operation==='agents'&&standalone) && !operationAllowed(operation, modules, currentStaff.role, options.write,currentStaff.permissions)) {
    const archive = !options.write && currentStaff.role === 'OWNER' && {orders:'ONLINE_ORDERING',reservations:'RESERVATIONS'}[operation];
    if (!archive || typeof archive !== 'string' || !await prisma.moduleGrant.findFirst({where:{
      restaurantId:currentStaff.restaurantId,moduleKey:archive,source:{in:['SANDBOX','RENEWAL','TRIAL']},
      OR:[{expiresAt:{lte:new Date()}},{state:'REVOKED'}]
    },select:{id:true}})) throw blocked();
  }
  const currentSession = {
    id: currentStaff.id,
    restaurantId: currentStaff.restaurantId,
    restaurantSlug: currentStaff.restaurant.slug,
    email: currentStaff.email,
    role: currentStaff.role,
    readOnly: currentStaff.restaurant.status === 'PAUSED',
  };

  if (options.write && currentStaff.role!=="OPERATOR" && !isRestaurantStaffWriteRole(currentSession.role)) {
    const error = new Error('OWNER or MANAGER access is required');
    error.code = 'FORBIDDEN';
    throw error;
  }

  Object.defineProperties(currentSession, {
    standalone:{value:standalone},factorAt:{value:currentStaff.mfaCipher ? staff.factorAt : null},permissions:{value:currentStaff.permissions},sessionVersion: { value: staff.sessionVersion }, operation: { value: operation }, modules: { value: modules },
  });
  return currentSession;
}

export async function requireRestaurantStaffOwnerAccess(request, restaurantSlug) {
  const staff = await requireRestaurantStaffAccess(request, restaurantSlug, { write: true });

  if (!isRestaurantStaffOwnerRole(staff.role)) {
    const error = new Error('OWNER access is required');
    error.code = 'FORBIDDEN';
    throw error;
  }

  return staff;
}

function isValidCurrentRestaurantStaffRole(role) {
  return Object.values(RESTAURANT_STAFF_ROLES).includes(role);
}

export function getRestaurantSlugFromRequest(request) {
  const { searchParams } = new URL(request.url);
  return searchParams.get('restaurantSlug') || '';
}

export function normalizeOptionalText(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim();
  return cleaned || null;
}

export function normalizeRequiredText(value) {
  return typeof value === 'string' ? value.trim() : '';
}
