import jwt from 'jsonwebtoken';

export const ADMIN_COOKIE_NAME = 'aldayaa_admin';
export const STAFF_COOKIE_NAME = 'aldayaa_restaurant_staff';
export const ADMIN_TYPE = 'platform_admin';
export const STAFF_TYPE = 'restaurant_staff';
const roles = {
  [ADMIN_TYPE]: ['ADMIN', 'MANAGER', 'SUPPORT'],
  [STAFF_TYPE]: ['OWNER', 'MANAGER', 'SUPPORT','OPERATOR'],
};
const lifetime = 7 * 24 * 3600;

function signingKey(type) {
  const admin = process.env.ADMIN_JWT_SECRET;
  const staff = process.env.RESTAURANT_STAFF_JWT_SECRET;
  const strong = (key) => key && key === key.trim() && key.length >= 32 &&
    new Set(key).size >= 12 && !/development-only|change.?me|replace.?me/i.test(key);
  if (!strong(admin) || !strong(staff) || admin === staff) {
    throw new Error('Independent random session signing keys are required');
  }
  return type === ADMIN_TYPE ? admin : staff;
}

function valid(payload, type) {
  const text = (value) => typeof value === 'string' && value.trim().length > 0;
  return payload?.tokenType === type && roles[type]?.includes(payload.role) &&
    text(payload.id) && text(payload.email) &&
    Number.isSafeInteger(payload.sessionVersion) && payload.sessionVersion >= 0 &&
    (type === STAFF_TYPE
      ? text(payload.restaurantSlug) && text(payload.restaurantId)
      : !('restaurantSlug' in payload || 'restaurantId' in payload));
}

export function signSession(payload) {
  const type = payload.tokenType;
  if (!valid(payload, type)) throw new Error('Invalid session');
  return jwt.sign(payload, signingKey(type), {
    algorithm: 'HS256', expiresIn: lifetime, issuer: 'aldayaa', audience: type,
  });
}

export function verifySession(token, type) {
  if (!token) return null;
  try {
    const claims = jwt.verify(token, signingKey(type), {
      algorithms: ['HS256'], issuer: 'aldayaa', audience: type, maxAge: lifetime,
    });
    if (claims.aud !== type || !Number.isSafeInteger(claims.exp) ||
        !Number.isSafeInteger(claims.iat) || claims.iat > Date.now() / 1000 ||
        claims.exp > claims.iat + lifetime || !valid(claims, type)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function setCookie(response, name, token = '') {
  response.cookies.set(name, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: token ? lifetime : 0,
  });
}
