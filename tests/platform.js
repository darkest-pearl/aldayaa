import { enrollmentCode } from './enrollment.js';
import assert from 'node:assert/strict';
import { TOTP, Secret } from 'otpauth';
import { chromium } from 'playwright';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export async function testPlatform(t, { db, request, login, admin, passwordHash, origin, inbox }) {
  const endpoint = 'platform/operations';
  const password = admin.password;
  const ip = '192.0.2.173';
  let cookie, sales, onboarding, support;
  const policies = [];
  const send = (body, token = cookie) => request(endpoint, { cookie: token, body, ip });
  const get = (kind, token = cookie) => request(endpoint + '?kind=' + kind, { cookie: token, ip });
  const read = async (response, stage) => {
    const json = await response.json();
    if (!json.success) assert.fail(stage + ' ' + response.status + ' ' + json.error);
    return json.data;
  };
  const doIt = async (body) => read(await send(body), body.action + ' ' + (body.kind || ''));
  let address = 175;
  const secure = (body) => request('security', { body, ip: '192.0.2.' + address });
  const enroll = async (email, group) => {
    address++;
    if (group) await doIt({ action: 'invite', email, groups: [group] });
    else await read(await secure({ action: 'request', purpose: 'ENROLL', email }), 'start');
    if (email === 'retry@example.invalid') {
      const job = (await read(await get('delivery'), 'delivery')).rows[0];
      assert.equal(job.state, 'QUEUED');
      assert.equal(job.attempts, 1);
      const attempts = await Promise.all([
        send({ action: 'retry', id: job.id }),
        send({ action: 'retry', id: job.id }),
      ]);
      assert.ok(attempts.some((r) => r.ok));
      assert.equal(inbox.filter((x) => x.recipient === email).length, 1);
    }
    assert.ok(inbox.at(-1)?.recipient === email, 'Synthetic dispatch missing');
    const code = inbox.at(-1).code;
    const { seed } = await read(await secure({ action: 'begin', code }), 'begin');
    const totp = new TOTP({ secret: Secret.fromBase32(seed) });
    const confirm = await enrollmentCode(totp);
    const { codes } = await read(await secure({ action: 'finish', code, password, confirm }), 'confirm');
    assert.equal((await secure({ action: 'finish', code, password, confirm })).status, 400);
    const sign = (otp) => request('admin/login', { ip, body: { email, password, otp } });
    assert.equal((await sign(confirm)).status, 401);
    assert.equal((await sign()).status, 401);
    if (!group) await db.query(`UPDATE "AdminUser" SET groups=ARRAY['OWNER'] WHERE id='platform-owner'`);
    // Verify a live TOTP login, then prove recovery revokes that session.
    const first = await login({ email, password, otp: totp.generate() }, '192.0.2.' + address);
    const session = await login({ email, password, otp: codes[0] }, '192.0.2.' + address);
    assert.equal(
      (await request('admin/login', { ip: '192.0.2.' + address, body: { email, password, otp: codes[0] } })).status,
      401
    );
    assert.equal((await get('customers', first)).status, 401);
    return session;
  };
  await t.test('MFA confirmation, replay denial, one-use recovery, delegation and retry', async () => {
    await db.query(
      `INSERT INTO "AdminUser"(id,email,"passwordHash") VALUES ('platform-owner','platform@example.invalid',$1)`,
      [passwordHash]
    );
    cookie = await enroll('platform@example.invalid');
    sales = await enroll('sales@example.invalid', 'SALES');
    onboarding = await enroll('onboarding@example.invalid', 'ONBOARDING');
    support = await enroll('retry@example.invalid', 'SUPPORT');
    assert.equal((await get('operators', sales)).status, 403);
    const before = inbox.length;
    await secure({ action: 'request', purpose: 'ADMIN', email: 'nobody@example.invalid' });
    assert.equal(inbox.length, before);
    await secure({ action: 'request', purpose: 'ADMIN', email: 'sales@example.invalid' });
    const reset = { action: 'finish', code: inbox.at(-1).code, password: password + '1' };
    assert.equal((await secure(reset)).status, 400);
    assert.equal((await get('customers', sales)).status, 200);
    await doIt({ action: 'invite', email: 'cancel@example.invalid', groups: ['FINANCE'] });
    const cancelled = inbox.at(-1).code;
    const pending = (await read(await get('operators'), 'invitation')).pending[0];
    await doIt({ action: 'cancel', id: pending.id });
    assert.equal((await secure({ action: 'begin', code: cancelled })).status, 400);
    const demo = await login({ ...admin, email: 'browser@example.invalid' }, '192.0.2.180');
    assert.equal((await get('operators', demo)).status, 403);
    assert.equal(
      (await request('admin/users/platform-owner', { method: 'PUT', cookie: demo, body: { password } })).status,
      404
    );
    assert.equal(
      (await send({ action: 'access', id: 'platform-owner', version: 3, groups: ['SALES'], active: false })).status,
      403
    );
    assert.equal(
      (await send({ action: 'invite', groups: ['OWNER'], email: 'another@example.invalid' }, sales)).status,
      403
    );
    assert.equal((await db.query('SELECT id FROM "DeliveryJob" WHERE ciphertext IS NOT NULL')).rowCount, 0);
  });
  if (!cookie || !onboarding || !support) throw Error('Platform setup incomplete');
  await t.test(
    'versioned policies, restricted settings and publication with no draft or unpublished story leak',
    async () => {
      const base = { from: '2020-01-01', until: '2099-01-01' };
      const publish = async (kind, data) => {
        const { id } = await doIt({ action: 'save', kind, data });
        const body = { action: 'publish', kind, id, expected: null };
        assert.equal((await send(body, sales)).status, 403);
        await doIt(body);
        return id;
      };
      for (const currency of ['KWD', 'AED']) {
        for (const name of currency === 'KWD' ? ['Test v1', 'Test v2'] : ['Fixture 1']) {
          policies.push(
            await publish('TERMS', { ...base, name, currency, text: 'Synthetic terms for automated testing only.' })
          );
        }
        policies.push(
          await publish('TAX', {
            ...base,
            name: 'Synthetic test tax',
            currency,
            basisPoints: currency === 'KWD' ? 500 : 0,
          })
        );
      }
      const contact = 'business@example.invalid';
      await publish('SETTINGS', {
        brand: 'Test Gateway',
        contact,
        support: 'help@example.invalid',
        intervals: ['MONTHLY', 'ANNUAL'],
        currency: 'AED',
        validDays: 10,
        trialDays: 7,
        notifications: true,
        maintenance: false,
        policies,
      });
      const site = {
        heading: 'Synthetic gateway preview',
        description: 'Test description',
        intro: 'About us',
        services: 'Test services',
        cta: 'Request customization',
        contact,
        seoTitle: 'Synthetic gateway',
        seoDescription: 'Gateway test',
        faq: [],
        stories: [{ name: 'Fixture', text: 'Hidden test story', publish: false }],
      };
      assert.equal(
        (await send({ action: 'save', kind: 'WEBSITE', data: { ...site, heading: '<script>' } })).status,
        400
      );
      const first = await publish('WEBSITE', site);
      const replacement = await doIt({
        action: 'save',
        kind: 'WEBSITE',
        data: { ...site, heading: 'Alternate version' },
      });
      await doIt({ action: 'publish', kind: 'WEBSITE', id: replacement.id, expected: first });
      const restored = await doIt({ action: 'rollback', kind: 'WEBSITE', id: first });
      await doIt({ action: 'publish', kind: 'WEBSITE', id: restored.id, expected: replacement.id });
      await doIt({ action: 'save', kind: 'WEBSITE', data: { ...site, heading: 'Private preview' } });
      const html = await (await fetch(origin)).text();
      assert.ok(
        html.includes(site.heading) && !html.includes('Private preview') && !html.includes('Hidden test story')
      );
    }
  );
  await t.test('mobile customer console and desktop revision preview', async () => {
    const browser = await chromium.launch();
    try {
      const [name, value] = cookie.split('=');
      for (const [width, path, label] of [
        [390, 'customers', 'Search'],
        [1366, 'gateway-website', 'Save draft'],
      ]) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        await page.context().addCookies([{ name, value, url: origin, httpOnly: true }]);
        await page.goto(origin + '/platform-admin/' + path);
        await page.getByRole('button', { name: label, exact: true }).waitFor({ timeout: 7000 });
        assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth));
        if (width > 500) {
          await page.locator('summary').last().click();
          const nav = await page.locator('header nav').boundingBox();
          const account = await page.getByText('platform@example.invalid', { exact: true }).first().boundingBox();
          assert.ok(nav.y > account.y + account.height);
        }
        await page.screenshot({ path: join(tmpdir(), 'aldayaa-80-' + width + '.png') });
      }
    } finally {
      await browser.close();
    }
  });

  async function activateTrial(scope, email, session) {
    const { restaurantId } = scope;
    const status = async () =>
      (await db.query('SELECT status FROM "Restaurant" WHERE id=$1', [restaurantId])).rows[0].status;
    const body = {
      ...scope,
      action: 'activate',
      keys: ['WEBSITE', 'MENU'],
      source: 'TRIAL',
      reason: 'Explicit synthetic approval',
    };
    const customers = await read(await get('customers'), 'Customer review');
    assert.ok(customers.rows.some((r) => r.restaurantId === restaurantId && r.task === 'Authorize activation'));
    const limited = await read(await get('customers', support), 'Support');
    assert.ok(!JSON.stringify(limited).includes(email) && !limited.detail);
    assert.equal((await send(body, sales)).status, 403);
    assert.equal((await send({ ...body, source: 'PAID' })).status, 400);
    assert.equal((await send({ ...body, keys: ['WEBSITE', 'INVENTORY'] })).status, 403);
    await db.query(`ALTER TABLE "Activation" ADD CONSTRAINT fixture_rollback CHECK(false)`);
    try {
      assert.equal((await send(body)).status, 500);
    } finally {
      await db.query('ALTER TABLE "Activation" DROP CONSTRAINT fixture_rollback');
    }
    assert.equal(await status(), 'PAUSED');
    assert.equal(
      (await db.query('SELECT * FROM "ModuleGrant" WHERE "restaurantId"=$1', [restaurantId])).rowCount,
      0
    );
    const results = await Promise.all([doIt(body), doIt(body)]);
    assert.equal(results.filter((v) => v.duplicate).length, 1);
    assert.equal(await status(), 'ACTIVE');
    const staff = { email, password, restaurantSlug: 'saffron-test' };
    const token = await login(staff, '192.0.2.183');
    const access = (type = 'menu/categories', slug = 'saffron-test') =>
      request('restaurant-admin/' + type + '?restaurantSlug=' + slug, { cookie: token });
    assert.equal((await access()).status, 200);
    assert.equal((await access('inventory/items')).status, 403);
    assert.equal((await access('menu/categories', 'alpha')).status, 403);
    assert.equal((await send(body, token)).status, 401);
    const reference = customers.rows.find((r) => r.restaurantId === restaurantId).reference;
    address++;
    await secure({ action: 'request', purpose: 'QUOTE', reference, email });
    assert.equal(inbox.at(-1).purpose, 'QUOTE');
    const renewed = await request('customer', {
      ip: '192.0.2.184',
      body: { action: 'exchange', code: inbox.at(-1).code },
    });
    assert.equal(renewed.status, 200);
    assert.equal((await request('customer', { cookie: session })).status, 403);
    await db.query(`UPDATE "Restaurant" SET status='PAUSED' WHERE id=$1`, [restaurantId]);
    await secure({ action: 'request', purpose: 'STAFF', email, reference: staff.restaurantSlug });
    const reset = { action: 'finish', code: inbox.at(-1).code, password: password + '1' };
    assert.equal((await secure(reset)).status, 200);
    assert.equal((await secure(reset)).status, 400);
    assert.equal((await access()).status, 403);
    await login({ ...staff, password: reset.password }, '192.0.2.185');
    await db.query(`UPDATE "Restaurant" SET status='ACTIVE' WHERE id=$1`, [restaurantId]);
    assert.equal(
      (
        await request('platform/commercial', {
          cookie,
          body: {
            action: 'grant',
            restaurantId,
            keys: ['GALLERY'],
            source: 'MANUAL',
            reason: 'Not within the agreement',
          },
        })
      ).status,
      403
    );
    const grants = (await db.query('SELECT * FROM "ModuleGrant" WHERE "restaurantId"=$1', [restaurantId])).rows;
    assert.equal(grants.length, 2);
    for (const grant of grants) {
      assert.ok(grant.source === 'TRIAL' && grant.expiresAt);
      await read(
        await request('platform/commercial', {
          cookie,
          body: { action: 'revoke', restaurantId, grantId: grant.id, reason: 'Trial ended' },
        }),
        'revoke'
      );
    }
    const fresh = await login({ ...staff, password: reset.password }, '192.0.2.186');
    assert.equal(
      (await request('restaurant-admin/menu/categories?restaurantSlug=saffron-test', { cookie: fresh })).status,
      403
    );
    assert.equal(
      (await db.query('SELECT * FROM "PaymentProviderEvent" WHERE "restaurantId"=$1', [restaurantId])).rowCount,
      0
    );
    const user = (await read(await get('operators'), 'operators')).rows.find(
      (r) => r.email === 'retry@example.invalid'
    );
    await doIt({ action: 'access', id: user.id, groups: user.groups, active: false, version: user.sessionVersion });
    assert.equal((await get('customers', support)).status, 401);
  }
  const finance=await enroll('finance@example.invalid','FINANCE');
  return { cookie, finance,sales, onboarding, policies, activateTrial };
}
