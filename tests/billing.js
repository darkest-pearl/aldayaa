import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { TOTP, Secret } from 'otpauth';
import { periodEnd } from '../src/lib/paid-service.js';
import { supported } from '../src/lib/payment-adapter.js';

export async function billingTests(
  t,
  { db, provider: f, request, login, inbox, password, cookie, finance, sales, issue, policies, data, nextCode }
) {
  const rows = async (sql, ...args) => (await db.query(sql, args)).rows;
  const send = (body, token = finance) => request('platform/billing', { cookie: token, body, ip: '192.0.2.230' });
  const financeAction = async (...args) => data(await send(...args));
  const balance = async () => rows('SELECT * FROM "VerifiedPayment"');
  const refunds = async () => rows('SELECT * FROM "RefundRecord"');
  const emit = async (...args) => assert.equal((await f.emit(...args)).status, 204);
  let n = 0;
  async function setup(trial = false) {
    const slug = 'test-billing-' + ++n;
    const email = slug + '@example.invalid';
    const ip = '192.0.2.' + (230 + n);
    const customer = (body, token) => request('customer', { ip, body, cookie: token });
    const flow = await issue(email, ip);
    const { scope, perform, read } = flow;
    scope.revisionId = (
      await perform('draft', {
        currency: 'AED',
        interval: trial ? 'ANNUAL' : 'MONTHLY',
        packageVersionId: null,
        lines: [
          { key: 'WEBSITE', setup: '10.00', recurring: '5.00' },
          { key: 'MENU', setup: '1.00', recurring: '2.00' },
        ],
        setupDiscount: '1',
        recurringDiscount: '2',
        termsPolicyId: policies[3],
        taxPolicyId: policies[4],
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      })
    ).revisionId;
    await perform('approve');
    await perform('issue');
    const response = await customer({ action: 'exchange', code: await nextCode(flow) });
    await data(response);
    const token = response.headers.get('set-cookie').split(';')[0];
    const view = async () => (await data(await customer(undefined, token))).agreement;
    await data(await customer({ action: 'accept', confirm: true, revisionId: scope.revisionId }, token));
    const agreementId = (await view()).id;
    const pay = (extra = {}) => customer({ action: 'checkout', agreementId, ...extra }, token);
    assert.equal((await pay()).status, 409);
    await perform('prepare', { name: 'Saffron Table', slug, color: '#143a31' });
    await perform('provision', { slug, expected: (await read()).agreement.onboarding.updatedAt });
    await data(await customer({ action: 'owner', code: await nextCode(flow, 'OWNER'), password }));
    const restaurantId = (await read()).agreement.onboarding.restaurantId;
    const activate = (source) =>
      request('platform/operations', {
        cookie,
        body: {
          action: 'activate',
          ...scope,
          restaurantId,
          keys: ['WEBSITE', 'MENU'],
          source,
          reason: 'Sandbox exercise',
        },
      });
    assert.equal((await activate('SANDBOX')).status, 400);
    if (trial) await data(await activate('TRIAL'));
    return { view, pay, agreementId, restaurantId, staff: { restaurantSlug: slug, email, password } };
  }
  let first, session, payment, attempt;
  await t.test('exact calendar boundaries, provider minimums and isolated checkout retry', async () => {
    assert.equal(periodEnd(new Date('2024-01-31T20:12:00Z'), 'MONTHLY').toISOString(), '2024-02-29T20:12:00.000Z');
    assert.equal(periodEnd(new Date('2024-02-29T20:12:00Z'), 'ANNUAL').toISOString(), '2025-02-28T20:12:00.000Z');
    for (const [currency, value, valid] of [
      ['AED', 0n, false],
      ['AED', 199n, false],
      ['AED', 200n, true],
      ['KWD', 5000n, false],
      ['USD', 50n, true],
    ])
      assert.equal(supported(currency, value), valid);
    first = await setup();
    assert.equal((await first.pay({ amount: 1, currency: 'USD' })).status, 400);
    assert.equal((await first.pay({ agreementId: 'unknown' })).status, 409);
    assert.equal((await first.pay({ restaurantId: 'b' })).status, 400);
    f.disconnect = true;
    assert.ok((await data(await first.pay())).pending);
    f.disconnect = false;
    const results = await Promise.all([first.pay(), first.pay()]);
    for (const res of results)
      assert.ok((await data(res)).url?.startsWith('https://checkout.stripe.com/'), 'expected hosted checkout');
    assert.equal(f.sessions.size, 1);
    assert.equal(f.keys.size, 1);
    session = [...f.sessions.values()][0];
    assert.equal(session.amount_total, 1500);
    assert.equal(session.currency, 'aed');
    attempt = session.metadata.attempt;
    assert.equal((await first.view()).billing.receipt, null);
    const url = session.url;
    session.url = 'https://checkout.stripe.com.other.invalid/';
    assert.ok((await data(await first.pay())).pending);
    session.url = url;
  });
  await t.test('raw signature, size, freshness, account, test mode and event delivery contention', async () => {
    payment = f.capture(session);
    for (const opts of [
      { age: -600 },
      { age: 600 },
      { secret: randomUUID() },
      { append: ' ' },
      { fields: { livemode: true } },
      { fields: { account: 'acct_wrong' } },
    ])
      assert.equal((await f.emit(payment.id, opts)).status, 400);
    assert.equal((await f.emit(payment.id, { fields: { oversize: 'a'.repeat(66000) } })).status, 413);
    const events = () => rows('SELECT * FROM "PaymentProviderEvent" WHERE domain=$1', 'PLATFORM');
    assert.equal((await events()).length, 0);
    await Promise.all(
      [1, 2, 3].map(() => emit(session.id, { type: 'checkout.session.completed', event: 'evt_first' }))
    );
    assert.equal((await events()).length, 1);
    assert.equal((await events())[0].metadata, null);
    await f.run({ VERCEL_ENV: 'production' }, 1);
    await f.run({ PAYMENT_MODE: 'LIVE' }, 1);
    await f.run({ STRIPE_TEST_KEY: 'sk_live_invalid' }, 1);
    await f.run({ PAYMENT_SANDBOX_ID: 'f'.repeat(32) }, 1);
    f.account = 'acct_wrong';
    await f.run({}, 1);
    delete f.account;
    payment.status = 'requires_capture';
    await f.run();
    assert.equal((await balance()).length, 0);
    assert.equal((await first.view()).billing.history[0].state, 'PENDING');
    f.payments.set('pi_unmatched', { id: 'pi_unmatched', metadata: {} });
    await emit('pi_unmatched');
    await f.run();
    assert.equal((await rows('SELECT id FROM "BillingException" WHERE kind=\'UNMATCHED_OBJECT\'')).length, 1);
  });
  await t.test('declines, mismatches and cross-reference fail closed before capture', async () => {
    payment.status = 'requires_payment_method';
    await emit(payment.id, { type: 'payment_intent.payment_failed' });
    await f.run();
    assert.equal((await first.view()).billing.history[0].state, 'FAILED');
    payment.status = 'succeeded';
    for (const [target, key, value, kind] of [
      [payment, 'amount_received', 1, 'AMOUNT_MISMATCH'],
      [payment, 'currency', 'usd', 'CURRENCY_MISMATCH'],
      [payment.metadata, 'checkout', 'other', 'IDENTITY_MISMATCH'],
      [payment.latest_charge, 'captured', false, 'NOT_CAPTURED'],
    ]) {
      const before = target[key];
      target[key] = value;
      await emit(payment.id);
      await f.run();
      assert.equal((await balance()).length, 0);
      assert.ok((await rows('SELECT id FROM "BillingException" WHERE kind=$1', kind)).length, kind);
      target[key] = before;
    }
  });
  await t.test('verified capture survives grant rollback, stale delivery and independent recovery', async () => {
    await db.query('ALTER TABLE "PaidActivation" ADD CONSTRAINT interrupted CHECK(false)');
    try {
      await emit(payment.id);
      await Promise.all([f.run(), f.run()]);
      assert.equal((await balance()).length, 1);
      assert.equal((await rows('SELECT id FROM "ServicePeriod"')).length, 0);
      assert.equal((await first.pay()).status, 409);
      assert.equal((await first.view()).billing.receipt.amount, '15.00');
      assert.ok((await rows('SELECT id FROM "BillingException" WHERE kind=\'FULFILLMENT_PENDING\'')).length);
    } finally {
      await db.query('ALTER TABLE "PaidActivation" DROP CONSTRAINT interrupted');
    }
    assert.equal((await send(undefined, sales)).status, 403);
    const retry = { action: 'retryPayment', id: attempt };
    assert.equal((await send(retry, sales)).status, 403);
    const older = f.olderSession(finance);
    assert.equal((await send(undefined, older)).status, 200);
    assert.equal((await send(retry, older)).status, 403);
    await financeAction(retry);
    await f.run();
    await emit(payment.id, { type: 'payment_intent.payment_failed' });
    await emit(payment.id);
    await Promise.all([f.run(), f.run()]);
    assert.equal((await balance()).length, 1);
    assert.equal((await rows('SELECT id FROM "ServicePeriod"')).length, 1);
    assert.deepEqual(
      (
        await rows(
          'SELECT "moduleKey" FROM "ModuleGrant" WHERE "paidActivationId"=$1 ORDER BY 1',
          session.metadata.checkout
        )
      ).map((g) => g.moduleKey),
      ['MENU', 'WEBSITE']
    );
    await assert.rejects(db.query('DELETE FROM "VerifiedPayment"'), /immutable/);
    assert.ok((await first.view()).billing.receipt.end);
    const token = await login(first.staff, '192.0.2.242');
    assert.equal(
      (
        await request('restaurant-admin/menu/categories?restaurantSlug=' + first.staff.restaurantSlug, {
          cookie: token,
        })
      ).status,
      200
    );
    assert.equal((await send(undefined, token)).status, 401);
  });

  await t.test('refund reservations, approval separation, canonical partial and remaining balance', async () => {
    const id = session.metadata.checkout;
    const body = {
      action: 'request',
      id,
      amount: '9',
      currency: 'AED',
      reason: 'CUSTOMER_REQUEST',
      requestKey: randomUUID(),
    };
    assert.equal((await send({ ...body, currency: 'USD' })).status, 403);
    assert.equal((await send({ ...body, amount: '16' })).status, 403);
    const denied = await financeAction({ ...body, requestKey: randomUUID(), amount: '15' });
    await financeAction({ action: 'approve', id: denied.id }, cookie);
    await f.run();
    const failed = f.refunds.get('re_' + denied.id);
    failed.status = 'failed';
    await emit(failed.id, { type: 'refund.failed' });
    await f.run();
    assert.equal((await refunds()).length, 0);
    assert.equal((await rows('SELECT state FROM "RefundRequest" WHERE id=$1', denied.id))[0].state, 'FAILED');
    const contenders = await Promise.all([send(body), send({ ...body, requestKey: randomUUID() })]);
    assert.deepEqual(contenders.map((r) => r.status).sort(), [200, 403]);
    const { id: requestId } = await data(contenders.find((r) => r.ok));
    const approve = { id: requestId, action: 'approve' };
    assert.equal((await send(approve)).status, 403);
    await financeAction(approve, cookie);
    await Promise.all([f.run(), f.run()]);
    assert.equal(f.refunds.size, 2);
    assert.equal((await refunds()).length, 0);
    const refund = f.refunds.get('re_' + requestId);
    refund.amount = 800;
    await emit(refund.id, { type: 'refund.updated' });
    await f.run();
    assert.equal((await refunds()).length, 0);
    refund.amount = 900;
    payment.latest_charge.amount_refunded = 900;
    refund.status = 'succeeded';
    await emit(refund.id, { type: 'refund.updated' });
    await f.run();
    assert.equal((await refunds())[0].refunded, '900');
    const other = await financeAction({ ...body, amount: '6', requestKey: randomUUID() });
    await financeAction({ action: 'approve', id: other.id }, cookie);
    await f.run();
    const last = f.refunds.get('re_' + other.id);
    last.status = 'succeeded';
    payment.latest_charge.amount_refunded = 1500;
    await financeAction({ action: 'retryRefund', id: other.id });
    await f.run();
    assert.equal((await refunds()).length, 2);
    assert.equal((await send({ ...body, amount: '0.01', requestKey: randomUUID() })).status, 403);
    assert.equal((await first.view()).billing.receipt.refunds.length, 2);
    const totals = (await data(await send())).totals;
    assert.deepEqual(totals, [{ currency: 'AED', captured: '15.00', refunded: '15.00' }]);
    for (const view of ['refunds', 'events', 'exceptions', 'audit']) {
      const report = await data(await request('platform/billing?view=' + view, { cookie: finance }));
      assert.ok(report.rows.length > 0 && report.rows.length <= 20);
      assert.ok(!JSON.stringify(report).includes('whsec_'));
      if (view === 'exceptions') await financeAction({ action: 'review', id: report.rows[0].id });
    }
    assert.equal(
      (await rows('SELECT status FROM "Restaurant" WHERE id=$1', first.restaurantId))[0].status,
      'ACTIVE'
    );
  });
  await t.test('finance history, search and refund tab in Chromium', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      page.setDefaultTimeout(10000);
      const [name, value] = finance.split('=');
      await page.context().addCookies([{ name, value, url: f.origin, httpOnly: true }]);
      await page.goto(f.origin + '/platform-admin/billing');
      await page.getByText('All AED captures', { exact: false }).waitFor();
      await page.getByPlaceholder('Exact ID or reference').fill(payment.id);
      await page.getByRole('button', { name: 'Search or refresh' }).click();
      await page.getByText(payment.id, { exact: true }).waitFor();
      await page.getByRole('button', { name: 'refunds', exact: true }).click();
      await page.getByText('SUCCEEDED', { exact: true }).first().waitFor();
      assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true);
    } finally {
      await browser.close();
    }
  });
  await t.test(
    'tenant enrollment, code replay, recovery, password reset, factor replacement and revocation',
    async () => {
      const staff = first.staff;
      const ip = '192.0.2.244';
      const loginStaff = (otp) => login({ ...staff, otp }, ip);
      const prior = await loginStaff();
      const secure = (body) => request('security', { ip, body });
      const ask = async (purpose, reference = staff.restaurantSlug) => {
        await data(await secure({ action: 'request', email: staff.email, purpose, reference }));
        return inbox.at(-1).code;
      };
      const count = inbox.length;
      await ask('STAFF_ENROLL', 'alpha');
      assert.equal(inbox.length, count);
      const enroll = async (otp) => {
        const code = await ask('STAFF_ENROLL');
        const { seed } = await data(await secure({ action: 'begin', code }));
        const factor = new TOTP({ secret: Secret.fromBase32(seed) });
        const confirm = factor.generate({ timestamp: Date.now() - 30000 });
        const finish = { action: 'finish', code, confirm, password: staff.password };
        if (otp) assert.equal((await secure(finish)).status, 400);
        const { codes } = await data(await secure({ ...finish, otp }));
        return { factor, codes };
      };
      const { factor, codes } = await enroll();
      const access = (token) =>
        request('restaurant-admin/menu/categories?restaurantSlug=' + staff.restaurantSlug, { cookie: token });
      assert.equal((await access(prior)).status, 403);
      const denied = async (otp) =>
        assert.equal((await request('restaurant-admin/login', { ip, body: { ...staff, otp } })).status, 401);
      await denied();
      const otp = factor.generate();
      const active = await loginStaff(otp);
      await denied(otp);
      await loginStaff(codes[0]);
      await denied(codes[0]);
      assert.equal((await access(active)).status, 403);
      const reset = { action: 'finish', code: await ask('STAFF'), password: password + '1' };
      assert.equal((await secure(reset)).status, 400);
      await data(await secure({ ...reset, otp: codes[1] }));
      staff.password = reset.password;
      await denied();
      const replacement = await enroll(codes[2]);
      await denied(codes[3]);
      await loginStaff(replacement.codes[0]);
    }
  );
  for (const mode of ['active', 'expired', 'revoked']) {
    await t.test(mode + ' trial, historical activation and exact conversion under contention', async () => {
      const expiring = mode === 'expired';
      if (expiring)
        await db.query(`CREATE FUNCTION short_trial() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW."expiresAt"=date_trunc('second',clock_timestamp()) + interval '2 seconds'; RETURN NEW; END $$;
      CREATE TRIGGER short_trial BEFORE INSERT ON "Activation" FOR EACH ROW EXECUTE FUNCTION short_trial();`);
      const trial = await setup(true);
      if (expiring) {
        await db.query(`DROP TRIGGER short_trial ON "Activation";DROP FUNCTION short_trial();
        UPDATE "ModuleGrant" g SET "expiresAt"=a."expiresAt" FROM "Activation" a WHERE a."restaurantId"=g."restaurantId" AND a."expiresAt"<now()+interval '10 seconds'`);
      }
      assert.equal((await trial.pay({ agreementId: first.agreementId })).status, 409);
      const before = await rows('SELECT * FROM "Activation" WHERE "restaurantId"=$1', trial.restaurantId);
      const result = await data(await trial.pay());
      const s = f.sessions.get(result.url.split('/').at(-1));
      const p = f.capture(s);
      if (expiring) await db.query('SELECT pg_sleep(2.1)');
      const grants = () => rows('SELECT * FROM "ModuleGrant" WHERE "restaurantId"=$1', trial.restaurantId);
      const grantId = (await grants())[0].id;
      if (mode === 'active')
        await db.query(
          `INSERT INTO "ModuleGrant" (id,"restaurantId","moduleKey",source,reason,"actorId","startsAt",state,"updatedAt")
      VALUES ('independent',$1,'GALLERY','MANUAL','Fixture','admin',now(),'ACTIVE',now())`,
          [trial.restaurantId]
        );
      if (mode === 'revoked') {
        await db.query('BEGIN');
        try {
          await db.query('SELECT id FROM "Restaurant" WHERE id=$1 FOR UPDATE', [trial.restaurantId]);
          await db.query(`UPDATE "ModuleGrant" SET state='REVOKED' WHERE id=$1`, [grantId]);
          await emit(p.id);
          const pending = f.run();
          await db.query('SELECT pg_sleep(0.8)');
          await db.query('COMMIT');
          await pending;
        } finally {
          await db.query('ROLLBACK');
        }
      } else {
        if (expiring) await financeAction({ action: 'retryPayment', id: s.metadata.attempt });
        else await emit(p.id);
        await Promise.all([f.run(), f.run()]);
      }
      const history = await grants();
      assert.equal(history.filter((g) => g.source === 'SANDBOX').length, mode === 'revoked' ? 0 : 2);
      assert.equal(history.filter((g) => g.source === 'TRIAL').length, 2);
      if (mode === 'active') assert.equal(history.find((g) => g.id === 'independent').state, 'ACTIVE');
      assert.deepEqual(
        await rows('SELECT * FROM "Activation" WHERE "restaurantId"=$1', trial.restaurantId),
        before
      );
      assert.equal((await trial.view()).billing.receipt.amount, '15.00');
    });
  }
}
