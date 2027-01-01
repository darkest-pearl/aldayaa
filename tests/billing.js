import { enrollmentCode } from './enrollment.js';
import { nextBoundary, prorate } from '../src/lib/subscription.js';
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
  async function setup(trial = false,offers=[],keys=null) {
    const slug = 'test-billing-' + ++n;
    const email = slug + '@example.invalid';
    const ip = '192.0.2.' + (230 + n);
    const customer = (body, token) => request('customer', { ip, body, cookie: token });
    const flow = await issue(email, ip);
    const { scope, perform, read } = flow;
    scope.revisionId = (
      await perform('draft', {
        offers,
        currency: 'AED',
        interval: trial && !offers.length ? 'ANNUAL' : 'MONTHLY',
        packageVersionId: null,
        lines: keys ? keys.map(key=>({key,setup:'1',recurring:'1'})) : [
          { key: 'WEBSITE', setup: '10.00', recurring: '5.00' },
          { key: 'MENU', setup: '1.00', recurring: '2.00' },
          ...(!trial && offers.length ? [{key:'RESERVATIONS',setup:'0',recurring:'0'}]:[]),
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
    return {
      token,
      change: (body) => request('customer', { body, cookie: token, ip: '198.51.100.' + n }),
      view,
      pay,
      agreementId,
      restaurantId,
      staff: { restaurantSlug: slug, email, password },
    };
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
        const confirm = await enrollmentCode(factor);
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
      if (mode === 'revoked') {
        const row = (await data(await request('platform/billing?q=' + s.metadata.attempt, { cookie }))).rows[0];
        const action = { action: 'reviewTrial', id: row.checkout, snapshot: row.trial.hash };
        assert.equal((await send(action)).status, 403);
        await financeAction(action, cookie);
        await f.run();
        assert.ok((await trial.view()).billing.subscription);
      }
    });
  }
  await t.test('anchored month ends, leap years and integer proration', () => {
    const jan = new Date('2024-01-31T18:00:00Z');
    const feb = nextBoundary(jan, 'MONTHLY');
    assert.equal(nextBoundary(feb, 'MONTHLY', jan).toISOString(), '2024-03-31T18:00:00.000Z');
    let anniversary = feb;
    for (let i = 0; i < 4; i++) anniversary = nextBoundary(anniversary, 'ANNUAL', feb);
    assert.equal(anniversary.getUTCDate(), 29);
    assert.equal(prorate(999999999999999n, new Date(0), new Date(100), new Date(50)), 500000000000000n);
  });
  let account;
  const current = async () => (await account.view()).billing.subscription;
  const change = async (action, s = undefined, extra = {}) => {
    s ||= await current();
    return account.change({
      action,
      subscriptionId: s.id,
      plan: action === 'acceptChange' ? s.proposal.id : (s.scheduled || s.current).id,
      boundary: s.through,
      confirm: true,
      ...extra,
    });
  };
  const tick = (time, offset = 0) =>
    f.run({ FIXTURE_BILLING_TIME: new Date(Date.parse(time) + offset).toISOString() });
  const query = async (view, q = '') =>
    data(await request('platform/billing?view=' + view + '&q=' + q, { cookie: finance }));
  const consent = async () => {
    const setup = f.finish((await data(await change('consent'))).url);
    await emit(setup.id, { type: 'checkout.session.completed' });
    return setup;
  };
  const propose = async (interval, keys, offers=[]) => {
    const s = await current();
    await financeAction({
      action: 'propose',offers,
      id: s.id,
      base: s.current.id,
      interval,
      packageVersionId: null,
      termsPolicyId: policies[3],
      taxPolicyId: policies[4],
      recurringDiscount: '1',
      lines: keys.map((key) => ({ key, recurring: interval === 'ANNUAL' ? '25' : '6' })),
    });
    const draft = await current();
    assert.equal(draft.current.id, s.current.id);
    assert.equal(draft.proposal.pricing.interval, interval);
    await data(await change('acceptChange', draft));
    assert.equal((await current()).scheduled.id, draft.proposal.id);
  };
  await t.test('verified opt-in, cancellation, reversal and customer isolation', async () => {
    account = await setup();
    const cs = f.sessions.get((await data(await account.pay())).url.split('/').at(-1));
    await emit(f.capture(cs).id);
    await f.run();
    const initial = await current();
    assert.equal(initial.enabled, false);
    assert.equal((await change('consent', initial, { amount: '15' })).status, 400);
    assert.equal((await change('consent', (await first.view()).billing.subscription)).status, 403);
    await consent();
    assert.equal((await current()).enabled, false);
    await f.run();
    assert.equal((await current()).enabled, true);
    await data(await change('cancelRenewal'));
    assert.equal((await current()).state, 'ENDING');
    await data(await change('reverseCancellation'));
    assert.equal((await current()).enabled, true);
    assert.ok((await query('subscriptions', initial.id)).rows[0].editor.allowed);
    for (const v of ['trials', 'changes', 'holds']) await query(v);
  });
  await t.test('monthly invoice, competing scheduler, interrupted confirmation and concurrent retry', async () => {
    const { through, id } = await current();
    const invoice = async () => (await current()).invoices[0];
    f.competing = true;
    await tick(through);
    assert.ok(await invoice());
    assert.equal((await invoice()).attempts, 0);
    f.competing = false;
    f.invoiced = true;
    await tick(through, 95000);
    assert.equal((await invoice()).attempts, 0);
    f.invoiced = false;
    f.interrupt = true;
    await tick(through, 190000);
    assert.equal((await invoice()).state, 'CONFIRMING');
    f.interrupt = false;
    await Promise.all([tick(through, 300000), tick(through, 300000)]);
    const paid = await invoice();
    assert.equal(paid.amount, '5.00');
    assert.equal(paid.state, 'PAID');
    assert.equal(paid.pricing.setup.total, '0.00');
    assert.equal(paid.start, through);
    assert.equal((await current()).through, paid.end);
    const pi = f.payments.get('pi_invoice_' + paid.id);
    await emit(pi.id);
    await emit(pi.id, { type: 'payment_intent.payment_failed' });
    f.balances = [
      {
        id: 'txn_confirmed',
        amount: 500,
        fee: 25,
        source: pi.latest_charge.id,
        currency: 'aed',
        status: 'available',
      },
      { id: 'txn_unknown', amount: 123, fee: 5, source: 'ch_unknown', currency: 'aed', status: 'available' },
    ];
    f.payouts = [
      { id: 'po_contract', livemode: false, automatic: true, amount: 475, currency: 'aed', status: 'paid' },
    ];
    await tick(through, 350000);
    assert.equal((await query('collections', id)).rows.length, 1);
    assert.equal(
      (await query('settlement', 'txn_confirmed')).rows.find((r) => r.kind === 'BALANCE').feeMinor,
      '25'
    );
    assert.equal((await query('settlement', 'PAYOUT')).rows[0].status, 'paid');
    assert.ok((await query('exceptions', 'UNMATCHED_BALANCE')).rows.length);
    for (const name of [
      'RenewalPeriod',
      'RenewalCapture',
      'SubscriptionRevision',
      'SubscriptionEvent',
      'SettlementObservation',
    ])
      await assert.rejects(db.query('DELETE FROM "' + name + '"'), /immutable/);
  });
  await t.test('approved upgrade, annual failure, grace, method recovery and monthly downgrade', async () => {
    await propose('ANNUAL', ['WEBSITE', 'MENU', 'GALLERY']);
    const s = await current();
    f.decline = true;
    await tick(s.through);
    const grace = await current();
    assert.equal(grace.state, 'GRACE');
    assert.equal(grace.through, s.through);
    assert.equal(grace.invoices[0].amount, '74.00');
    await tick(s.through, 86400000);
    assert.equal((await current()).invoices[0].attempts, 2);
    await tick(s.through, 3 * 86400000);
    assert.equal((await current()).state, 'PAST_DUE');
    f.decline = false;
    await consent();
    await tick(s.through, 3 * 86400000 + 1000);
    const annual = await current();
    assert.equal(annual.current.pricing.interval, 'ANNUAL');
    assert.equal(annual.invoices[0].issued, true);
    assert.equal(new Date(annual.through).getUTCFullYear(), new Date(s.through).getUTCFullYear() + 1);
    await propose('MONTHLY', ['WEBSITE']);
    await tick(annual.through);
    const monthly = await current();
    assert.equal(monthly.current.pricing.items.length, 1);
    assert.equal(monthly.invoices.length, 3);
    assert.equal(monthly.events.length, 10);
    assert.equal(monthly.more, true);
    const next = (await data(await request('customer?page=2', { cookie: account.token }))).agreement.billing
      .subscription;
    assert.equal(next.page, 2);
    assert.ok(next.events.length > 0 && next.events.length <= 10);
    assert.equal(next.invoices.length, 0);
    assert.deepEqual(next.current, monthly.current);
    assert.equal(monthly.invoices[0].start, annual.through);
    assert.equal((await rows('SELECT * FROM "RenewalPeriod"')).length, 3);
  });
  await t.test('customer documents in Chromium, durable dispute hold and controlled immediate stop', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      const [name, value] = account.token.split('=');
      await page
        .context()
        .addCookies([{ name, value, url: f.origin.replace('http:', 'https:'), httpOnly: true, secure: true }]);
      await page.goto(f.origin + '/customer');
      await page.getByText('Service invoices', { exact: true }).waitFor({ timeout: 6000 });
      await page.locator('details').filter({ hasText: 'Download invoice' }).first().locator('summary').click();
      const download = page.waitForEvent('download', { timeout: 5000 });
      await page.getByText('Download invoice (JSON)').first().click();
      assert.match((await download).suggestedFilename(), /^service-.*json$/);
    } finally {
      await browser.close();
    }
    const s = await current();
    const pi = f.payments.get('pi_invoice_' + s.invoices[0].id);
    const charge = pi.latest_charge.id;
    await emit('dp_review', {
      type: 'charge.dispute.created',
      fields: { data: { object: { id: 'dp_review', charge } } },
    });
    await tick(s.through);
    assert.equal((await current()).invoices.length, 3);
    assert.ok((await query('holds', charge)).rows.length);
    const stop = { action: 'stopNow', id: s.id, reason: 'Dispute review' };
    assert.equal((await send(stop)).status, 403);
    await financeAction(stop, cookie);
    assert.equal((await current()).state, 'STOPPED');
    assert.equal(
      (await rows('SELECT status FROM "Restaurant" WHERE id=$1', account.restaurantId))[0].status,
      'ACTIVE'
    );
  });

  await t.test('expired paid modules require renewed capture and fresh authorization', async () => {
    account = await setup();
    const hosted = f.sessions.get((await data(await account.pay())).url.split('/').at(-1));
    const staff = account.staff;
    const checkMenu = (token) =>
      request('restaurant-admin/menu/categories?restaurantSlug=' + staff.restaurantSlug, { cookie: token });
    await db.query(`CREATE FUNCTION short_paid() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW."endsAt"=NEW."startsAt"+interval '2 seconds';RETURN NEW;END $$;
      CREATE TRIGGER short_paid BEFORE INSERT ON "ServicePeriod" FOR EACH ROW EXECUTE FUNCTION short_paid();
      CREATE FUNCTION short_grant() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW."expiresAt"=NEW."startsAt"+interval '2 seconds';RETURN NEW;END $$;
      CREATE TRIGGER short_grant BEFORE INSERT ON "ModuleGrant" FOR EACH ROW WHEN (NEW.source='SANDBOX') EXECUTE FUNCTION short_grant();`);
    try {
      await emit(f.capture(hosted).id);
      await f.run();
    } finally {
      await db.query(
        'DROP TRIGGER short_paid ON "ServicePeriod";DROP FUNCTION short_paid();DROP TRIGGER short_grant ON "ModuleGrant";DROP FUNCTION short_grant()'
      );
    }
    const token = await login(staff, '198.51.100.87');
    await db.query('SELECT pg_sleep(2.1)');
    assert.equal((await checkMenu(token)).status, 403);
    const s = await current();
    assert.equal(s.state, 'EXPIRED');
    await consent();
    assert.equal((await checkMenu(token)).status, 403);
    await f.run();
    const resumed = await current();
    assert.equal(resumed.invoices[0].issued, true);
    assert.ok(resumed.invoices[0].start > s.through);
    assert.equal((await checkMenu(token)).status, 200);
    await data(await change('cancelRenewal'));
    await tick(resumed.through);
    assert.equal((await current()).state, 'CANCELLED');
    assert.equal((await current()).invoices.length, 1);
  });

  for (const [point, stop, interrupt] of [
    ['prepare', false, false],
    ['confirm', true, false],
    ['confirm', false, true],
  ]) {
    await t.test(
      'collection boundary ' +
        point +
        (stop ? ' immediate stop' : ' cancellation') +
        (interrupt ? ' after transport loss' : ''),
      async () => {
        account = await setup();
        const hosted = f.sessions.get((await data(await account.pay())).url.split('/').at(-1));
        await emit(f.capture(hosted).id);
        await f.run();
        await consent();
        await f.run();
        const s = await current();
        const gate = { point, arrived: Promise.withResolvers(), release: Promise.withResolvers() };
        f.gate = gate;
        f.interrupt = interrupt;
        const work = tick(s.through);
        let invoice;
        try {
          await Promise.race([
            gate.arrived.promise,
            work.then(() => assert.fail('collection did not reach ' + point)),
          ]);
          const pending = await current();
          invoice = pending.invoices[0].id;
          if (stop) await financeAction({ action: 'stopNow', id: s.id, reason: 'Boundary test' }, cookie);
          else await data(await change('cancelRenewal'));
          assert.equal(
            (await current()).state,
            point === 'prepare' ? 'ENDING' : stop ? 'STOP_PENDING' : 'CANCEL_PENDING'
          );
        } finally {
          gate.release.resolve();
          f.gate = null;
          await work;
          f.interrupt = false;
        }
        if (interrupt) assert.equal((await current()).state, 'CANCEL_PENDING');
        await tick(s.through, 300000);
        const after = await current();
        assert.equal(after.through, s.through);
        assert.equal(after.invoices[0].issued, false);
        assert.equal(after.invoices[0].state, point === 'prepare' ? 'CANCELLED' : 'REVIEW');
        assert.equal(
          [...f.keys].filter((k) => k.startsWith('collect:' + invoice + ':')).length,
          point === 'prepare' ? 0 : 1
        );
        if (point === 'confirm') {
          assert.equal(after.state, 'CAPTURE_REVIEW');
          assert.ok(after.invoices[0].verified);
          assert.equal(
            (
              await rows(
                `SELECT id FROM "BillingException" WHERE reference=$1 AND kind='REFUND_ACCESS_REVIEW'`,
                invoice
              )
            ).length,
            1
          );
        }
      }
    );
  }

  await t.test('commercial service purchase, isolated worker, period limits and downgrade', async()=>{
    const {marketJourney}=await import('./market-journey.js');
    await marketJourney({cookie,finance,db,request,login,data,setup,emit,f,consent,change,current,propose,tick,use:x=>{account=x}});
  });
}
