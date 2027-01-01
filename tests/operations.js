import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { simulateNotices } from '../src/lib/operational-notices.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

export async function operations({ platform, accounts, origin, db, code, phase }) {
  const slug = 'citrus',
    admin = 'restaurant-admin/',
    path = admin + 'service?restaurantSlug=' + slug;
  const sessions = {platform};
  async function request(route, who, body, expected = 200, method = body ? 'POST' : 'GET') {
    const response = await fetch(origin + '/api/' + route, {
      method,
      headers: { origin, 'content-type': 'application/json', ...(who && { cookie: sessions[who] }) },
      body: JSON.stringify(body),
    });
    const json = await response.json();
    if(json.quote&&!body.acceptedTax)return request(route,who,{...body,submissionKey:json.quote.submissionKey,acceptedTax:json.quote.token},expected,method)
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
  for (const account of accounts.slice(4)) {
    const r = await fetch(origin + '/api/' + admin + 'login', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json','x-forwarded-for':'192.0.2.'+(accounts.indexOf(account)+1) },
      body: JSON.stringify({ restaurantSlug: slug, email: account.email, password: account.password,otp:code(account.seed) }),
    });
    assert.equal(r.status, 200);
    sessions[account.email.split('@')[0]] = r.headers.get('set-cookie').split(';')[0];
  }
  const finishFinance=await (await import('./finance.js')).beginFinance({origin,db,request,sessions,phase,first});
  const ai=await (await import('./assistant.js')).setupAssistant({request,db,phase,origin,sessions});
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
  await ai.unavailable();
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
  await ai.propose(body);
  phase('public duplicate submission');
  const [a, b] = await Promise.all([1, 2].map(() => request('orders', null, body)));
  assert.equal(a.reference, b.reference);
  const { id } = a.order;
  await ai.verify(id);
  delete body.acceptedTax;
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

  const work = (who, section, input, status) => send(who, { action: 'WORK', section, input }, status);
  const drawer = (who, input, status) => work(who, 'DRAWER', input, status);
  const open = { op: 'OPEN', register: 'A', amount: '10.00', currency: 'AED', submissionKey: randomUUID() };
  await drawer('cashier', open);
  await drawer('cashier', open);
  await drawer('manager', { ...open, submissionKey: randomUUID() }, 409);
  await drawer('waiter', open, 403);
  const shift = (await get('cashier', 'DRAWER')).shifts[0];
  await drawer('manager', { op: 'IN', id: shift.id, amount: '2', reason: 'Change', submissionKey: randomUUID() });
  await drawer('manager', { op: 'OUT', id: shift.id, amount: '1', reason: 'Deposit', submissionKey: randomUUID() });
  const dispatched = await Promise.all([
    send('manager', { action: 'SIMULATE' }),
    send('client', { action: 'SIMULATE' }),
  ]);
  assert.equal(dispatched[0].SIMULATED + dispatched[1].SIMULATED, 3);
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
  const originalId = (await get('cashier', 'CASHIER')).orders[0].entries[0].id;
  const change = {
    action: 'CORRECTION',
    amount: '0.25',
    id,
    originalId,
    reason: 'Terminal split',
    submissionKey: randomUUID(),
  };
  await send('cashier', change);
  await send('cashier', change);
  await send('cashier', { action: 'VOID', id, originalId, reason: 'Review void', submissionKey: randomUUID() });
  const closeShift = { op: 'SUBMIT', id: shift.id, amount: '11.60' };
  await drawer('cashier', closeShift, 409);
  const [fix, voided] = (await get('manager', 'DRAWER')).requests;
  const approve = { op: 'APPROVE', id: fix.id, reason: 'Verified split' };
  await drawer('cashier', approve, 403);
  await first([1, 2].map(() => drawer('manager', approve, null)));
  await drawer('manager', { ...approve, id: voided.id }, 409);
  await drawer('manager', { ...approve, id: voided.id, op: 'REJECT' });
  assert.equal((await get('cashier', 'CASHIER')).orders[0].outstanding, '25');
  await send('cashier', { ...collect, amount: '0.25', method: 'EXTERNAL_TERMINAL', submissionKey: randomUUID() });
  await assert.rejects(db.query(`DELETE FROM "ServiceEvent" WHERE id=$1`, [originalId]));

  assert.equal((await get('cashier', 'CASHIER')).orders[0].outstanding, '0');
  assert.equal((await row(`SELECT "paidOnline" FROM "Order" WHERE id=$1`, [id])).paidOnline, false);
  const report = await get('client', 'REPORTS');
  assert.equal(report.tickets.find((t) => t.status === 'COMPLETED').salesMinor, '87');
  assert.equal(report.inventory.length, 1);
  phase('notification replay');
  await get('kitchen', 'NOTICES', 403);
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
  const reuse = {
    op: 'REUSE',
    id: 'grain',
    quantity: '1',
    reason: 'Unopened',
    orderId: prepared,
    submissionKey: randomUUID(),
  };
  await work('manager', 'STOCK', reuse);
  await work('manager', 'STOCK', reuse);
  assert.equal(await grain(), 2.625);
  await work('manager', 'STOCK', { ...reuse, quantity: '2.001', submissionKey: randomUUID() }, 409);
  await send('manager', back);
  await send('manager', back, 409);
  assert.equal(await grain(), 4.625);
  const pollTable = async () => {
    const current = await get('waiter', 'WAITER&tableId=patio&poll=1');
    assert.equal(current.menu, undefined);
    return current.tables.find((t) => t.id === 'patio');
  };
  assert.equal((await pollTable()).session, close.session);
  await send('waiter', close);
  assert.equal((await pollTable()).session, null);
  assert.equal((await pollTable()).assigned, null);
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
    for (const [width, lang] of [
      [390, 'ar'],
      [1360, 'en'],
    ]) {
      phase('manager service ' + lang);
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const [name, value] = sessions.manager.split('=');
      await page.context().addCookies([
        { name, value, url: origin },
        { name: 'language', value: lang, url: origin },
      ]);
      await page.goto(origin + '/r/citrus/admin/service');
      for (const [label, marker] of lang === 'ar'
        ? [
            ['تسوية الصندوق', 'تصدير الصفحة'],
            ['مراقبة المخزون', 'حركات'],
            ['المشتريات', 'تجديد المخزون'],
            ['الإشعارات', 'مراجعة الإشعارات'],
          ]
        : [
            ['Reconciliation', 'Export page'],
            ['Stock control', '30-day movements'],
            ['Purchasing', 'Replenishment'],
            ['Communications', 'Delivery review'],
          ]) {
        phase('manager ' + label);
        await page.getByRole('button', { name: label, exact: true }).click({ timeout: 9000 });
        await page.getByText(marker, { exact: false }).first().waitFor({ timeout: 9000 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      }
      await page.close();
    }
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
        // Lose the response after commit, then rebuild the same cart after a reload.
        page.on('dialog',d=>d.accept());
        const keys = [];
        await page.route('**/api/restaurant-admin/service?*', async (route) => {
          const req = route.request();
          if (req.method() !== 'POST') return route.continue();
          if(!req.postDataJSON().acceptedTax&&keys.length!==1)return route.continue();
          keys.push(req.postDataJSON().submissionKey);
          if (keys.length !== 1) return route.continue();
          const committed = await route.fetch();
          assert.ok(committed.ok());
          await route.abort();
        });
        const lost = page.waitForEvent(
          'requestfailed',
          (r) => r.method() === 'POST' && r.url().includes('/service?')
        );
        await page.getByText(label, { exact: false }).first().click();
        await lost;
        await page.reload();
        for (let i = 0; i < 2; i++) {
          await page.locator('fieldset select').first().selectOption('patio');
          await page.getByRole('button', { name: '+ Charcoal grill' }).click();
          const sent = page.waitForResponse(
            (r) => r.status()!==409 && r.request().method() === 'POST' && r.url().includes('/service?')
          );
          await page.getByText(label, { exact: false }).first().click();
          assert.ok((await sent).ok());
          await page.locator('[role=status]').first().waitFor({ timeout: 7000 });
        }
        assert.ok(keys[0] && keys[0] === keys[1] && keys[2] !== keys[1]);
        assert.equal(
          (await row(`SELECT count(*)::int AS n FROM "Order" WHERE "submissionKey"=ANY($1::text[])`, [keys])).n,
          2
        );
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  phase('drawer closure');
  await first([1, 2].map(() => drawer('cashier', closeShift, null)));
  const final = (await get('cashier', 'DRAWER')).shifts[0];
  assert.deepEqual(
    [final.expected, final.counted, final.difference, final.cash, final.terminal],
    ['1162', '1160', '-2', '62', '25']
  );
  const sign = { op: 'SIGN', id: shift.id, reason: 'Checked variance' };
  await drawer('cashier', sign, 403);
  await drawer('manager', sign);
  await drawer('manager', sign, 409);
  phase('late exceptions')
  const closed=(await get('manager','DRAWER')).closed[0]
  const late={op:'LATE',id:closed.id,reason:'Receipt mismatch',reference:'case-1',amount:'0.01'}
  await drawer('manager',late)
 await drawer('manager',{...late,reference:'Excess',amount:'0.'+String(closed.net).padStart(2,'0')},409)
  const pending=(await get('client','DRAWER')).requests.find(r=>r.kind==='LATE')
  const decision={op:'ACKNOWLEDGE',id:pending.id,reason:'Evidence verified'}
  await drawer('manager',decision,403)
  await first([1,2].map(()=>drawer('client',decision,null)))
  assert.equal((await get('manager','DRAWER')).shifts[0].expected,final.expected)
  assert.equal((await row('SELECT net::text AS net FROM "NetCollection" WHERE id=$1',[closed.id])).net,closed.net)
  await assert.rejects(db.query(`UPDATE "CashShift" SET state='OPEN' WHERE id=$1`, [shift.id]));
  await drawer('cashier', { ...open, submissionKey: randomUUID() });
  assert.equal((await get('cashier', 'DRAWER')).shifts.length, 2);
  const second=(await get('cashier','DRAWER')).shifts.find(s=>s.id!==shift.id)
 await drawer('cashier',{op:'SUBMIT',id:second.id,amount:'10'})
 await drawer('manager',{...sign,id:second.id})
 phase('publication gates');
  const publish = { en: 'Citrus special', ar: 'Citrus', phone: '+15555550123' };
  await work('manager', 'BULLETIN', publish);
  const page = async () => await (await fetch(origin + '/r/citrus')).text();
  assert.match(await page(), /Citrus special/);
  assert.match(await page(), /wa\.me\/15555550123/);
  await db.query(
    `UPDATE "ModuleGrant" SET state='REVOKED' WHERE "restaurantId"='citrus' AND "moduleKey" IN ('CONTACT_WHATSAPP','ANNOUNCEMENTS','CASH_RECONCILIATION','RESERVATIONS','TABLE_QR_ORDERING')`
  );
  await get('manager', 'DRAWER', 403);
  await get('manager', 'BULLETIN', 403);
  assert.doesNotMatch(await page(), /wa\.me\/15555550123|Citrus special/);
  await get('inventory', 'STOCK');
  await get('procurement', 'PROCUREMENT');
  await db.query(
    `UPDATE "ModuleGrant" SET state='ACTIVE' WHERE "restaurantId"='citrus' AND "moduleKey" IN ('CONTACT_WHATSAPP','ANNOUNCEMENTS','CASH_RECONCILIATION','RESERVATIONS','TABLE_QR_ORDERING')`
  );
  phase('replenishment');
  const count = { op: 'COUNT', id: 'grain', quantity: '0.5', reason: 'Shelf count', submissionKey: randomUUID() };
  await work('inventory', 'STOCK', count, 403);
  await work('manager', 'STOCK', count);
  await work('manager', 'STOCK', count);
  assert.equal((await get('manager', 'STOCK')).counts[0].afterMicros, '500000');
  const buy = (who, input, status) => work(who, 'PROCUREMENT', input, status);
  const planSupply = (await get('procurement', 'PROCUREMENT')).items[0];
  assert.equal(planSupply.suggested, 1.5);
  await ai.supply();
  const draft = { op: 'DRAFT', id: 'grain', quantity: '1.5' };
  await first([1, 2].map(() => buy('procurement', draft, null)));
  const list = await get('client', 'PROCUREMENT');
  assert.equal(list.items[0].suggested, 0);
  const pr = list.requests[0],
    lineId = pr.lines[0].id;
  const onRequest = (op, extra = {}, who = 'manager', status) => buy(who, { op, id: pr.id, ...extra }, status);
  await onRequest('REQUESTED', {}, 'procurement');
  const price = { currency: 'AED', prices: [{ id: lineId, amount: '2.00' }] };
  await onRequest('APPROVED', price, 'manager', 403);
  await buy('client', { op: 'LIMIT', currency: 'AED', amount: '3' });
  await onRequest('APPROVED', price);
  await onRequest('ORDERED');
  phase('concurrent partial deliveries');
  const firstReceipt = {
    lineId,
    quantity: '0.6',
    damaged: '0.1',
    reason: 'Damaged bag',
    submissionKey: randomUUID(),
  };
  await Promise.all([1, 2].map(() => onRequest('RECEIVE', firstReceipt, 'procurement')));
  assert.equal(await grain(), 1.1);
  assert.equal((await get('manager', 'PROCUREMENT')).requests[0].status, 'PARTIAL');
  const deliveryLine = { lineId, quantity: '0.9', damaged: '0' };
  await onRequest(
    'RECEIVE',
    { ...deliveryLine, quantity: '0.900001', submissionKey: randomUUID() },
    'procurement',
    409
  );
  await first(
    [1, 2].map(() => onRequest('RECEIVE', { ...deliveryLine, submissionKey: randomUUID() }, 'procurement', null))
  );
  assert.equal(await grain(), 2);
  await assert.rejects(db.query(`DELETE FROM "GoodsReceipt" WHERE "requestId"=$1`, [pr.id]));
  phase('invoice reconciliation');
  const invoice = {
      restaurantSlug: slug,
      purchaseRequestId: pr.id,
      status: 'RECORDED',
      invoiceNumber: 'RC-85',
      taxAmount: '0.12',
      invoiceDate: '2026-12-15',
      currency: 'AED',
      lines: [{ inventoryItemId: 'grain', description: 'Rice', unit: 'kg', quantity: 1.5, unitCost: 2.2 }],
    };
  const invoices=admin+'purchase-invoices'
  await first(['VOID-87','VOID-88'].map(invoiceNumber=>request(invoices,'manager',{...invoice,invoiceNumber,taxAmount:'0.21'},null)))
  const obsoleteInvoice=(await row(`SELECT id FROM "PurchaseInvoice" WHERE "restaurantId"='citrus' AND "invoiceNumber" IN ('VOID-87','VOID-88')`)).id
  const revise=(fields,status)=>request(invoices+'/'+obsoleteInvoice,'manager',{restaurantSlug:slug,...fields},status,'PUT')
  phase('captured invoice lock')
  await revise({taxAmount:'0.45'},409)
  phase('captured invoice void')
  await revise({status:'VOID'},200)
  phase('replacement invoice')
  const split=(quantity,invoiceNumber,taxAmount)=>({...invoice,invoiceNumber,taxAmount,lines:[{...invoice.lines[0],quantity}]})
  await request(invoices,'manager',split(0.6,'RC-85','0.12'))
  await request(invoices,'manager',split(0.9,'RC-88','0'))
  await request(invoices,'manager',split(0.1,'EXCESS','0'),409)
  const rec = (await get('manager', 'PROCUREMENT')).requests[0];
  assert.equal(rec.status, 'RECEIVED');
  assert.equal(rec.lines[0].invoiced, '1500000');
  assert.deepEqual(rec.lines[0].differences, ['20','20']);
  assert.equal(rec.purchaseInvoices.reduce((n,x)=>n+Number(x.due),0),342)
  const vendor=(await row(`SELECT id FROM "PurchaseInvoice" WHERE "restaurantId"='citrus' AND "invoiceNumber"='RC-85'`)).id
  await request(admin+'purchase-invoices/'+vendor+'/payments','manager',{restaurantSlug:slug,amount:'1.00',currency:'AED',method:'BANK',paidAt:'2026-12-16',reference:'Vendor receipt'})
  for (const op of ['WASTE', 'SPOILAGE', 'DAMAGE'])
    await work('inventory', 'STOCK', { ...count, op, quantity: '0.1', submissionKey: randomUUID() });
  assert.equal(await grain(), 1.7);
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
  phase('consent and expiry');
  const preference = { enabled: false, locale: 'ar', purpose: 'TRANSACTIONAL', channel: 'LOCAL' };
  const opt = { kind: 'ORDER', reference: repriced.reference, phone: body.phone, restaurantSlug: slug, preference };
  await request('notification-preferences', null, { ...opt, restaurantSlug: 'demo-restaurant' }, 404);
  await request(
    'notification-preferences',
    null,
    { ...opt, preference: { ...preference, enabled: true, recipient: 'invalid', channel: 'EMAIL' } },
    400
  );
  await request('notification-preferences', null, { ...opt, preference: { ...preference, purpose: 'MARKETING' } });
  await request('notification-preferences', null, opt);
  const withdraw = await send('manager', { action: 'SIMULATE' });
  assert.ok(withdraw.SUPPRESSED >= 1);
  assert.equal(
    (await row(`SELECT state FROM "OperationalNotice" WHERE "orderId"=$1`, [repriced.order.id])).state,
    'SUPPRESSED'
  );
  const newer = await request('orders', null, { ...body, submissionKey: randomUUID() });
  assert.notEqual(newer.reference, repriced.reference);
  await move(newer.order.id, 'CANCELLED', 0, 200, 'kitchen', 'Test cancellation');
  const obsolete = await send('manager', { action: 'SIMULATE' });
  assert.equal(obsolete.SIMULATED, 1);
  assert.equal(obsolete.SUPPRESSED, 1);
  const review = await get('client', 'NOTICES');
  assert.doesNotMatch(JSON.stringify(review), /recipientHash|0000000|submissionKey|consentId/);
  await request(path.replace('citrus', 'demo-restaurant') + '&section=NOTICES', 'manager', undefined, 403);
  phase('worker recovery');
  const worker = new PrismaClient({
    adapter: new PrismaPg({
      host: db.host,
      port: db.port,
      user: db.user,
      database: db.database,
      password: process.env.PGPASSWORD,
      options: '-c role=ald_notice',
    }),
  });
  try {
    const delayed = await request('orders', null, { ...body, submissionKey: randomUUID() });
    let calls = 0;
    const adapter = {
      send: async (payload) => {
        calls++;
        assert.deepEqual(Object.keys(payload).sort(), ['idempotencyKey', 'locale', 'template', 'text']);
        throw Error('Timeout');
      },
      lookup: async () => 'SIMULATED',
    };
    const again = () =>
      db.query(`UPDATE "OperationalNotice" SET "nextAttempt"=now()-interval '1 second' WHERE "orderId"=$1`, [delayed.order.id]);
    assert.equal((await simulateNotices(worker, slug, adapter)).UNCERTAIN, 1);
    await again();
    assert.equal((await simulateNotices(worker, slug, adapter)).SIMULATED, 1);
    assert.equal(calls, 1);
    const retried = await request('orders', null, { ...body, submissionKey: randomUUID() });
    for (let n = 0; n < 4; n++) {
      await db.query(`UPDATE "OperationalNotice" SET "nextAttempt"=now()-interval '1 second' WHERE "orderId"=$1`, [retried.order.id]);
      const result = await simulateNotices(worker, slug, { send: async () => 'RETRY' });
      assert.equal(result[n === 3 ? 'FAILED' : 'PENDING'], 1);
    }
    const failed = (await get('manager', 'NOTICES')).jobs.find((x) => x.retry);
    await work('manager', 'NOTICES', { op: 'RETRY', id: failed.id });
    assert.equal((await simulateNotices(worker, slug)).SIMULATED, 1);
    await db.query(`UPDATE "OperationalNotice" SET "finishedAt"=now()-interval '100 days' WHERE id=$1`, [
      failed.id,
    ]);
    const [total] = await worker.$queryRaw`SELECT public.expire_notices() AS n`;
    assert.equal(total.n, 1);
  } finally {
    await worker.$disconnect();
  }
  phase('large restaurant');
  await db.query(`INSERT INTO "MenuItem"(id,name,"categoryId",price,recommended,"restaurantId","updatedAt")
 SELECT 'extra'||n,'Dish '||n,'lunch',10,false,'citrus',now() FROM generate_series(1,320)n;
 INSERT INTO "RestaurantTable"(id,label,slug,"qrToken","restaurantId","updatedAt")
 SELECT 'room'||n,'Room '||n,'room-'||n,md5('room'||n),'citrus',now() FROM generate_series(1,520)n;
 INSERT INTO "Order"(id,name,phone,"deliveryType","totalPrice",reference,"restaurantId","createdAt")
 SELECT 'ticket'||n,'Local','0000000','PICKUP',5,'LARGE-'||n,'citrus',now()+n*interval '1 second' FROM generate_series(1,100)n`);
  const large = await get('waiter', 'WAITER');
  assert.ok(large.moreMenu && large.moreTables);
  const found = await get('waiter', 'WAITER&dish=320&table=520');
  assert.equal(found.menu[0].id, 'extra320');
  assert.equal(found.tables[0].id, 'room520');
  const later = await get('kitchen', 'KITCHEN&page=2');
  assert.ok(later.orders.some((x) => x.reference === 'LARGE-100'));
  assert.equal((await get('waiter', 'WAITER&poll=1')).menu, undefined);
  await (await import('./workforce.js')).workforce({origin,db,request,sessions,phase,first})
  await finishFinance();
  await ai.reports();
  await (await import('./agents.js')).agents({origin,db,request,sessions,phase,first});
  await (await import('./agent-people.js')).people({origin,db,request,sessions,phase,first,accounts});
  await (await import('./agent-guest.js')).guest({origin,db,request,sessions,phase,first});
  await (await import('./agent-manager.js')).manager({origin,db,request,sessions,phase,first});
  await (await import('./specialists.js')).specialists({origin,db,request,sessions,phase});
  await (await import('./governance.js')).governance({db,request,phase});
  phase('permission revocation');
  await request(admin + 'staff/waiter', 'client', { restaurantSlug: slug, permissions: ['KITCHEN'] }, 200, 'PUT');
  await get('waiter', 'WAITER', 403);
  console.log(
    'Operational acceptance passed: permissions, orders, stock, cash, reservations, notices and three viewports.'
  );
}
