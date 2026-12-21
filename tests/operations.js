import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

export async function operations({ accounts, origin, db, code, phase }) {
  const slug = 'citrus',
    admin = 'restaurant-admin/',
    path = admin + 'service?restaurantSlug=' + slug;
  const sessions = {};
  async function request(route, who, body, expected = 200, method = body ? 'POST' : 'GET') {
    const response = await fetch(origin + '/api/' + route, {
      method,
      headers: { origin, 'content-type': 'application/json', ...(who && { cookie: sessions[who] }) },
      body: JSON.stringify(body),
    });
    const json = await response.json();
    if (expected === null) return response.status;
    assert.equal(response.status, expected);
    return json.data;
  }
  const send = (who, body, status) => request(path, who, body, status);
  const get = (who, section, status) => request(path + '&section=' + section, who, undefined, status);
  const row = async (sql, params) => (await db.query(sql, params)).rows[0];
  const grain = async () => (await row(`SELECT "currentStock" AS n FROM "InventoryItem" WHERE id='grain'`)).n;
  const move = (id, status, version, expected, who = 'kitchen', reason) =>
    send(who, { action: 'MOVE', id, status, version, reason }, expected);
  const first = async (promises) => assert.deepEqual((await Promise.all(promises)).sort(), [200, 409]);
  phase('operator sessions');
  for (const account of accounts.filter((a) => !a.seed)) {
    const r = await fetch(origin + '/api/' + admin + 'login', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ restaurantSlug: slug, email: account.email, password: account.password }),
    });
    assert.equal(r.status, 200);
    sessions[account.email.split('@')[0]] = r.headers.get('set-cookie').split(';')[0];
  }
  phase('staff boundaries');
  await get('waiter', 'CASHIER', 403);
  await get('kitchen', 'REPORTS', 403);
  await request(path.replace('citrus', 'demo-restaurant') + '&section=KITCHEN', 'kitchen', undefined, 403);
  await request(admin + 'orders?restaurantSlug=citrus', 'kitchen', undefined, 403);
  await request(admin + 'staff/waiter', 'waiter', { restaurantSlug: slug, role: 'OWNER' }, 403, 'PUT');
  await request(admin + 'staff/client', 'client', { restaurantSlug: slug, role: 'OPERATOR' }, 400, 'PUT');
  await request(admin + 'inventory/items?restaurantSlug=citrus', 'inventory');
  await request(admin + 'suppliers?restaurantSlug=citrus', 'procurement');
  await request(admin + 'purchase-invoices?restaurantSlug=citrus', 'procurement', undefined, 403);
  phase('price and availability');
  const body = {
    restaurantSlug: slug,
    deliveryType: 'PICKUP',
    name: 'Customer',
    phone: '0000000',
    locale: 'ar',
    notifyWhenReady: true,
    paidOnline: true,
    totalPrice: 0,
    items: [{ id: 'grill', price: 1, quantity: 3, preparationNotes: 'No salt' }],
    submissionKey: randomUUID(),
  };
  const availability = {
    action: 'AVAILABILITY',
    id: 'grill',
    available: true,
    until: new Date(Date.now() + 60000).toISOString(),
    reason: 'Local test',
  };
  await send('manager', availability);
  await request('orders', null, body, 400);
  await send('manager', { ...availability, until: null });
  await request(admin + 'menu/items/grill', 'manager', { restaurantSlug: slug, price: 0.001 }, 400, 'PUT');
  await request(admin + 'menu/items/grill', 'manager', { restaurantSlug: slug, price: 0.29 }, 200, 'PUT');
  const delivery = await request('orders', null, {
    ...body,
    submissionKey: randomUUID(),
    deliveryType: 'DELIVERY',
    address: 'Test address',
    notifyWhenReady: false,
  });
  assert.equal(delivery.order.deliveryType, 'DELIVERY');
  await move(delivery.order.id, 'CANCELLED', 0, 200, 'kitchen', 'Fixture cancellation');
  phase('public duplicate submission');
  const [a, b] = await Promise.all([1, 2].map(() => request('orders', null, body)));
  assert.equal(a.reference, b.reference);
  const { id } = a.order;
  assert.equal(a.order.totalMinor, '87');
  assert.equal(a.order.paidOnline, false);
  assert.equal(a.order.recipeSnapshot, undefined);
  await request('orders', null, { ...body, notes: 'changed' }, 409);
  await assert.rejects(db.query(`UPDATE "Order" SET "totalMinor"=1 WHERE id=$1`, [id]));
  await assert.rejects(db.query(`UPDATE "OrderItem" SET price=0 WHERE "orderId"=$1`, [id]));
  phase('kitchen projection and races');
  const kitchen = await get('kitchen', 'KITCHEN');
  assert.equal(kitchen.orders[0].items[0].preparationNotes, 'No salt');
  assert.doesNotMatch(JSON.stringify(kitchen), /0000000|Customer|totalMinor|price|phone|currency|email|qrToken/);
  await first([1, 2].map(() => move(id, 'ACCEPTED', 0, null)));
  await move(id, 'READY', 1, 409);
  await db.query(`UPDATE "MenuItemIngredient" SET quantity=1 WHERE id='portion'`);
  const preview = await request(admin + 'recipes/preview?restaurantSlug=citrus&orderId=' + id, 'manager');
  assert.equal(preview.consumption.lines[0].totalRequiredQuantity, 0.375);
  const [auto, manual] = await Promise.all([
    move(id, 'IN_PROGRESS', 1, null),
    request(admin + 'recipes/apply', 'manager', { restaurantSlug: slug, orderId: id }, null),
  ]);
  assert.equal(auto, 200);
  assert.ok([200, 409].includes(manual));
  assert.equal(await grain(), 4.625);
  await move(id, 'READY', 2);
  await move(id, 'COMPLETED', 3);
  phase('manual collections');
  const collect = {
    action: 'COLLECT',
    amount: '0.87',
    currency: 'AED',
    method: 'CASH',
    submissionKey: randomUUID(),
    id,
  };
  await send('kitchen', collect, 403);
  await Promise.all([send('cashier', collect), send('cashier', collect)]);
  await send('cashier', { ...collect, submissionKey: randomUUID() }, 409);
  await send('cashier', { action: 'VOID', reason: 'Check cash', submissionKey: randomUUID(), id });
  assert.equal((await get('cashier', 'CASHIER')).orders[0].outstanding, '0');
  assert.equal((await row(`SELECT "paidOnline" FROM "Order" WHERE id=$1`, [id])).paidOnline, false);
  const report = await get('client', 'REPORTS');
  assert.equal(report.tickets.find((t) => t.status === 'COMPLETED').salesMinor, '87');
  assert.equal(report.inventory.length, 1);
  phase('notification replay');
  assert.equal((await send('manager', { action: 'SIMULATE' })).SIMULATED, 3);
  assert.equal((await send('manager', { action: 'SIMULATE' })).SIMULATED, 0);
  phase('assisted entitlement and concurrent occupancy');
  const assisted = {
    action: 'PLACE',
    source: 'WAITER',
    tableId: 'patio',
    submissionKey: randomUUID(),
    items: [{ id: 'grill', quantity: 3 }],
  };
  await db.query(`UPDATE "ModuleGrant" SET state='REVOKED' WHERE id='citrusWAITER_ASSISTED_ORDERING'`);
  await send('waiter', assisted, 403);
  await get('manager', 'TABLES');
  await db.query(`UPDATE "ModuleGrant" SET state='ACTIVE' WHERE id='citrusWAITER_ASSISTED_ORDERING'`);
  const token = (await row(`SELECT "qrToken" FROM "RestaurantTable" WHERE id='patio'`)).qrToken;
  const [qr, staff] = await Promise.all([
    request('orders', null, {
      ...body,
      notifyWhenReady: false,
      tableSlug: 'patio',
      tableToken: token,
      submissionKey: randomUUID(),
    }),
    send('waiter', assisted),
  ]);
  assert.equal((await send('waiter', assisted)).reference, staff.reference);
  const waiter = await get('waiter', 'WAITER');
  assert.equal(waiter.orders.length, 2);
  assert.doesNotMatch(JSON.stringify(waiter), /qrToken|0000000|currency|totalMinor/);
  assert.equal(
    (await row(`SELECT count(distinct "serviceSessionId")::int AS n FROM "Order" WHERE "tableId"='patio'`)).n,
    1
  );
  const close = { action: 'CLOSE', id: 'patio', session: waiter.tables[0].session };
  await send('waiter', close, 409);
  const other = waiter.orders.find((o) => o.reference === staff.reference);
  await send('waiter', { action: 'MODIFY', id: other.id, reason: 'No pepper' });
  await request(
    'orders/tenant-track',
    null,
    { restaurantSlug: slug, reference: staff.reference, phone: body.phone },
    404
  );
  phase('stock shortage and compensation');
  const ids = [other.id, qr.order.id];
  for (const i of ids) await move(i, 'ACCEPTED', 0);
  await first(ids.map((i) => move(i, 'IN_PROGRESS', 1, null)));
  assert.equal(await grain(), 1.625);
  const prepared = (await get('kitchen', 'KITCHEN')).orders.find((o) => o.status === 'IN_PROGRESS').id;
  const short = ids.find((i) => i !== prepared);
  await move(short, 'IN_PROGRESS', 1, 403, 'kitchen', 'Bypass');
  await move(short, 'IN_PROGRESS', 1, 200, 'manager', 'Already prepared');
  for (const i of ids) await move(i, 'CANCELLED', 2);
  assert.equal(await grain(), 1.625);
  const back = { action: 'RETURN', id: prepared, reason: 'Unopened portions' };
  await send('manager', back);
  await send('manager', back, 409);
  assert.equal(await grain(), 4.625);
  await send('waiter', close);
  await request(admin + 'tables/patio', 'manager', { restaurantSlug: slug, rotate: true }, 200, 'PUT');
  await request(
    'orders',
    null,
    { ...body, tableSlug: 'patio', tableToken: token, submissionKey: randomUUID() },
    400
  );
  const counter = await send('cashier', {
    action: 'PLACE',
    source: 'CASHIER',
    submissionKey: randomUUID(),
    items: [{ id: 'grill', quantity: 1 }],
  });
  assert.ok(counter.reference);
  phase('reservation scheduling');
  const booking = {
    restaurantSlug: slug,
    name: 'Example',
    phone: '0000000',
    date: '2032-03-02',
    time: '13:00',
    guests: 3,
    consent: true,
    locale: 'en',
  };
  await send('manager', {
    action: 'SCHEDULE',
    policy: {
      timeZone: 'Asia/Tokyo',
      bookingLead: 60,
      bookingMinutes: 90,
      bookingCapacity: 4,
      bookingBlocks: [{ date: booking.date, start: '09:00', end: '11:00' }],
    },
  });
  await request('reservations', null, { ...booking, time: '08:00' }, 409);
  await first(['13:00', '14:00'].map((time) => request('reservations', null, { ...booking, time }, null)));
  const reservation = await row(`SELECT id FROM "Reservation" WHERE "restaurantId"='citrus'`);
  for (const status of ['CONFIRMED', 'PENDING', 'CANCELLED'])
    await request(
      admin + 'reservations/' + reservation.id,
      'reservations',
      { restaurantSlug: slug, status },
      200,
      'PUT'
    );
  const notices = await send('manager', { action: 'SIMULATE' });
  assert.equal(notices.SIMULATED, 1);
  assert.equal(notices.SUPPRESSED, 2);
  await request('reservations', null, booking);
  phase('responsive service');
  const browser = await chromium.launch();
  try {
    for (const [who, width, lang, label] of [
      ['waiter', 375, 'ar', 'إرسال إلى المطبخ'],
      ['kitchen', 768, 'en', 'Accepted'],
      ['cashier', 1440, 'en', 'Request void'],
    ]) {
      phase('browser ' + who);
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const [name, value] = sessions[who].split('=');
      await page.context().addCookies([
        { name, value, url: origin },
        { name: 'language', value: lang, url: origin },
      ]);
      await page.goto(origin + '/r/citrus/admin/service');
      await page.getByText(label, { exact: false }).first().waitFor({ timeout: 9000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      if (who === 'waiter') {
        await page.locator('fieldset select').first().selectOption('patio');
        await page.getByRole('button', { name: '+ Charcoal grill' }).click();
        const sent = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/service?'));
        await page.getByText(label, { exact: false }).first().click();
        assert.ok((await sent).ok());
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  phase('atomic currency repricing');
  const profile = (await request(admin + 'profile?restaurantSlug=citrus', 'manager')).profile;
  const reprice = (repricing, status) =>
    request(
      admin + 'profile',
      'manager',
      { ...profile, restaurantSlug: slug, currency: 'KWD', repricing },
      status,
      'PUT'
    );
  await reprice(undefined, 409);
  const load = async () => ({
    from: 'AED',
    to: 'KWD',
    prices: (await request(admin + 'menu/items?restaurantSlug=citrus', 'manager')).items.map(
      ({ id, updatedAt }) => ({ id, updatedAt, amount: '2.345' })
    ),
  });
  const stale = await load();
  await request(admin + 'menu/items/grill', 'manager', { restaurantSlug: slug, price: 1.25 }, 200, 'PUT');
  await reprice(stale, 409);
  const plan = await load();
  await reprice({ ...plan, prices: [] }, 409);
  await reprice({ ...plan, prices: [{ ...plan.prices[0], amount: '1.0001' }] }, 400);
  assert.equal(
    (await row(`SELECT currency FROM "RestaurantProfile" WHERE "restaurantId"='citrus'`)).currency,
    'AED'
  );
  await reprice(plan, 200);
  const repriced = await request('orders', null, { ...body, submissionKey: randomUUID() });
  assert.deepEqual([repriced.order.currency, repriced.order.totalMinor], ['KWD', '7035']);
  assert.equal((await row(`SELECT currency FROM "Order" WHERE id=$1`, [id])).currency, 'AED');
  phase('demo snapshot preview');
  const demo = accounts.find((a) => a.email === 'demo@example.invalid');
  const login = await fetch(origin + '/api/admin/login', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ email: demo.email, password: demo.password, otp: code(demo.seed) }),
  });
  assert.equal(login.status, 200);
  sessions.demo = login.headers.get('set-cookie').split(';')[0];
  await db.query(`INSERT INTO "InventoryItem"(id,"restaurantId",name,unit,"currentStock","updatedAt") VALUES('peas','demo-restaurant','Peas','kg',6,now());
  INSERT INTO "MenuItemIngredient"(id,"restaurantId","menuItemId","inventoryItemId",unit,quantity,"updatedAt") VALUES('scoop','demo-restaurant','hummus','peas','kg',0.15,now());`);
  const demoOrder = await request('admin/orders/assisted', 'demo', {
    name: 'Test',
    items: [{ id: 'hummus', quantity: 2 }],
    submissionKey: randomUUID(),
  });
  await db.query(`UPDATE "MenuItemIngredient" SET quantity=0.5 WHERE id='scoop'`);
  const ticket = 'admin/orders/' + demoOrder.order.id;
  const demoPreview = await request(ticket + '/recipe-consumption-preview', 'demo');
  assert.equal(demoPreview.consumption.lines[0].totalRequiredQuantity, 0.3);
  await request(ticket + '/apply-recipe-consumption', 'demo', {});
  assert.equal((await row(`SELECT "currentStock" AS n FROM "InventoryItem" WHERE id='peas'`)).n, 5.7);
  phase('permission revocation');
  await request(admin + 'staff/waiter', 'client', { restaurantSlug: slug, permissions: ['KITCHEN'] }, 200, 'PUT');
  await get('waiter', 'WAITER', 403);
  console.log(
    'Operational acceptance passed: permissions, orders, stock, cash, reservations, notices and three viewports.'
  );
}
