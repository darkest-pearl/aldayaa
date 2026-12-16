import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import { chromium } from 'playwright';
import { fixture } from './fixture.js';

test('isolated production build', async (t) => {
  const { db, origin } = await fixture(t);
  const password = randomBytes(20).toString('hex');
  const passwordHash = await bcrypt.hash(password, 4);
  const admin = { email: 'admin@example.invalid', password };
  const staff = { email: 'owner@example.invalid', password, restaurantSlug: 'alpha' };
  await db.query(`INSERT INTO "Restaurant" (id,name,slug,status,"updatedAt")
    VALUES ('a','Alpha','alpha','ACTIVE',now()),('b','Beta','beta','ACTIVE',now());
    INSERT INTO "RestaurantProfile" ("restaurantId","updatedAt") VALUES ('a',now()),('b',now());
    INSERT INTO "RestaurantSettings" ("restaurantId","openingTime","closingTime")
      VALUES ('a','00:00','23:59'),('b','00:00','23:59');
    INSERT INTO "MenuCategory" (id,name,"restaurantId","updatedAt")
      VALUES ('c','Alpha menu','a',now()),('other','Beta private','b',now());
    INSERT INTO "MenuItem" (id,name,price,"categoryId","restaurantId","updatedAt")
      VALUES ('i','Alpha item',15,'c','a',now()),('j','Beta item',45,'other','b',now()),
      ('orphan','Unowned',12,'other',null,now());`);
  await db.query(`INSERT INTO "AdminUser" (id,email,"passwordHash")
    VALUES ('admin',$1,$2),('browser','browser@example.invalid',$2)`, [admin.email, passwordHash]);
  await db.query(`INSERT INTO "RestaurantUser" (id,email,"passwordHash","restaurantId","updatedAt",role)
    VALUES ('owner',$1,$2,'a',now(),'OWNER'),('support','support@example.invalid',$2,'a',now(),'SUPPORT')`,
  [staff.email, passwordHash]);

  function request(path, { body, method = body ? 'POST' : 'GET', cookie = '', ip = '192.0.2.1', source = origin } = {}) {
    return fetch(origin + '/api/' + path, {
      method, redirect: 'manual',
      headers: { origin: source, 'content-type': 'application/json', 'x-fixture-ip': ip, cookie },
      body: body && JSON.stringify(body),
    });
  }
  async function login(body) {
    const res = await request(body.restaurantSlug ? 'restaurant-admin/login' : 'admin/login', { body });
    assert.equal(res.status, 200);
    const header = res.headers.get('set-cookie');
    assert.ok(header.includes('HttpOnly') && header.includes('Secure') && !header.includes('Domain='));
    return header.split(';')[0];
  }

  await t.test('platform ACL, demo isolation, CSRF, role rollback, reset, deactivation and deletion', async () => {
    const users = (cookie) => request('admin/users', { cookie });
    assert.equal((await users('')).status, 401);
    let cookie = await login(admin);
    assert.equal((await users(cookie)).status, 200);
    const stats = await request('admin/stats', { cookie });
    assert.equal((await stats.json()).data.stats.menuCount, 0);
    assert.equal((await request('admin/logout', { cookie, method: 'POST', source: 'https://elsewhere.invalid' })).status, 403);
    await db.query(`UPDATE "AdminUser" SET role='SUPPORT' WHERE id='admin'`);
    assert.equal((await users(cookie)).status, 401);
    assert.equal((await users(await login(admin))).status, 403);
    await db.query(`UPDATE "AdminUser" SET role='ADMIN' WHERE id='admin'`);
    assert.equal((await users(cookie)).status, 401);
    cookie = await login(admin);
    const reset = await request('admin/users/admin', { cookie, method: 'PUT', body: { password } });
    assert.equal(reset.status, 200);
    assert.equal((await users(cookie)).status, 401);
    cookie = await login(admin);
    await db.query(`UPDATE "AdminUser" SET "isActive"=false WHERE id='admin'`);
    assert.equal((await users(cookie)).status, 401);
    assert.equal((await request('admin/login', { body: admin })).status, 401);
    await db.query(`UPDATE "AdminUser" SET "isActive"=true WHERE id='admin'`);
    assert.equal((await users(cookie)).status, 401);
    cookie = await login(admin);
    await db.query(`DELETE FROM "AdminUser" WHERE id='admin'`);
    assert.equal((await users(cookie)).status, 401);
  });

  await t.test('tenant slug and resource boundaries, support write denial and staff password reset', async () => {
    const path = 'restaurant-admin/menu/categories';
    const cookie = await login(staff);
    const read = (token, slug = 'alpha') => request(path + '?restaurantSlug=' + slug, { cookie: token });
    const own = await read(cookie);
    assert.deepEqual((await own.json()).data.categories.map(c => c.id), ['c']);
    assert.equal((await read(cookie, 'beta')).status, 403);
    assert.equal((await request('admin/users', { cookie })).status, 401);
    const body = { restaurantSlug: 'alpha', name: 'Changed' };
    const update = (id, token) => request(path + '/' + id, { cookie: token, body, method: 'PUT' });
    assert.equal((await update('other', cookie)).status, 404);
    assert.equal((await update('c', cookie)).status, 200);
    const support = await login({ ...staff, email: 'support@example.invalid' });
    assert.equal((await read(support)).status, 200);
    assert.equal((await update('c', support)).status, 403);
    const reset = await request('restaurant-admin/staff/support', {
      method: 'PUT', cookie, body: { restaurantSlug: 'alpha', password },
    });
    assert.equal(reset.status, 200);
    assert.equal((await read(support)).status, 403);
    await db.query(`UPDATE "RestaurantUser" SET role='MANAGER' WHERE id='owner'`);
    assert.equal((await read(cookie)).status, 403);
  });

  await t.test('concurrent stock withdrawals cannot double-spend a unit', async () => {
    await db.query(`INSERT INTO "InventoryItem" (id,name,unit,"currentStock","updatedAt","restaurantId")
      VALUES ('stock','Stock','kg',1,now(),'a')`);
    const cookie = await login(staff);
    const body = { restaurantSlug: 'alpha', type: 'STOCK_OUT', quantity: 1, itemId: 'stock' };
    const results = await Promise.all([1, 2].map(() =>
      request('restaurant-admin/inventory/movements', { cookie, body })));
    assert.equal(results.filter(r => r.ok).length, 1);
    assert.ok(results.every(r => [200, 201, 400, 409].includes(r.status)));
    const { rows } = await db.query(`SELECT "currentStock" FROM "InventoryItem" WHERE id='stock'`);
    assert.equal(rows[0].currentStock, 0);
  });

  await t.test('foreign category on a corrupt item fails closed', async () => {
    const cookie = await login(staff);
    await db.query(`UPDATE "MenuItem" SET "categoryId"='other' WHERE id='i'`);
    try {
      const response = await request('restaurant-admin/menu/items?restaurantSlug=alpha', { cookie });
      assert.equal(response.status, 500);
      assert.doesNotMatch(await response.text(), /Beta private|Prisma|ownership/);
    } finally {
      await db.query(`UPDATE "MenuItem" SET "categoryId"='c' WHERE id='i'`);
    }
  });

  await t.test('public feature checks, price authority, tenant isolation and cancellation', async () => {
    const body = { restaurantSlug: 'alpha', name: 'Test', phone: '123456', deliveryType: 'PICKUP',
      items: [{ id: 'i', price: 0, quantity: 2 }], paidOnline: true };
    const foreign = await request('orders', { body: { ...body, restaurantSlug: 'beta' } });
    assert.equal(foreign.status, 400);
    const result = await request('orders', { body });
    assert.equal(result.status, 200);
    const { order, reference } = (await result.json()).data;
    assert.equal(order.paidOnline, false);
    assert.equal(order.totalPrice, 30);
    const lookup = { restaurantSlug: 'alpha', phone: body.phone, reference };
    assert.equal((await request('orders/tenant-track', { body: { ...lookup, restaurantSlug: 'beta' } })).status, 404);
    assert.equal((await request('orders/tenant-track', { body: lookup })).status, 200);
    const cancels = await Promise.all([1,2].map(() => request('orders/tenant-cancel', { body: lookup })));
    assert.equal(cancels.filter(res => res.ok).length, 1);
    await db.query(`UPDATE "RestaurantProfile" SET "enabledFeatures"='[]' WHERE "restaurantId"='b'`);
    const reservation = { name: 'Test', phone: body.phone, guests: 3, date: '2030-05-28', time: '14:30' };
    assert.equal((await request('reservations', { body: { ...reservation, restaurantSlug: 'beta' } })).status, 403);
    assert.equal((await request('reservations', { body: { ...reservation, restaurantSlug: 'alpha' } })).status, 200);
  });

  await t.test('atomic shared budgets, size bounds and missing trusted IP', async () => {
    const path = 'gateway/leads';
    const body = { restaurantName: 'Alpha', contactName: 'Test', phone: '123456' };
    const responses = await Promise.all(Array.from({ length: 9 }, () => request(path, { body })));
    assert.equal(responses.filter(r => r.status === 201).length, 5);
    assert.equal(responses.filter(r => r.status === 429).length, 4);
    assert.equal((await request('reservations', { body: { data: 'x'.repeat(34000) } })).status, 413);
    assert.equal((await request('orders/track', { ip: 'invalid' })).status, 503);
    for (const path of ['admin/login', 'restaurant-admin/login']) {
      const attempts = await Promise.all(Array.from({ length: 11 }, () =>
        request(path, { body: {}, ip: '192.0.2.20' })));
      assert.equal(attempts.filter(r => r.status === 429).length, 1);
    }
  });

  await t.test('mobile Chromium staff login and deactivation on tenant menu', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'x-fixture-ip': '192.0.2.31' },
      });
      const errors = [];
      page.on('pageerror', e => errors.push(e.name));
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      const home = origin + '/r/alpha/admin';
      await page.goto(home + '/menu');
      await page.waitForURL(home + '/login', { timeout: 10000 });
      await page.locator('input[name=email]').fill(staff.email);
      await page.locator('input[name=password]').fill(password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL(home, { timeout: 10000 });
      await page.goto(home + '/menu');
      await page.getByRole('heading', { name: 'Menu', exact: true }).first().waitFor({ timeout: 10000 });
      await db.query(`UPDATE "RestaurantUser" SET "isActive"=false WHERE id='owner'`);
      await page.reload();
      await page.waitForURL(home + '/login', { timeout: 10000 });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  await t.test('Chromium dashboard login and stale-session redirect', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ extraHTTPHeaders: { 'x-fixture-ip': '192.0.2.30' } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.name));
      page.on('console', msg => { if (['error', 'warning'].includes(msg.type())) errors.push(msg.type()); });
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await page.goto(origin + '/admin/dashboard');
      await page.waitForURL(origin + '/admin/login');
      assert.ok(await page.title());
      assert.ok(await page.getByText('Admin login').isVisible());
      await page.locator('#email').fill('browser@example.invalid');
      await page.locator('#password').fill(password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL(origin + '/admin/dashboard', { timeout: 10000 });
      await page.getByText('Admin dashboard', { exact: true }).first().waitFor();
      assert.equal(await page.locator('nextjs-portal').count(), 0);
      await page.getByRole('button', { name: 'Logout' }).waitFor();
      assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true);
      await page.screenshot({ path: join(tmpdir(), 'aldayaa-dashboard.png') });
      await db.query(`UPDATE "AdminUser" SET "isActive"=false WHERE id='browser'`);
      await page.reload();
      await page.waitForURL(origin + '/admin/login', { timeout: 10000 });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
});
