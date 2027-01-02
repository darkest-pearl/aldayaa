import './evaluation-unit.js';
import './assistant-unit.js';
import './manager-unit.js';
import './specialist-unit.js';
import './market-unit.js';
import './connector-unit.js';
import './finance-unit.js';
import './workforce-unit.js';
import { publicRestaurant, staffAccess } from '../src/lib/tenant-policy.js';
import { auditConnection } from '../scripts/tenant-integrity.js';
import { validNewPassword } from '../src/lib/password-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ADMIN_TYPE, STAFF_TYPE, signSession, verifySession } from '../src/lib/session.js';
import { createRestaurantStaffToken, verifyRestaurantStaffToken } from '../src/lib/restaurant-staff-auth.js';
import { checkOrigin, readBody, limit } from '../src/lib/request-policy.js';

const env = process.env;
env.NODE_ENV = 'production';
const secret = () => randomBytes(32).toString('hex');
const user = { id: 'one', email: 'test@example.invalid', role: 'MANAGER', sessionVersion: 0 };
const staff = { ...user, restaurantSlug: 'one', restaurantId: 'one' };
const admin = { ...user, tokenType: ADMIN_TYPE };

test('missing, weak and shared production secrets fail closed', () => {
  env.ADMIN_JWT_SECRET = secret();
  delete env.RESTAURANT_STAFF_JWT_SECRET;
  assert.throws(() => createRestaurantStaffToken(staff));
  env.RESTAURANT_STAFF_JWT_SECRET = env.ADMIN_JWT_SECRET;
  assert.throws(() => signSession(admin));
  env.RESTAURANT_STAFF_JWT_SECRET = secret();
  for (const weak of ['', 'short', 'x'.repeat(64)]) {
    env.ADMIN_JWT_SECRET = weak;
    assert.throws(() => signSession(admin));
  }
});

test('rejects cross-audience, invalid, expired and altered tokens including signed bad claims', () => {
  env.ADMIN_JWT_SECRET = secret();
  env.RESTAURANT_STAFF_JWT_SECRET = secret();
  const platform = signSession(admin);
  const tenant = createRestaurantStaffToken(staff);
  assert.equal(verifySession(platform, ADMIN_TYPE).id, user.id);
  assert.equal(verifyRestaurantStaffToken(tenant).restaurantId, 'one');
  assert.equal(verifyRestaurantStaffToken(platform), null);
  assert.equal(verifySession(tenant, ADMIN_TYPE), null);
  for (const value of [undefined, 'broken', platform + 'x']) assert.equal(verifySession(value, ADMIN_TYPE), null);
  const claims = jwt.decode(platform);
  for (const patch of [{ exp: 1 }, { exp: undefined }, { iss: 'elsewhere' }, { aud: STAFF_TYPE },
    { role: 'OWNER' }, { tokenType: STAFF_TYPE }, { sessionVersion: -1 }, { restaurantId: 'one' }]) {
    const changed = { ...claims, ...patch };
    if (changed.exp === undefined) delete changed.exp;
    assert.equal(verifySession(jwt.sign(changed, env.ADMIN_JWT_SECRET), ADMIN_TYPE), null);
  }
  assert.equal(verifySession(jwt.sign(claims, env.ADMIN_JWT_SECRET, { algorithm: 'HS512' }), ADMIN_TYPE), null);
  delete env.ADMIN_JWT_SECRET;
  assert.equal(verifySession(platform, ADMIN_TYPE), null);
});

test('streamed size, encoding, CSRF, and missing trusted network configuration', async () => {
  env.APP_ORIGIN = 'https://test.invalid';
  const request = (body, origin = env.APP_ORIGIN) => new Request(env.APP_ORIGIN, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body,
  });
  assert.equal(checkOrigin(request('{}')), undefined);
  assert.equal(checkOrigin(request('{}', 'https://other.invalid')).status, 403);
  assert.equal((await readBody(request('x'.repeat(1048577)))).status, 413);
  assert.equal((await readBody(request('[]'))).status, 400);
  assert.equal((await readBody(request('{'))).status, 400);
  assert.deepEqual(await readBody(request('{}')), {});
  delete env.TRUSTED_CLIENT_IP_HEADER;
  assert.equal((await limit(request('{}'), 'orders')).status, 503);
});

test('new passwords count Unicode code points and reject bcrypt truncation', () => {
  for (const value of [null, '', 'a'.repeat(11), '\u{1f642}'.repeat(11), '\ud800'.repeat(12),
    'a'.repeat(73), '\u00e9'.repeat(36) + 'x', '\u{1f642}'.repeat(19)]) {
    assert.equal(validNewPassword(value), false);
  }
  for (const value of ['a'.repeat(12), 'a'.repeat(72), '\u00e9'.repeat(36), '\u{1f642}'.repeat(18)]) {
    assert.equal(validNewPassword(value), true);
  }
});

test('unknown and inactive tenants fail closed, paused owners retain only history', () => {
  assert.equal(publicRestaurant({ id: 'a', slug: 'alpha', status: 'ACTIVE' }), true);
  assert.equal(publicRestaurant({ id: 'demo-restaurant', slug: 'demo-restaurant', status: 'DEMO' }), true);
  for (const status of ['ARCHIVED', 'PAUSED', 'DEMO', 'UNKNOWN']) {
    assert.equal(publicRestaurant({ id: 'a', slug: 'alpha', status }), false);
    for (const role of ['OWNER', 'MANAGER', 'SUPPORT']) {
      assert.equal(staffAccess(status, role, true), false);
      assert.equal(staffAccess(status, role), status === 'PAUSED' && role === 'OWNER');
    }
  }
  assert.equal(staffAccess('ACTIVE', 'SUPPORT', true), false);
  assert.equal(staffAccess('ACTIVE', 'MANAGER', true), true);
});

test('audit requires an explicit isolated loopback test URL without overrides', () => {
  const url = 'postgresql://tester@127.0.0.1:5432/db_test';
  assert.equal(auditConnection(url).connectionString, url);
  for (const input of [undefined, url.replace('127.0.0.1', 'example.invalid'),
    url.replace('db_test', 'live'), url + '?host=example.invalid']) {
    assert.throws(() => auditConnection(input));
  }
});

test('currency units reject unsupported scales, overflow and fractional line totals', async () => {
  const { minor, lineMinor } = await import('../src/lib/money.js');
  assert.equal(minor('1.005', 'KWD'), 1005n);
  assert.equal(minor('1', 'JPY'), 1n);
  assert.throws(() => minor('1.1', 'JPY'));
  assert.throws(() => minor('2', 'ZZZ'));
  assert.throws(() => lineMinor('0.5', '0.01', 'AED'));
  assert.equal(lineMinor('0.5', '2.02', 'AED'), 101n);
});

test('unknown operations, cycles and disconnected dependencies fail closed', async () => {
  const { graph, operationAllowed, usable, routeOperation } = await import('../src/lib/module-policy.js');
  assert.equal(routeOperation('/api/restaurant-admin/menu/new-operation', 'GET'), null);
  assert.equal(routeOperation('/api/restaurant-admin/orders', 'DELETE'), null);
  const website = { key: 'WEBSITE', availability: 'AVAILABLE', dependencies: [] };
  const menu = { key: 'MENU', availability: 'AVAILABLE', dependencies: ['WEBSITE'] };
  assert.equal(graph([{ ...website, dependencies: ['MENU'] }, menu]).size, 0);
  const gallery = { ...menu, key: 'GALLERY' };
  const order = { ...menu, key: 'ONLINE_ORDERING', dependencies: ['MENU'] };
  for (const broken of [{ ...menu, availability: 'RETIRED' }, { ...menu, dependencies: ['UNKNOWN'] },
    { ...menu, dependencies: ['ONLINE_ORDERING'] }]) {
    assert.deepEqual([...graph([website, broken, order, gallery]).keys()], ['WEBSITE', 'GALLERY']);
  }
  assert.equal(graph([menu]).size, 0);
  const granted = new Set(['WEBSITE', 'MENU']);
  const enabled = usable(graph([website, menu]), granted, new Set(['MENU']));
  assert.equal(enabled.size, 0);
  assert.equal(operationAllowed('arbitrary', granted, 'OWNER', false), false);
  assert.equal(operationAllowed('menu', granted, 'SUPPORT', true), false);
  assert.equal(operationAllowed('menu', granted, 'MANAGER', true), true);
});
