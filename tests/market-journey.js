import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { drain } from '../src/lib/agent-worker.js';

export async function marketJourney({
  cookie,
  finance,
  db,
  request,
  login,
  data,
  setup,
  emit,
  f,
  consent,
  change,
  current,
  propose,
  tick,
  use: selectAccount,
}) {
  const send = (body, token = cookie) =>
    request('platform/commercial', { cookie: token, body, ip: '198.51.100.172' });
  const save = async (body) => data(await send(body));
  const terms = {
    action: 'OFFER',
    family: 'SERVICE',
    kind: 'EXECUTIVE',
    previous: null,
    members: [],
    modules: [],
    en: 'Executive briefing',
    ar: 'الموجز التنفيذي',
    termsEn: 'Internal support. End at boundary.',
    termsAr: 'دعم داخلي وإلغاء عند نهاية المدة',
    limitationsEn: 'Synthetic read-only briefing',
    limitationsAr: 'موجز تجريبي للقراءة فقط',
    currency: 'AED',
    interval: 'MONTHLY',
    setup: '2',
    recurring: '3',
    ceiling: 1,
    limits: {
      tasks: 5,
      monthly: 5,
      concurrent: 2,
      objectives: 0,
      children: 0,
      requests: 0,
      input: 0,
      output: 0,
      micros: 0,
    },
  };
  const publish = async (body) => {
    const { id } = await save(body);
    const status = (state) => ({ action: 'STATUS', id, state });
    assert.notEqual((await send(status('PUBLISHED'))).status, 200);
    assert.notEqual((await send(status('REVIEWED'), finance)).status, 200);
    await save(status('REVIEWED'));
    await save(status('PUBLISHED'));
    return id;
  };
  const offer = await publish(terms);
  const pack = {
    ...terms,
    family: 'OPERATIONS',
    kind: null,
    members: [offer],
    limits: { ...terms.limits, tasks: 2 },
  };
  assert.notEqual((await send({ ...pack, members: [offer, offer] })).status, 200);
  assert.notEqual((await send({ ...pack, family: 'FINANCE' })).status, 200);
  assert.notEqual((await send({ ...pack, limits: { ...terms.limits, tasks: -1 } })).status, 200);
  assert.notEqual((await send({ ...terms, previous: offer, ceiling: 5 })).status, 200);
  const bundle = await publish(pack);
  const account = await setup(true, [bundle]);
  selectAccount(account);
  const { restaurantId } = account;
  const catalog = await data(
    await request('platform/commercial?market=1&restaurantId=' + restaurantId, { cookie })
  );
  assert.equal(catalog.definitions.length, 29);
  assert.equal(catalog.passes.length, 0);
  const trial = {
    action: 'PASS',
    id: offer,
    source: 'TRIAL',
    restaurantId,
    startsAt: new Date().toISOString(),
    endsAt: new Date(Date.now() + 86400000).toISOString(),
    reason: 'Trial',
  };

  const trialPass = await save(trial);
  assert.notEqual((await send(trial)).status, 200);
  const gm = await publish({
    ...terms,
    kind: 'GENERAL_MANAGER',
    ceiling: 5,
    limits: { ...terms.limits, objectives: 1 },
  });
  const short = await save({
    ...trial,
    id: gm,
    source: 'MANUAL',
    endsAt: new Date(Date.now() + 1800).toISOString(),
  });
  assert.equal((await db.query('SELECT market_live($1) ok', [trialPass.id])).rows[0].ok, true);
  const cs = f.sessions.get((await data(await account.pay())).url.split('/').at(-1));
  assert.equal(cs.amount_total, 2000);
  await save({ action: 'STATUS', id: bundle, state: 'WITHDRAWN' });
  const paid = f.capture(cs);
  await emit(paid.id);
  const start = Date.now();
  await f.run();
  console.log('Commercial synthetic fulfillment ms', Date.now() - start);
  const passes = async () => (await account.view()).billing.passes;
  const [p] = await passes();
  assert.ok(p?.live && !p.activated);
  assert.equal(p.remaining, 2);
  assert.equal(
    (await db.query('SELECT state FROM "ServicePass" WHERE id=$1', [trialPass.id])).rows[0].state,
    'REVOKED'
  );
  await browsers(f.origin, account.token, cookie);
  // Faster runners may finish the browser journey before this grant expires.
  await db.query('SELECT pg_sleep_until("endsAt") FROM "ServicePass" WHERE id=$1', [short.id]);
  assert.equal((await db.query('SELECT market_live($1) ok', [short.id])).rows[0].ok, false);
  assert.equal((await current()).current.pricing.market[0].offer.id, bundle);
  const token = await login(account.staff, '198.51.100.173');
  const api = 'restaurant-admin/agents?restaurantSlug=' + account.staff.restaurantSlug;
  const owner = (body, c = token) => request(api, { body, cookie: c, ip: '198.51.100.173' });
  const act = async (body) => data(await owner(body));
  assert.notEqual((await owner(undefined, account.token)).status, 200);
  assert.notEqual((await send(trial)).status, 200);
  assert.notEqual((await send({ ...trial, source: 'SANDBOX' })).status, 200);
  await data(
    await request('platform/agents', {
      cookie,
      body: { op: 'TENANT', restaurantId, revision: 0, paused: false, quota: 50 },
    })
  );
  const bind = { op: 'BIND', id: p.id, revision: 0 };
  assert.notEqual((await owner({ ...bind, id: 'foreign' })).status, 200);
  await act(bind);
  assert.notEqual((await owner(bind)).status, 200);
  const a = (await act()).instances.find((a) => a.kind === 'EXECUTIVE');
  assert.equal(a.active, false);
  const policy = {
    op: 'POLICY',
    id: a.id,
    revision: a.revision,
    policy: {
      level: 1,
      zone: 'Asia/Dubai',
      daily: null,
      events: false,
      delay: 1,
      target: 2,
      peak: '12:00',
      instructions: '',
      offers: [],
    },
  };
  assert.notEqual((await owner({ ...policy, policy: { ...policy.policy, level: 4 } })).status, 200);
  await act(policy);
  await db.query('BEGIN');
  try {
    await db.query(
      `UPDATE "ModuleGrant" SET state='SUSPENDED' WHERE "restaurantId"=$1 AND "moduleKey"='WEBSITE' AND source='SANDBOX'`,
      [restaurantId]
    );
    assert.equal((await db.query('SELECT agent_allowed($1) ok', [a.id])).rows[0].ok, false);
  } finally {
    await db.query('ROLLBACK');
  }

  const run = () => ({ op: 'RUN', id: a.id, revision: a.revision + 1, key: randomUUID() });
  const sample = run();
  const [x, y] = await Promise.all([act(sample), act(sample)]);
  assert.equal(x.id, y.id);
  const work = async () => {
    await db.query('SET ROLE ald_agent');
    try {
      await drain(db);
    } finally {
      await db.query('RESET ROLE');
    }
  };
  await work();
  const state = async (id) => (await db.query('SELECT state FROM "AgentTask" WHERE id=$1', [id])).rows[0].state;
  assert.equal(await state(x.id), 'DONE');
  const before = Date.now();
  const results = await Promise.all([owner(run()), owner(run())]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  console.log('Commercial concurrent last admission ms', Date.now() - before);
  const pending = (await data(results.find((x) => x.status === 200))).id;
  assert.equal((await passes())[0].remaining, 0);
  await save({ action: 'RESTRICT', restaurantId, id: p.id, state: 'REVOKED', reason: 'Review' });
  await work();
  assert.equal(await state(pending), 'STALE');
  await emit(paid.id);
  await f.run();
  assert.equal((await passes()).length, 1);
  assert.equal((await passes())[0].live, false);
  assert.equal((await act()).instances.find((i) => i.id === a.id).allowed, false);
  assert.equal(
    (
      await request('restaurant-admin/menu/categories?restaurantSlug=' + account.staff.restaurantSlug, {
        cookie: token,
      })
    ).status,
    200
  );
  await consent();
  await f.run();
  await propose('MONTHLY', ['WEBSITE', 'MENU'], [offer]);
  await publish({ ...terms, previous: offer, recurring: '9' });
  await tick((await current()).through);
  const renewed = await current();
  assert.equal(renewed.current.pricing.market[0].offer.id, offer);
  assert.equal(renewed.current.pricing.market[0].setup, '0.00');
  assert.equal(renewed.current.pricing.market[0].recurring, '3.00');
  assert.equal((await passes()).length, 2);
  await propose('MONTHLY', ['WEBSITE']);
  await tick((await current()).through);
  assert.equal((await current()).current.pricing.market, undefined);
  assert.equal((await passes()).length, 2);
  await data(await change('cancelRenewal'));
  assert.equal((await current()).state, 'ENDING');
  // A new customer buys an independent coordination package. Neither purchase
  // nor the coordinator can activate the target or override a spent pool.
  const reception = await publish({ ...terms, kind: 'RECEPTION', limits: { ...terms.limits, children: 1 } });
  const coordination = await publish({
    ...pack,
    family: 'COORDINATION',
    members: [gm, reception],
    limits: { ...pack.limits, objectives: 1, children: 1 },
  });
  const second = await setup(false, [coordination]);
  const checkout = f.sessions.get((await data(await second.pay())).url.split('/').at(-1));
  await emit(f.capture(checkout).id);
  await f.run();
  const otherId = second.restaurantId;
  const other = await login(second.staff, '198.51.100.174');
  const desk = async (body) =>
    request('restaurant-admin/agents?restaurantSlug=' + second.staff.restaurantSlug, {
      cookie: other,
      body,
      ip: '198.51.100.174',
    });
  const command = async (b) => data(await desk(b));
  const admin = async (body) => data(await request('platform/agents', { cookie, body }));
  await admin({ op: 'TENANT', restaurantId: otherId, revision: 0, paused: false, quota: 50 });
  for (const scope of ['*', otherId])
    await admin({
      op: 'GATE',
      scope,
      revision: 0,
      enabled: true,
      reasoning: false,
      limits: { requests: 1, tokens: 10000, micros: 0, concurrency: 1 },
    });
  const received = (await command()).passes;
  assert.equal(received.length, 2);
  assert.ok(received.every((x) => x.live && !x.bound));
  assert.notEqual((await desk(bind)).status, 200);
  for (const g of received) await command({ op: 'BIND', id: g.id, revision: 0 });
  const { instances } = await command();
  const target = instances.find((x) => x.kind === 'RECEPTION'),
    coordinator = instances.find((x) => x.kind === 'GENERAL_MANAGER');
  const { zone, day } = (
    await db.query(
      `SELECT "timeZone" zone,(now() AT TIME ZONE "timeZone")::date::text AS "day" FROM "RestaurantSettings" WHERE "restaurantId"=$1`,
      [otherId]
    )
  ).rows[0];
  const manager = {
    action: 'MANAGEMENT',
    op: 'MANDATE',
    id: coordinator.id,
    revision: 1,
    intents: ['DAILY'],
    targets: [{ id: target.id, revision: 2 }],
    fanout: 1,
    reasoning: false,
    tokens: 0,
    micros: 0,
  };
  assert.notEqual((await desk(manager)).status, 200);
  await command({
    ...policy,
    id: target.id,
    revision: 1,
    policy: {
      ...policy.policy,
      zone,
      guest: { scope: 'RECEPTION', currency: 'AED', from: day, to: day, staff: false, brief: false },
    },
  });
  await command(manager);
  const objective = {
    action: 'MANAGEMENT',
    op: 'PLAN',
    id: coordinator.id,
    revision: 2,
    intent: 'DAILY',
    horizon: 'TODAY',
    targets: [target.id],
    guides: [],
    budget: 1,
    calls: 0,
    minutes: 15,
    key: randomUUID(),
  };
  const job = await command(objective);
  await work();
  assert.equal(await state(job.id), 'REVIEWED');
  assert.equal((await command(objective)).id, job.id);
  assert.notEqual((await desk({ ...objective, key: randomUUID() })).status, 200);
  const ledger = (await second.view()).billing.passes;
  assert.ok(ledger.every((x) => x.poolUsed === 2 && x.remaining === 0));
  assert.equal(ledger.find((x) => x.kind === 'RECEPTION').children, 1);
  await save({
    action: 'RESTRICT',
    restaurantId: otherId,
    state: 'SUSPENDED',
    id: received.find((x) => x.kind === 'RECEPTION').id,
    reason: 'Synthetic review',
  });
  assert.notEqual((await desk({ action: 'MANAGEMENT', op: 'APPROVED', id: job.id })).status, 200);
  console.log('Commercial agent journey passed');
  const {connectJourney}=await import('./integration-journey.js');
  await connectJourney({setup,publish,terms,gm,admin,send,save,request,login,data,db,emit,f,work,state,manager,objective,cookie});
}

async function browsers(origin, customer, admin) {
  const browser = await chromium.launch();
  try {
    for (const ar of [false, true]) {
      const page = await browser.newPage({
        viewport: { width: ar ? 390 : 1240, height: 890 },
        extraHTTPHeaders: { 'x-fixture-ip': '198.51.100.178' },
      });
      const errors = [];
      page.on('pageerror', () => errors.push('client error'));
      page.setDefaultTimeout(8000);
      const cookies = [customer, admin].map((c) => {
        const [name, value] = c.split('=');
        return {
          name,
          value,
          url: c === customer ? origin.replace('http:', 'https:') : origin,
          secure: c === customer,
          httpOnly: true,
        };
      });
      await page.context().addCookies([...cookies, { name: 'language', value: ar ? 'ar' : 'en', url: origin }]);
      await page.goto(origin + '/customer');
      await page
        .getByText(ar ? 'سوق الوكلاء والاشتراكات' : 'Agent marketplace & subscriptions', { exact: true })
        .click();
      const desk = page.locator('[data-market]');
      await desk.locator('[data-service-ledger]').waitFor();
      assert.equal(await desk.getAttribute('dir'), ar ? 'rtl' : 'ltr');
      await desk.getByRole('searchbox').fill('EXECUTIVE');
      await desk
        .getByRole('button', { name: ar ? 'مقارنة' : 'Compare', exact: true })
        .first()
        .click();
      assert.ok(await desk.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
      if (ar) {
        await desk.getByRole('button', { name: 'طلب عرض مخصص' }).click();
        await page.getByText('تم تسجيل طلب العرض').waitFor();
      }
      await page.goto(origin + '/platform-admin/packages');
      const market = page.locator('[data-market-admin]');
      await market.locator('summary').first().click();
      await market.getByRole('button', { name: ar ? 'مسودة جديدة' : 'New draft' }).click();
      await market.locator('input[name=en]').waitFor();
      assert.equal(await market.getAttribute('dir'), ar ? 'rtl' : 'ltr');
      assert.ok(await market.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
