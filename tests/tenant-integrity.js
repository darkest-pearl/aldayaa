import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { auditTenantIntegrity } from '../scripts/tenant-integrity.js';

// Called only from fixture() in its newly initialized, private cluster.
export async function rehearseIntegrityMigration(db, sql, connectionString) {
  function runReport(expectedStatus) {
    const cli = spawnSync(process.execPath, ['scripts/tenant-integrity.js'], {
      env: { SystemRoot: process.env.SystemRoot, TENANT_AUDIT_DATABASE_URL: connectionString },
      windowsHide: true, encoding: 'utf8', timeout: 15000,
    });
    assert.equal(cli.status, expectedStatus);
    return JSON.parse(cli.stdout);
  }
  await db.query(`INSERT INTO "Restaurant" (id,slug,name,status,"updatedAt") VALUES
    ('prior1','prior1','Prior','ACTIVE',now()), ('prior2','prior2','Prior','ACTIVE',now());
    INSERT INTO "MenuCategory" (id,name,"restaurantId","updatedAt") VALUES
      ('prior-cat','Test','prior1',now());
    INSERT INTO "MenuItem" (id,name,price,"categoryId","restaurantId","updatedAt") VALUES
      ('ambiguous','private-example',1,'prior-cat',NULL,now()),
      ('mixed','private-example',2,'prior-cat','prior2',now());
    INSERT INTO "PaymentProviderEvent" (id,provider,"providerMode","providerEventId","eventType",status,"updatedAt")
      VALUES ('unmatched','test','test','synthetic','test','IGNORED',now());`);
  const before = await auditTenantIntegrity(db);
  assert.equal(before.blocked, true);
  assert.deepEqual(runReport(2), before);
  assert.ok(before.findings.some(f => f.check_name === 'MenuItem.null_owner'));
  assert.ok(before.findings.some(f => f.check_name === 'MenuItem.categoryId.ownership'));
  assert.doesNotMatch(JSON.stringify(before), /private-example|prior-cat|prior1|prior2/);
  await assert.rejects(db.query(sql), /Reconcile ownership/);
  await db.query('ROLLBACK');
  assert.deepEqual(await auditTenantIntegrity(db), before);
  // These fixture IDs have independently known owners. No heuristic repair.
  await db.query(`UPDATE "MenuItem" SET "restaurantId"='prior1' WHERE id IN ('ambiguous','mixed')`);
  assert.equal((await auditTenantIntegrity(db)).blocked, false);
  await db.query(sql);
  const report = await auditTenantIntegrity(db);
  assert.equal(report.blocked, false);
  assert.deepEqual(runReport(0), report);
  assert.deepEqual(report.findings.map(f => f.check_name), ['PaymentProviderEvent.unattributed']);
  const result = await db.query(`SELECT count(*)::int AS n FROM pg_constraint
    WHERE contype='f' AND array_length(conkey,1)=2 AND convalidated`);
  assert.equal(result.rows[0].n, 17);
}

export async function testTenantIntegrity(t, { db, request, login, staff }) {
  const conflict = (query, code = '23503') => assert.rejects(db.query(query),
    error => error.code === code || (code === '23503' && error.code === '23001'));
  await t.test('tenant-local keys, snapshot deletion, nulls and composite foreign keys', async () => {
    await db.query(`INSERT INTO "RestaurantTable" (id,label,slug,"qrToken","restaurantId","updatedAt")
      VALUES ('ta','A','shared','qa','a',now()),('tb','B','shared','qb','b',now());
      INSERT INTO "InventoryItem" (id,name,sku,unit,"restaurantId","updatedAt")
      VALUES ('ia','Stock','shared','kg','a',now()),('ib','Stock','shared','kg','b',now());
      INSERT INTO "Order" (id,name,phone,"deliveryType","totalPrice",reference,"restaurantId","tableId","tableLabel","tableSlug")
      VALUES ('hist','Test','1234','PICKUP',10,'HIST-ORDER','a','ta','A','shared');
      INSERT INTO "OrderItem" (id,name,price,quantity,"orderId","menuItemId","restaurantId")
      VALUES ('hist-line','Historic item',10,1,'hist','i','a');`);
    await conflict(`UPDATE "MenuItem" SET "categoryId"='other' WHERE id='i'`);
    await conflict(`UPDATE "Order" SET "tableId"='tb' WHERE id='hist'`);
    await conflict(`UPDATE "OrderItem" SET "menuItemId"='j' WHERE id='hist-line'`);
    await conflict(`UPDATE "RestaurantTable" SET "restaurantId"='a' WHERE id='tb'`, '23505');
    await conflict(`UPDATE "InventoryItem" SET "restaurantId"='a' WHERE id='ib'`, '23505');
    await conflict(`UPDATE "MenuItem" SET "restaurantId"=NULL WHERE id='i'`, '23502');
    await conflict(`DELETE FROM "Restaurant" WHERE id='a'`);
    await db.query(`DELETE FROM "RestaurantTable" WHERE id='ta'`);
    const history = await db.query(`SELECT "tableId","tableLabel","tableSlug","restaurantId" FROM "Order" WHERE id='hist'`);
    assert.deepEqual(history.rows[0], { tableId: null, tableLabel: 'A', tableSlug: 'shared', restaurantId: 'a' });
  });

  await t.test('optional links preserve tenant and snapshots on catalog and document deletion', async () => {
    await db.query('BEGIN');
    try {
      await db.query(`INSERT INTO "OrderItem" (id,name,price,quantity,"orderId","menuItemId","restaurantId")
      VALUES ('old-line','Past dish',15,1,'hist','i','a');
      INSERT INTO "Supplier" (id,name,"restaurantId","updatedAt") VALUES ('removed','Synthetic','a',now());
      INSERT INTO "PurchaseRequest" (id,reference,"supplierId","restaurantId","updatedAt")
      VALUES ('old-request','REQ-OLD','removed','a',now());
      INSERT INTO "PurchaseInvoice" (id,"invoiceNumber","invoiceDate","supplierId","purchaseRequestId","restaurantId","updatedAt")
      VALUES ('old-invoice','INV-OLD',now(),'removed','old-request','a',now());
      INSERT INTO "PurchaseInvoiceLine" (id,"purchaseInvoiceId",description,quantity,unit,"unitCost","lineTotal","inventoryItemId","restaurantId","updatedAt")
      VALUES ('old-invoice-line','old-invoice','Past stock',1,'kg',15,15,'ia','a',now())`);
      await db.query(`DELETE FROM "Supplier" WHERE id='removed';
        DELETE FROM "MenuItem" WHERE id='i';
        DELETE FROM "InventoryItem" WHERE id='ia'`);
      const detached = await db.query(`SELECT 1 FROM "PurchaseRequest" WHERE id='old-request'
        AND "restaurantId"='a' AND "supplierId" IS NULL`);
      assert.equal(detached.rowCount, 1);
      await db.query(`DELETE FROM "PurchaseRequest" WHERE id='old-request'`);
      const snapshots = await db.query(`SELECT 1 FROM "OrderItem" WHERE id='old-line'
          AND "restaurantId"='a' AND "menuItemId" IS NULL AND name='Past dish'
        UNION ALL SELECT 1 FROM "PurchaseInvoice" WHERE id='old-invoice'
          AND "restaurantId"='a' AND "supplierId" IS NULL AND "purchaseRequestId" IS NULL
        UNION ALL SELECT 1 FROM "PurchaseInvoiceLine" WHERE id='old-invoice-line'
          AND "restaurantId"='a' AND "inventoryItemId" IS NULL AND description='Past stock' AND "lineTotal"=15`);
      assert.equal(snapshots.rowCount, 3);
    } finally {
      await db.query('ROLLBACK');
    }
  });

  const cookie = await login(staff, '192.0.2.71');
  const scope = { restaurantSlug: 'alpha' };
  const post = (path, data = {}) => request('restaurant-admin/' + path, { cookie, body: { ...scope, ...data } });
  const read = (path, token = cookie) => request('restaurant-admin/' + path + '?restaurantSlug=alpha', { cookie: token });
  const create = async (path, body) => {
    const res = await post(path, body);
    assert.equal(res.status, 200, path + ' status ' + res.status);
    return (await res.json()).data;
  };
  await t.test('menu saves use profile precision and legacy incompatible orders fail without rounding', async () => {
    await db.query(`UPDATE "RestaurantProfile" SET currency='JPY' WHERE "restaurantId"='a'`);
    try {
      assert.equal((await post('menu/items',{name:'Precision',categoryId:'c',price:10.5})).status,400);
      const update = price => request('restaurant-admin/menu/items/i',{cookie,method:'PUT',body:{...scope,price}});
      assert.equal((await update(10.5)).status,400);
      await db.query(`UPDATE "MenuItem" SET price=10.5 WHERE id='i'`);
      const body={...scope,name:'Test',phone:'123456',deliveryType:'PICKUP',items:[{id:'i',quantity:1}]};
      assert.equal((await request('orders',{body,ip:'192.0.2.211'})).status,409);
      assert.equal((await update(10)).status,200);
      await db.query('BEGIN');
      try {
        await db.query(`UPDATE "RestaurantProfile" SET currency='KWD' WHERE "restaurantId"='a';
          UPDATE "MenuItem" SET price=10.501,"priceCurrency"='KWD',"priceMinor"=10501 WHERE id='i'`);
        const waiting = request('orders',{body,ip:'192.0.2.212'});
        await db.query('SELECT pg_sleep(0.2)');
        await db.query('COMMIT');
        const result = await waiting;
        assert.equal(result.status,200);
        const { order } = (await result.json()).data;
        assert.deepEqual([order.currency,order.totalPrice],['KWD',10.501]);
        // Preserve the exact history fixture used by the pagination and mobile checks.
        await db.query(`DELETE FROM "OrderItem" WHERE "restaurantId"='a' AND "orderId"=$1`,[order.id]);
        await db.query(`DELETE FROM "Order" WHERE "restaurantId"='a' AND id=$1`,[order.id]);
      } catch(error) {
        await db.query('ROLLBACK');
        throw error;
      }
      assert.equal((await update(10.501)).status,200);
    } finally {
      await db.query(`UPDATE "RestaurantProfile" SET currency='AED' WHERE "restaurantId"='a';
        UPDATE "MenuItem" SET price=15,"priceCurrency"='AED',"priceMinor"=1500 WHERE id='i'`);
    }
  });
  await t.test('table and inventory APIs scope collisions to the authenticated tenant', async () => {
    const { table } = await create('tables', { label: 'Shared' });
    assert.equal(table.slug, 'shared');
    assert.equal((await post('tables', { label: 'Shared' })).status, 409);
    const values = { name: 'Named', sku: 'shared', unit: 'kg' };
    assert.equal((await post('inventory/items', values)).status, 409);
    await db.query(`UPDATE "InventoryItem" SET sku='other' WHERE id='ib'`);
    await create('inventory/items', { ...values, sku: 'other' });
    assert.equal((await post('inventory/movements', { itemId: 'ib', type: 'STOCK_IN', quantity: 1 })).status, 404);
  });

  await t.test('receiving, payments and recipe consumption remain single-application under contention', async () => {
    const once = async (path, body) => {
      const responses = await Promise.all([post(path, body), post(path, body)]);
      assert.equal(responses.filter(r => r.ok).length, 1, path + ' ' + responses.map(r => r.status));
      assert.ok(responses.every(r => [200, 201, 400, 409].includes(r.status)), path + ' ' + responses.map(r => r.status));
    };
    const { purchaseRequest } = await create('purchase-requests', { lines: [{ inventoryItemId: 'ia', quantity: 10 }] });
    const step = input => request('restaurant-admin/service?restaurantSlug=alpha',{cookie,body:{action:'WORK',section:'PROCUREMENT',input:{id:purchaseRequest.id,...input}}});
    assert.equal((await post('purchase-requests/'+purchaseRequest.id+'/receive')).status,409);
    for(const change of [{op:'REQUESTED'},{op:'APPROVED',currency:'AED',prices:[{id:purchaseRequest.lines[0].id,amount:'2'}]},{op:'ORDERED'}])assert.equal((await step(change)).status,200);
    await once('purchase-requests/' + purchaseRequest.id + '/receive');
    for (let n = 1; n <= 4; n++) {
      const { purchaseInvoice } = await create('purchase-invoices', {
        purchaseRequestId: purchaseRequest.id, status: 'RECORDED', invoiceNumber: 'INV-' + n, invoiceDate: '2026-12-15',
        lines: [{ inventoryItemId: 'ia', description: 'Stock', unit: 'kg', quantity: 2.5, unitCost: 8 }],
      });
      const path = 'purchase-invoices/' + purchaseInvoice.id + '/payments';
      const payment = { amount: 20, method: 'CASH', paidAt: '2026-12-15' };
      if (n === 1) {
        for (const amount of [0, -1, 0.001, '1.001', '1.000', true, 'invalid', '1e20', 1e16, 21]) {
          assert.equal((await post(path, { ...payment, amount })).status, 400);
        }
      }
      await once(path, payment);
      assert.equal((await post(path, payment)).status, 400);
      const balance = await db.query(`SELECT count(*)::int AS n, i."totalAmount" - sum(p.amount) AS due
        FROM "PurchaseInvoice" i JOIN "PurchaseInvoicePayment" p
          ON p."purchaseInvoiceId"=i.id AND p."restaurantId"=i."restaurantId"
        WHERE i.id=$1 AND i."restaurantId"='a' AND p.status='RECORDED'
        GROUP BY i.id`, [purchaseInvoice.id]);
      assert.deepEqual(balance.rows, [{ n: 1, due: 0 }]);
    }
    await conflict(`UPDATE "PurchaseInvoiceLine" SET "inventoryItemId"='ib' WHERE "restaurantId"='a'`);
    await db.query(`INSERT INTO "MenuItemIngredient" (id,"menuItemId","inventoryItemId",quantity,unit,"updatedAt","restaurantId")
      VALUES ('recipe','i','ia',1,'kg',now(),'a')`);
    await once('recipes/apply', { orderId: 'hist' });
    const result = await db.query(`SELECT "currentStock" FROM "InventoryItem" WHERE id='ia'`);
    assert.equal(result.rows[0].currentStock, 9);
    await conflict(`DELETE FROM "InventoryItem" WHERE id='ia'`);
    await conflict(`DELETE FROM "Order" WHERE id='hist'`);
  });

  await t.test('order history has stable, tenant-scoped pages even for tied timestamps', async () => {
    await db.query(`INSERT INTO "Order" (id,name,phone,"deliveryType","totalPrice",reference,"restaurantId")
      SELECT 'page-'||n,'Test','0000','PICKUP',5,'PAGE-'||n,'a' FROM generate_series(1,52) n`);
    const filtered = await request('restaurant-admin/orders?restaurantSlug=alpha&status=NO_MATCH', { cookie });
    assert.deepEqual((await filtered.json()).data.orders, []);
    const first = (await (await read('orders')).json()).data;
    assert.equal(first.orders.length, 50);
    assert.ok(first.next);
    const page = await request('restaurant-admin/orders?restaurantSlug=alpha&before=' + encodeURIComponent(first.next), { cookie });
    const second = (await page.json()).data;
    assert.equal(second.next, null);
    const ids = new Set([...first.orders, ...second.orders].map(row => row.id));
    assert.equal(ids.size, 54);
    assert.ok(ids.has('hist') && !ids.has('ORD-1001'));
  });

  await t.test('paused owner history remains readable while other access and public writes close', async () => {
    const support = await login({ ...staff, email: 'support@example.invalid' }, '192.0.2.71');
    try {
      await db.query(`UPDATE "Restaurant" SET status='PAUSED' WHERE id='a'`);
      assert.equal((await read('orders')).status, 200);
      assert.equal((await read('orders', support)).status, 403);
      assert.equal((await post('tables', { label: 'Paused' })).status, 403);
      assert.equal((await post('staff', { email: 'paused@example.invalid', role: 'SUPPORT', password: staff.password })).status, 403);
      const body = { ...scope, phone: '123456', name: 'Test' };
      assert.equal((await request('orders', { body: { ...body, deliveryType: 'PICKUP', items: [{ id: 'i', quantity: 1 }] } })).status, 404);
      assert.equal((await request('reservations', { body: { ...body, guests: 2, date: '2030-05-28', time: '14:30' } })).status, 404);
      await db.query(`UPDATE "Restaurant" SET status='ARCHIVED' WHERE id='a'`);
      assert.equal((await read('orders')).status, 403);
    } finally {
      await db.query(`UPDATE "Restaurant" SET status='ACTIVE' WHERE id='a'`);
    }
  });
}

// Run after every migration, including future Prisma-generated migrations.
export async function assertCatalog(db) {
  const { rows } = await db.query(`SELECT t.relname AS child, a.attname AS field,
    c.confdelsetcols = ARRAY[a.attnum] AS selective,
    c.convalidated AND c.conkey[1]=o.attnum AND c.confkey[1]=p.attnum AND cardinality(c.conkey)=2 AS scoped
    FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
    JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=c.conkey[2]
    JOIN pg_attribute o ON o.attrelid=t.oid AND o.attname='restaurantId'
    JOIN pg_attribute p ON p.attrelid=c.confrelid AND p.attname='restaurantId'
    WHERE c.contype='f' AND c.confdeltype='n'`);
  assert.deepEqual(rows.map(r => r.child + '.' + r.field).sort(), [
    'Order.tableId', 'OrderItem.menuItemId', 'PurchaseInvoice.purchaseRequestId',
    'PurchaseInvoice.supplierId', 'PurchaseInvoiceLine.inventoryItemId', 'PurchaseRequest.supplierId',
  ]);
  assert.ok(rows.every(r => r.selective && r.scoped));
  const acl = await db.query(`SELECT 1 FROM pg_class c, LATERAL aclexplode(c.relacl) a
    WHERE c.oid='"TenantIntegrityCounts"'::regclass AND a.grantee <> c.relowner`);
  assert.equal(acl.rowCount, 0);
}
