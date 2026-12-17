import { FEATURE_KEY_VALUES } from '../src/lib/features.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function testCommercial(t, { db, request, login, admin, passwordHash, origin }) {
  const cookie = await login({ ...admin, email: 'browser@example.invalid' }, '192.0.2.121');
  const endpoint = 'platform/commercial';
  const post = (body, token = cookie) => request(endpoint, { body, cookie: token });
  const price = { setup: '10.50', monthly: '20.15', annual: '200.00' };
  const packageBody = {
    action: 'save', name: 'Dining essentials', description: 'Digital menu and website', currency: 'AED',
    included: ['WEBSITE', 'MENU'], options: { GALLERY: price }, available: true, published: true, ...price,
  };
  const data = async response => {
    if (!response.ok) assert.fail('Status ' + response.status + ' ' + (await response.json()).error);
    return (await response.json()).data;
  };
  await t.test('catalog covers every feature and scoped grant queries stay selective with revoked history', async () => {
    const keys = (await db.query('SELECT key FROM "CommercialModule"')).rows.map(m => m.key);
    assert.deepEqual(keys.sort(), [...FEATURE_KEY_VALUES].sort());
    await db.query('BEGIN');
    try {
      await db.query(`INSERT INTO "ModuleGrant" (id,"restaurantId","moduleKey",source,reason,"actorId","startsAt",state,"updatedAt")
        SELECT 'old-' || n, 'a', 'MENU', 'MANUAL', 'History', 'admin', now(), 'REVOKED', now()
        FROM generate_series(1,5000) n`);
      await db.query('ANALYZE "ModuleGrant"');
      for (const query of [
        `SELECT m.key, g."moduleKey" FROM "CommercialModule" m LEFT JOIN "ModuleGrant" g
          ON g."moduleKey"=m.key AND g."restaurantId"='a' AND g.state='ACTIVE' AND g.source <> 'DEMO'
          AND g."startsAt" <= statement_timestamp() AND (g."expiresAt" IS NULL OR g."expiresAt" > statement_timestamp())`,
        `SELECT * FROM "ModuleGrant" WHERE "restaurantId"='a' ORDER BY "createdAt" DESC,id DESC LIMIT 25`,
      ]) {
        const plan = (await db.query('EXPLAIN (ANALYZE, FORMAT JSON) ' + query)).rows[0]['QUERY PLAN'][0].Plan;
        assert.match(JSON.stringify(plan), /ModuleGrant_restaurantId_(state_moduleKey_startsAt|createdAt_id)_idx/);
      }
    } finally { await db.query('ROLLBACK'); }
  });

  let version;
  await t.test('admin-only packages reject invalid dependencies, unavailable modules and precision', async () => {
    assert.equal((await post(packageBody, '')).status, 401);
    assert.equal((await request('gateway/leads', { ip: '192.0.2.127', body: {
      restaurantName: 'Test', contactName: 'Owner', phone: '123456', interestedModules: ['PAYROLL'],
    } })).status, 400);
    for (const included of [['WEBSITE','PAYROLL'], ['MENU'], ['WEBSITE','TABLE_QR_ORDERING'], ['WEBSITE','UNKNOWN']]) {
      assert.equal((await post({ ...packageBody, included })).status, 400);
    }
    assert.equal((await post({ ...packageBody, monthly: '2.999' })).status, 400);
    version = await data(await post(packageBody));
    assert.equal(version.number, 1);
    assert.equal(version.monthly, price.monthly);
    await assert.rejects(db.query('UPDATE "PackageVersion" SET monthly=0 WHERE id=$1', [version.id]), /immutable/);
    await assert.rejects(db.query('DELETE FROM "PackageVersion" WHERE id=$1', [version.id]), /immutable/);
  });

  await t.test('Chromium compares offers, submits a tampered price and opens the admin catalog', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ extraHTTPHeaders: { 'x-fixture-ip': '192.0.2.123' }, viewport: { width: 1280, height: 880 } });
      page.setDefaultTimeout(10000);
      await page.route('**/*', async route => {
        const req = route.request();
        if (!req.url().startsWith(origin + '/')) return route.abort();
        if (req.url().endsWith('/api/gateway/leads')) {
          return route.continue({ postData: JSON.stringify({ ...req.postDataJSON(), monthly: '0', indicativePricing: { monthly: '0' } }) });
        }
        return route.continue();
      });
      await page.goto(origin + '/?package=' + version.id + '#request-demo');
      await page.getByText('Customize Dining essentials').waitFor();
      await page.locator('form input[type=checkbox]').first().check();
      await page.getByText(/40.30 monthly/).waitFor();
      await page.getByLabel('Restaurant / business name').fill('Test cafe');
      await page.getByLabel('Contact name').fill('Test owner');
      await page.getByLabel('Phone / WhatsApp').fill('123456');
      await page.screenshot({ path: join(tmpdir(), 'aldayaa-offer.png') });
      await page.getByRole('button', { name: 'Send customization request' }).click();
      await page.getByText('Request received', { exact: true }).waitFor();
      const [key, value] = cookie.split('=');
      await page.context().addCookies([{ name: key, value, url: origin, httpOnly: true }]);
      await page.goto(origin + '/platform-admin/packages');
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.getByLabel('Package name').waitFor();
      await page.screenshot({ path: join(tmpdir(), 'aldayaa-packages.png') });
      await page.getByRole('button', { name: 'Restaurant access', exact: true }).click();
      await page.getByRole('combobox', { name: 'Restaurant', exact: true }).selectOption('b');
      await page.getByText('Grant history', { exact: true }).waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true);
    } finally { await browser.close(); }
  });

  await t.test('version history, server pricing, withdrawal and immutable application scope', async () => {
    await db.query(`UPDATE "CommercialModule" SET availability='RETIRED' WHERE key='GALLERY'`);
    assert.equal((await request('gateway/estimate', { body: { versionId: version.id, extras: [] } })).status, 400);
    assert.equal((await post(packageBody)).status, 400);
    assert.equal((await post({ ...packageBody, options: {}, published: false })).status, 200);
    await db.query(`UPDATE "CommercialModule" SET availability='AVAILABLE' WHERE key='GALLERY'`);
    const revised = await data(await post({ ...packageBody, monthly: '30', packageId: version.packageId, revision: 1 }));
    assert.equal(revised.number, 2);
    const old = await db.query('SELECT "requestedModules", "indicativePricing" FROM "GatewayLead" WHERE "packageVersionId"=$1', [version.id]);
    assert.equal(old.rowCount, 1);
    assert.deepEqual(old.rows[0].requestedModules, ['WEBSITE','MENU','GALLERY']);
    assert.equal(old.rows[0].indicativePricing.monthly, '40.30');
    const estimate = id => request('gateway/estimate', { body: { versionId: id, extras: [] } });
    assert.equal((await estimate(version.id)).status, 400);
    assert.equal((await estimate(revised.id)).status, 200);
    assert.equal((await post({ action: 'archive', packageId: revised.packageId, revision: 2 })).status, 200);
    assert.equal((await estimate(revised.id)).status, 400);
  });

  await db.query(`INSERT INTO "RestaurantUser" (id,email,"passwordHash","restaurantId","updatedAt",role)
    VALUES ('beta-manager','beta@example.invalid',$1,'b',now(),'MANAGER')`, [passwordHash]);
  const manager = await login({ email: 'beta@example.invalid', password: admin.password, restaurantSlug: 'beta' }, '192.0.2.124');
  const path = 'restaurant-admin/inventory/items';
  const read = () => request(path + '?restaurantSlug=beta', { cookie: manager });
  const add = name => request(path, { cookie: manager, body: { name, restaurantSlug: 'beta', unit: 'kg' } });
  const { rows: [clock] } = await db.query('SELECT statement_timestamp() AS instant');
  const grant = { action: 'grant', keys: ['INVENTORY'], reason: 'Fixture access', source: 'TRIAL', restaurantId: 'b',
    expiresAt: new Date(clock.instant.getTime() + 3600000).toISOString() };
  await t.test('Chromium shows only entitled public links and reports separate supplier currencies', async () => {
    await db.query(`INSERT INTO "PurchaseInvoice" (id,"invoiceNumber","invoiceDate","restaurantId","updatedAt",currency,"totalAmount")
      VALUES ('kw','kw',now(),'a',now(),'KWD',2.005), ('jp','jp',now(),'a',now(),'JPY',301);
      INSERT INTO "PurchaseInvoicePayment" (id,"restaurantId","purchaseInvoiceId",currency,amount,method,"paidAt","updatedAt")
      VALUES ('kwp','a','kw','KWD',2.005,'CASH',now(),now()), ('jpp','a','jp','JPY',301,'CASH',now(),now());
      UPDATE "ModuleGrant" SET state='SUSPENDED' WHERE "restaurantId"='b' AND "moduleKey"<>'WEBSITE'`);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(origin + '/r/beta');
      assert.equal(await page.locator('a[href$="/menu"],a[href$="/gallery"],a[href$="/order"]').count(), 0);
      await db.query(`UPDATE "ModuleGrant" SET state='ACTIVE' WHERE "restaurantId"='b'`);
      await page.reload();
      assert.ok(await page.locator('a[href="/r/beta/menu"]').count());
      assert.equal(await page.locator('a[href="/r/beta/gallery"]').count(), 0);
      const owner = await login({ email: 'owner@example.invalid', password: admin.password, restaurantSlug: 'alpha' }, '192.0.2.152');
      const report = await data(await request('restaurant-admin/reports/summary?restaurantSlug=alpha&period=WEEK', { cookie: owner }));
      const rows = report.report.paymentSummary.recordedPaymentsByCurrency;
      assert.deepEqual(rows.map(r => [r.currency,r.amount]), [['JPY','301'],['KWD','2.005']]);
      const [name, value] = owner.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + '/r/alpha/admin');
      const text = await page.locator('body').innerText();
      assert.match(text, /KWD 2\.005/);
      assert.match(text, /JPY 301/);
    } finally { await browser.close(); }
  });
  await t.test('roles, scope, trial expiry and revocation are enforced by the API', async () => {
    assert.equal((await read()).status, 403);
    assert.equal((await add('Denied')).status, 403);
    assert.equal((await post(grant, manager)).status, 401);
    const page = await fetch(origin + '/r/beta/admin/inventory', { headers: { cookie: manager }, redirect: 'manual' });
    assert.ok([303,307,403,404].includes(page.status));
    assert.equal((await request('restaurant-admin/reports/summary?restaurantSlug=beta', { cookie: manager })).status, 403);
    assert.equal((await request('restaurant-admin/staff', { cookie: manager, body: {
      restaurantSlug: 'beta', email: 'forbidden@example.invalid', role: 'OWNER', password: admin.password,
    } })).status, 403);
    assert.equal((await post({ ...grant, keys: ['RECIPE_CONSUMPTION'] })).status, 400);
    assert.equal((await post({ ...grant, source: 'DEMO' })).status, 403);
    assert.equal((await post({ ...grant, expiresAt: undefined })).status, 400);
    await data(await post(grant));
    assert.equal((await read()).status, 200);
    assert.equal((await add('Allowed')).status, 200);
    const state = await data(await request(endpoint + '?restaurantId=b', { cookie }));
    const row = state.grants.find(g => g.moduleKey === 'INVENTORY');
    assert.equal(row.source, 'TRIAL');
    const event = { action: 'suspend', grantId: row.id, restaurantId: 'b', reason: 'Review access' };
    assert.equal((await post({ ...event, restaurantId: 'a' })).status, 400);
    await data(await post(event));
    assert.equal((await read()).status, 403);
    await data(await post({ ...event, action: 'resume' }));
    await db.query(`UPDATE "ModuleGrant" SET "startsAt"=now()-interval '2 days',"expiresAt"=now()-interval '1 day' WHERE id=$1`, [row.id]);
    assert.equal((await read()).status, 403);
    await data(await post({ ...grant, source: 'MANUAL', expiresAt: undefined }));
    const after = await data(await request(endpoint + '?restaurantId=b', { cookie }));
    const manual = after.grants.find(g => g.moduleKey === 'INVENTORY' && g.source === 'MANUAL');
    assert.ok(manual && after.audit.length >= 4);
    assert.equal(manual.versionId, null);
    assert.ok(after.grants.some(g => g.status === 'EXPIRED'));
    assert.equal((await request(path + '?restaurantSlug=alpha', { cookie: manager })).status, 403);
    // Hold the exclusive lifecycle lock while an authorized write queues. Commit
    // the revocation first. Its old precheck cannot authorize the queued insert.
    await db.query('BEGIN');
    let pending;
    try {
      await db.query(`SELECT id FROM "Restaurant" WHERE id='b' FOR UPDATE`);
      pending = add('Revocation race');
      let waiting = false;
      for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
        await db.query('SELECT pg_stat_clear_snapshot()');
        const check = await db.query("SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%Restaurant%FOR SHARE%'");
        waiting = check.rowCount > 0;
        if (!waiting) await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.ok(waiting);
      await db.query(`UPDATE "ModuleGrant" SET state='SUSPENDED' WHERE id=$1`, [manual.id]);
      await db.query('COMMIT');
    } finally { await db.query('ROLLBACK'); }
    assert.equal((await pending).status, 403);
    await data(await post({ ...event, grantId: manual.id, action: 'revoke' }));
    assert.equal((await read()).status, 403);
    assert.equal((await db.query(`SELECT id FROM "InventoryItem" WHERE name='Revocation race'`)).rowCount, 0);
  });
}
