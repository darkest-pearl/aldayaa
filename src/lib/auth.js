import { validNewPassword, PASSWORD_GUIDANCE } from './password-policy.js';
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';
import { ADMIN_COOKIE_NAME, ADMIN_TYPE, setCookie, signSession, verifySession } from './session.js';

export const COOKIE_NAME = ADMIN_COOKIE_NAME;
export const ROLES = {
  ADMIN: "ADMIN",
  MANAGER: "MANAGER",
  SUPPORT: "SUPPORT",
};

/**
 * Custom error to signal authorization failures.
 */
export class AuthError extends Error {
  /**
   * @param {string} message - Error message for the caller.
   * @param {number} [status=401] - HTTP status to respond with.
   * @param {string} [code="UNAUTHORIZED"] - Machine-readable error code.
   */
  constructor(message, status = 401, code = "UNAUTHORIZED") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createToken({ id, email, role, sessionVersion }) {
  return signSession({ tokenType: ADMIN_TYPE, id, email, role, sessionVersion });
}

export function setSessionCookie(response, admin) {
  setCookie(response, COOKIE_NAME, createToken(admin));
}

export function clearSessionCookie(response) {
  setCookie(response, COOKIE_NAME);
}

export async function getAdminFromRequest(request, db = prisma) {
  const jar = request?.cookies ?? request;
  const session = verifySession(jar?.get(COOKIE_NAME)?.value, ADMIN_TYPE);
  if (!session) return null;
  return db.adminUser.findFirst({
    where: {
      id: session.id, email: session.email, role: session.role,
      isActive: true, sessionVersion: session.sessionVersion,
    },
    select: { id: true, email: true, role: true },
  });
}

/**
 * Ensure a request is authenticated as an admin with optional role restriction.
 * @param {import("next/server").NextRequest} request - Incoming request instance.
 * @param {string[]} [allowedRoles=[]] - Allowed role list.
 * @returns {Promise<{ id: string; email: string; role: string }>} Validated admin payload.
 * @throws {AuthError} When authentication or authorization fails.
 */
export async function requireAdmin(request, allowedRoles = []) {
  const admin = await getAdminFromRequest(request);
  if (!admin) {
    throw new AuthError("Unauthorized", 401, "UNAUTHORIZED");
  }

  if (allowedRoles.length && !allowedRoles.includes(admin.role)) {
    throw new AuthError("Forbidden", 403, "FORBIDDEN");
  }
  return admin;
}

/**
 * Authenticate an admin user's credentials.
 * @param {string} email - Admin email.
 * @param {string} password - Plain text password to verify.
 * @returns {Promise<{ id: string; email: string; role: string } | null>} Public admin data or null.
 */
export async function authenticateAdmin(email, password) {
  if (!email || !password) {
    return null;
  }

  try {
    const user = await prisma.adminUser.findUnique({ where: { email } });
    if (!user?.isActive || !Object.values(ROLES).includes(user.role)) return null;

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) return null;
    return { id: user.id, email: user.email, role: user.role, sessionVersion: user.sessionVersion };
  } catch (error) {
    console.error("Administrator authentication unavailable");
    return null;
  }
}

/**
 * Hash a password using bcrypt.
 * @param {string} password - Plain text password to hash.
 * @returns {Promise<string>} Hashed password string.
 */
export async function hashPassword(password) {
  if (!validNewPassword(password)) {
    throw new AuthError(PASSWORD_GUIDANCE, 400, "INVALID_PASSWORD");
  }
  return bcrypt.hash(password, 10);
}
