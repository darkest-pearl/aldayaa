import {branding} from './branding.js';
import { testPlatform } from './platform.js';
import { testQuotes } from './quotations.js';
import { testCommercial } from './commercial.js';
import { testTenantIntegrity } from './tenant-integrity.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import { chromium } from 'playwright';
import { fixture } from './fixture.js';

test('isolated production build', async (t) => {
  const { db, origin, inbox, restore, provider } = await fixture(t);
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
      VALUES ('i','Alpha item',15,'c','a',now()),('j','Beta item',45,'other','b',now());`);
  await db.query(`INSERT INTO "AdminUser" (id,email,"passwordHash")
    VALUES ('admin',$1,$2),('browser','browser@example.invalid',$2)`, [admin.email, passwordHash]);
  await db.query(`INSERT INTO "RestaurantUser" (id,email,"passwordHash","restaurantId","updatedAt",role)
    VALUES ('owner',$1,$2,'a',now(),'OWNER'),('support','support@example.invalid',$2,'a',now(),'SUPPORT')`,
  [staff.email, passwordHash]);

  // Explicit synthetic grants. No customer or demo grant is seeded by migration.
  await db.query(`INSERT INTO "Restaurant" (id,slug,name,"updatedAt")
    VALUES ('demo-restaurant','demo-restaurant','Demo',now()) ON CONFLICT DO NOTHING;
    INSERT INTO "RestaurantProfile" ("restaurantId","updatedAt") VALUES ('demo-restaurant',now()) ON CONFLICT DO NOTHING;
    UPDATE "RestaurantProfile" SET "enabledFeatures"=(SELECT json_agg(key)::text FROM "CommercialModule");
    INSERT INTO "ModuleGrant" (id,"restaurantId","moduleKey",source,reason,"actorId","startsAt",state,"updatedAt")
    SELECT r.id||'-'||m.key,r.id,m.key,CASE WHEN r.id='demo-restaurant' THEN 'DEMO' ELSE 'MANUAL' END,
      'Fixture','admin',now()-interval '1 day','ACTIVE',now() FROM "Restaurant" r CROSS JOIN "CommercialModule" m
    WHERE (r.id='demo-restaurant' AND m.availability IN ('AVAILABLE','DEMO_ONLY'))
       OR (r.id='a' AND m.availability='AVAILABLE')
       OR (r.id='b' AND m.key IN ('WEBSITE','MENU','ONLINE_ORDERING','RESERVATIONS'))`);

  async function request(path, { body, method = body ? 'POST' : 'GET', cookie = '', ip = '192.0.2.1', source = origin } = {}) {
    const response=await fetch(origin + '/api/' + path, {
      method, redirect: 'manual',
      headers: { origin: source, 'content-type': 'application/json', 'x-fixture-ip': ip, cookie },
      body: body && JSON.stringify(body),
    });
    if(method==='POST'&&path==='orders'&&response.status===409&&!body.acceptedTax){
      const {quote}=await response.clone().json()
      if(quote)return request(path,{body:{...body,submissionKey:quote.submissionKey,acceptedTax:quote.token},method,cookie,ip,source})
    }
    return response
  }
  async function login(body, ip) {
    const res = await request(body.restaurantSlug ? 'restaurant-admin/login' : 'admin/login', { body, ip });
    assert.equal(res.status, 200);
    const header = res.headers.get('set-cookie');
    assert.ok(header.includes('HttpOnly') && header.includes('Secure') && !header.includes('Domain='));
    return header.split(';')[0];
  }

  for (const account of [admin, staff]) {
    const tenant = account === staff;
    const prefix = tenant ? 'restaurant-admin' : 'admin';
    const path = tenant ? 'restaurant-admin/menu/categories?restaurantSlug=alpha' : 'admin/users';
    const table = tenant ? 'RestaurantUser' : 'AdminUser';
    const other = tenant ? 'support' : 'browser';
    const ip = '192.0.2.44';
    await t.test(prefix + ' logout revokes copied tokens only for the current account and version', async () => {
      const cookie = await login(account, ip);
      const read = async token => (await request(path, { cookie: token })).status;
      const logout = (token, source) => request(prefix + '/logout', { cookie: token, method: 'POST', source });
      assert.equal((await logout(cookie, 'https://elsewhere.invalid')).status, 403);
      assert.equal(await read(cookie), 200);
      // Simulate a write outage only in this disposable cluster.
      await db.query(`ALTER TABLE "${table}" RENAME TO hidden_account`);
      try {
        const failed = await logout(cookie);
        assert.equal(failed.status, 503);
        assert.ok(failed.headers.get('set-cookie')?.includes('Max-Age=0'));
        assert.doesNotMatch(await failed.text(), /Prisma|passwordHash|sessionVersion/);
      } finally {
        await db.query(`ALTER TABLE hidden_account RENAME TO "${table}"`);
      }
      const result = await logout(cookie);
      assert.equal(result.status, 200);
      assert.ok(result.headers.get('set-cookie')?.startsWith(cookie.split('=')[0] + '=;'));
      assert.ok(result.headers.get('set-cookie').includes('Max-Age=0'));
      assert.equal(await read(cookie), tenant ? 403 : 401);
      const fresh = await login(account, ip);
      for (const invalid of [cookie, '', cookie + 'invalid']) {
        assert.equal((await logout(invalid)).status, 200);
        assert.equal(await read(fresh), 200);
      }
      const rows = await db.query(`SELECT "sessionVersion" FROM "${table}" WHERE id=$1`, [other]);
      assert.equal(rows.rows[0].sessionVersion, 0);
    });

    await t.test(prefix + ' creation and reset enforce character and byte limits', async () => {
      const cookie = await login(account, '192.0.2.45');
      const users = tenant ? 'restaurant-admin/staff' : 'admin/users';
      const scope = tenant ? { restaurantSlug: 'alpha' } : {};
      const create = password => request(users, { cookie, body: {
        ...scope, email: 'new@example.invalid', role: 'SUPPORT', password,
      } });
      const reset = password => request(users + '/' + other, { cookie, method: 'PUT', body: { ...scope, password } });
      for (const invalid of ['a'.repeat(11), '\u{1f642}'.repeat(11), 'a'.repeat(73), '\u00e9'.repeat(37)]) {
        assert.equal((await create(invalid)).status, 400);
        assert.equal((await reset(invalid)).status, 400);
      }
      const valid = '\u{1f642}'.repeat(18);
      assert.equal((await create(valid)).status, 200);
      await login({ ...scope, email: 'new@example.invalid', password: valid }, '192.0.2.45');
    });
  }

  await t.test('existing short credentials remain usable without a reset', async () => {
    const legacy = randomBytes(5).toString('hex');
    const hash = await bcrypt.hash(legacy, 4);
    const email = 'legacy@example.invalid';
    await db.query(`INSERT INTO "AdminUser" (id,email,"passwordHash",role)
      VALUES ('legacy',$1,$2,'SUPPORT')`, [email, hash]);
    await db.query(`INSERT INTO "RestaurantUser" (id,email,"passwordHash","restaurantId","updatedAt",role)
      VALUES ('legacy',$1,$2,'a',now(),'SUPPORT')`, [email, hash]);
    await login({ email, password: legacy }, '192.0.2.46');
    await login({ email, password: legacy, restaurantSlug: 'alpha' }, '192.0.2.46');
  });

  await t.test('legacy demo orders require matching phone, customer source and demo ownership', async () => {
    // Simulate the pre-enforcement schema in this isolated fixture only.
    await db.query(`ALTER TABLE "Order" ALTER COLUMN "restaurantId" DROP NOT NULL`);
    await db.query(`INSERT INTO "Restaurant" (id,slug,name,"updatedAt")
      VALUES ('demo-restaurant','demo-restaurant','Demo',now()) ON CONFLICT DO NOTHING;
      INSERT INTO "Order" (id,reference,phone,"restaurantId","orderSource",name,"deliveryType","totalPrice")
      SELECT ref,ref,phone,restaurant,source,'Test','PICKUP',20 FROM (VALUES
        ('ORD-1001','123456','demo-restaurant','CUSTOMER'),
        ('ORD-1002','123456','a','CUSTOMER'),
        ('ORD-1003','','demo-restaurant','CUSTOMER'),
        ('ORD-1004','123456','demo-restaurant','STAFF_ASSISTED'),
        ('ORD-1005','123456',NULL,'CUSTOMER')) AS cases(ref,phone,restaurant,source)`);
    const lookup = { reference: 'ORD-1001', phone: '123456' };
    assert.equal((await request('orders/track?reference=ORD-1001')).status, 405);
    for (const route of ['orders/track', 'orders/cancel']) {
      for (const body of [{ id: lookup.reference }, { reference: lookup.reference }, { ...lookup, phone: '999999' },
        ...['ORD-1002','ORD-1003','ORD-1004','ORD-1005','ORD-9999'].map(reference => ({ ...lookup, reference }))]) {
        const res = await request(route, { body });
        assert.equal(res.status, 404);
        assert.deepEqual(await res.json(), { success: false, data: null, error: 'Order not found' });
      }
    }
    const res = await request('orders/track', { body: lookup });
    assert.equal(res.status, 200);
    const { order } = (await res.json()).data;
    assert.equal(order.status, 'NEW');
    assert.equal(order.reference, lookup.reference);
    assert.equal(order.phone, undefined);
    const attempts = await Promise.all([1,2].map(() => request('orders/cancel', { body: lookup })));
    assert.equal(attempts.filter(r => r.ok).length, 1);
    const result = await db.query(`SELECT reference FROM "Order" WHERE status='CANCELLED'`);
    assert.deepEqual(result.rows, [{ reference: lookup.reference }]);
    const cookie = await login(admin, '192.0.2.47');
    for (const id of ['ORD-1003', 'ORD-1004']) {
      const response = await request('orders', { cookie, method: 'PUT', body: { id, status: 'CANCELLED' } });
      assert.equal(response.status, 200);
    }
  });

  await db.query(`DELETE FROM "Order" WHERE id='ORD-1005';
    ALTER TABLE "Order" ALTER COLUMN "restaurantId" SET NOT NULL`);

  await branding(t,{db,origin,login,staff,passwordHash,request});
  const platform=await testPlatform(t,{db,request,login,admin,passwordHash,origin,inbox});
  await testCommercial(t, { cookie:platform.cookie, db, request, login, admin, passwordHash, origin });
  await testQuotes(t, { db, origin, request, login, admin, inbox, provider, ...platform });
  await t.test("Batch 75 upgrade and synthetic backup restore",restore);
  await testTenantIntegrity(t, { db, request, login, staff });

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
    const body = { restaurantSlug: 'alpha', type: 'STOCK_OUT', reason:'Fixture withdrawal', quantity: 1, itemId: 'stock' };
    const results = await Promise.all([1, 2].map(() =>
      request('restaurant-admin/inventory/movements', { cookie, body })));
    assert.equal(results.filter(r => r.ok).length, 1);
    assert.ok(results.every(r => [200, 201, 400, 409].includes(r.status)));
    const { rows } = await db.query(`SELECT "currentStock" FROM "InventoryItem" WHERE id='stock'`);
    assert.equal(rows[0].currentStock, 0);
  });

  await t.test('foreign category on a corrupt item fails closed', async () => {
    const cookie = await login(staff);
    // Only the fixture connection bypasses the FK for this corruption test.
    await db.query(`BEGIN; SET LOCAL session_replication_role=replica;
      UPDATE "MenuItem" SET "categoryId"='other' WHERE id='i'; COMMIT`);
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
    assert.equal((await request('orders/track', { body: {}, ip: 'invalid' })).status, 503);
    for (const path of ['admin/login', 'restaurant-admin/login']) {
      const attempts = await Promise.all(Array.from({ length: 11 }, () =>
        request(path, { body: {}, ip: '192.0.2.20' })));
      assert.equal(attempts.filter(r => r.status === 429).length, 1);
    }
  });

  await t.test('Chromium verifies the demo phone, cancels and displays the updated status', async () => {
    await db.query(`INSERT INTO "Order" (id,reference,phone,"restaurantId",name,"deliveryType","totalPrice")
      VALUES ('web','ORD-2001','123456','demo-restaurant','Test','PICKUP',20)`);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ extraHTTPHeaders: { 'x-fixture-ip': '192.0.2.32' } });
      page.setDefaultTimeout(10000);
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      for (const action of ['cancel', 'track']) {
        await page.goto(origin + '/public/' + (action === 'cancel' ? 'order-cancel' : 'track-order'));
        await page.getByPlaceholder('e.g. c123abc456').fill('ORD-2001');
        const phone = page.getByLabel('Phone number used for the order');
        const button = page.getByRole('button', { name: action === 'cancel' ? 'Cancel Order' : 'Track Order' });
        await phone.fill('999999');
        await button.click();
        await page.getByText('Order not found', { exact: true }).waitFor();
        await phone.fill('123456');
        await button.click();
        await page.getByText(action === 'cancel' ? 'Your order has been cancelled.' : 'CANCELLED').first().waitFor();
      }
    } finally {
      await browser.close();
    }
  });

  await t.test('mobile Chromium paused owner history, logout and active tenant deactivation', async () => {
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
      const signIn = async () => {
        await page.locator('input[name=email]').fill(staff.email);
        await page.locator('input[name=password]').fill(password);
        const signedIn = page.waitForResponse(origin + '/api/restaurant-admin/login', { timeout: 10000 });
        await page.getByRole('button', { name: 'Sign in' }).click();
        assert.equal((await signedIn).status(), 200);
        await page.waitForURL(home, { timeout: 10000 });
      };
      // A previous revocation test demotes this account to MANAGER.
      await db.query(`UPDATE "RestaurantUser" SET role='OWNER' WHERE id='owner'`);
      try {
        await db.query(`UPDATE "Restaurant" SET status='PAUSED' WHERE id='a'`);
        await signIn();
        await page.goto(home + '/orders');
        await page.getByText('Restaurant paused. Owner access is read-only.').waitFor({ timeout: 10000 });
        await page.getByRole('button', { name: 'Load older orders' }).click({ timeout: 10000 });
        await page.getByText('1 x Historic item', { exact: true }).waitFor({ timeout: 10000 });
        const controls = page.locator('label:text-is("Status") + select');
        assert.equal(await controls.count(), 55);
        assert.equal(await page.locator('label:text-is("Status") + select:enabled').count(), 0);
      } finally {
        await db.query(`UPDATE "Restaurant" SET status='ACTIVE' WHERE id='a'`);
      }
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Logout on all devices' }).click();
      await page.waitForURL(home + '/login', { timeout: 10000 });
      await signIn();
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
      const signIn = async () => {
        await page.locator('#email').fill('browser@example.invalid');
        await page.locator('#password').fill(password);
        await page.getByRole('button', { name: 'Sign in' }).click();
        await page.waitForURL(origin + '/admin/dashboard', { timeout: 10000 });
        await page.getByText('Admin dashboard', { exact: true }).first().waitFor();
      };
      await signIn();
      await page.getByRole('button', { name: 'Logout', exact: true }).click();
      await page.getByRole('button', { name: 'Logout on all devices' }).click();
      await page.waitForURL(origin + '/admin/login', { timeout: 10000 });
      await signIn();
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
