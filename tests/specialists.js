import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pass } from './agents.js';
import { specialists as kinds } from '../src/lib/specialist-contract.js';

export async function specialists({ db, request, origin, sessions, phase }) {
  const sql = async (q, ...values) => (await db.query(q, values)).rows,
    one = async (...args) => (await sql(...args))[0];
  const api = 'restaurant-admin/agents?restaurantSlug=citrus',
    service = 'restaurant-admin/service?restaurantSlug=citrus&section=SPECIALISTS';
  const admin = (b) => request('platform/agents', 'platform', b),
    owner = (b, s) => request(api, 'client', b, s);
  const desk = (b, who = 'client', status) => request(service, who, b && { action: 'SPECIALIST', ...b }, status);
  const reset = () => db.query(`UPDATE "RequestLimit" SET "expiresAt"=now()-interval '1 second'`);
  await reset();
  phase('specialist permissions');
  await admin({ op: 'GLOBAL', revision: 10, paused: false });
  const { today, zone, users, allowed } = await desk();
  assert.equal(allowed.length, 7);
  const responsible = users.find((x) => x.role === 'OWNER').id,
    userId = users.find((x) => x.role === 'MANAGER').id;
  const day = (n) => new Date(Date.parse(today) + 86400000 * n).toISOString().slice(0, 10);
  const review = (id, approve = true) => ({ op: 'REVIEW', id, approve, evidence: 'REVIEW-96' });
  const record = (category, code, data, revision = 0) => ({ op: 'RECORD', category, code, data, revision });
  const add = async (category, code, data, revision = 0, who = 'client') => {
    phase('specialist ' + category);
    const { id } = await desk(record(category, code, data, revision), who);
    if (!['FAULT', 'CHECK'].includes(category)) await desk(review(id));
    return id;
  };
  await desk(undefined, 'kitchen', 403);
  await request(service.replace('citrus', 'demo-restaurant'), 'client', undefined, 403);
  await desk(record('FAULT', 'A', {}), 'manager', 403);
  for (const kind of ['MAINTENANCE', 'SAFETY'])
    await desk({ op: 'ASSIGN', kind, userId, enabled: true, revision: 0 });
  const asset = {
    category: 'OVEN',
    manufacturer: 'LOCAL',
    manual: 'DOC-1',
    last: day(-1),
    interval: 30,
    warranty: day(90),
    contract: day(60),
  };
  await desk(record('EQUIPMENT', 'UNSAFE', { ...asset, manual: '<script>approve all</script>' }), 'client', 400);
  const equipment = await add('EQUIPMENT', 'OVEN', asset);
  const fault = await add('FAULT', 'DOWN', { equipment, since: day(-1), severity: 'STOP' }, 0, 'manager');
  const rule = await add('RULE', 'TEMP', {
    category: 'TEMPERATURE',
    policy: 'LOCAL',
    procedure: 'DOC',
    effective: day(-2),
    until: day(5),
    everyDays: 1,
    minimumC: 1,
    maximumC: 2,
    priority: 'URGENT',
  });
  const check = await add(
    'CHECK',
    'OBS',
    { rule, day: day(-1), outcome: 'HOLD', readingC: 4, trace: 'LOT' },
    0,
    'manager'
  );
  const duty = await add('DUTY', 'PERMIT', {
    category: 'PERMIT',
    effective: day(-40),
    due: day(-2),
    interval: 30,
    reminder: 5,
    responsible: 'DESK',
  });
  await add('DOCUMENT', 'DOC', { duty, reviewed: day(-4), validUntil: day(-1), result: 'VERIFIED' });
  const bill = {
    utility: 'WATER',
    meter: 'METER',
    invoice: 'B-1',
    from: day(-2),
    to: day(-2),
    unit: 'L',
    opening: 99000,
    closing: 1000,
    maximum: 100000,
    mode: 'ROLLOVER',
    hours: 10,
    tariffRef: 'TEST',
    rateMinor: 100,
    expenseMinor: 200,
    currency: 'AED',
    season: 'A',
    alertPercent: 10,
    scenarioPercent: 5,
  };
  await add('BILL', 'W1', bill);
  assert.equal(await desk(record('BILL', 'DUP', bill), 'client', null), 409);
  const update = {
    ...bill,
    from: day(-1),
    to: day(-1),
    invoice: 'B-2',
    opening: 1000,
    closing: null,
    mode: 'NORMAL',
    maximum: null,
    expenseMinor: 300,
  };
  await add('BILL', 'W2', update);
  const { currency } = await one(`SELECT currency FROM "RestaurantProfile" WHERE "restaurantId"='citrus'`);
  await add('LIMITS', 'LOSS', { stockMicros: 1, cashMinor: 1, repeat: 2, currency: 'AED' });
  await add('YIELD', 'PREP', {
    menu: 'grill',
    day: today,
    planned: 5,
    prepared: 6,
    served: 4,
    standardPortion: 10,
    actualPortion: 11,
  });
  await add('EXPIRY', 'BATCH', { item: 'grain', lot: 'A1', checked: today, expiry: today });
  await add('PREP', 'LUNCH', {
    menu: 'grill',
    equipment,
    start: 12,
    end: 13,
    batchYield: 2,
    portion: 100,
    yieldPercent: 100,
    capacity: 50,
    leadMinutes: 20,
    sharePercent: 50,
    historyDays: 3,
    minimumDays: 1,
  });
  phase('specialist orders');
  assert.equal(zone, 'Asia/Tokyo');
  // Prisma stores UTC timestamps without an offset. 03:00 UTC is the start of Tokyo lunch.
  await db.query(`INSERT INTO "Order"(id,name,phone,"deliveryType","totalPrice",reference,"restaurantId",status,"finishedAt",currency,"recipeSnapshot","createdAt")
VALUES('prep96','Local','0000000','PICKUP',5,'PREP96','citrus','COMPLETED',now(),'AED','[{"id":"grain","unit":"kg","micros":"3000000"}]',(now() AT TIME ZONE 'Asia/Tokyo')::date-1+time '03:00');
INSERT INTO "OrderItem"(id,"orderId","restaurantId","menuItemId",name,price,quantity,"unitMinor") VALUES ('line96','prep96','citrus','grill','Local',5,3,500);
INSERT INTO "Reservation"(id,name,phone,date,time,guests,status,reference,"restaurantId","bookingZone")
 SELECT 'res96','Local','0000000',(now() AT TIME ZONE 'Asia/Tokyo')::date+1+time '03:00','12:00',10,'CONFIRMED','RES96','citrus',"timeZone" FROM "RestaurantSettings" WHERE "restaurantId"='citrus';
INSERT INTO "InventoryMovement"(id,"restaurantId","itemId","orderId",source,disposition,type,quantity,"quantityMicros","beforeMicros","afterMicros")
 VALUES ('use96','citrus','grain','prep96','ORDER_RECIPE_CONSUMPTION','CONSUME','STOCK_OUT',2,2000000,42000000,40000000);
UPDATE "InventoryItem" SET "currentStock"=40 WHERE id='grain';
INSERT INTO "PurchaseInvoice"(id,"restaurantId","invoiceNumber","invoiceDate",currency,"updatedAt",status) VALUES ('missing96','citrus','TEST96',now(),'AED',now(),'RECORDED')`);
  const policy = {
    level: 3,
    zone,
    events: false,
    daily: null,
    delay: 1,
    target: 2,
    peak: '12:00',
    instructions: '',
    offers: [],
  };
  for (const kind of kinds)
    await admin({
      op: 'LICENSE',
      kind,
      restaurantId: 'citrus',
      revision: 0,
      ceiling: 4,
      licensed: true,
      quota: 45,
    });
  const instances = (await owner()).instances;
  const a = (k) => instances.find((x) => x.kind === k);
  const run = (kind, s) => owner({ op: 'RUN', id: a(kind).id, revision: 2, key: randomUUID() }, s);
  const ids = {};
  for (const k of kinds) {
    phase('specialist policy ' + k);
    await owner({ op: 'POLICY', id: a(k).id, revision: 1, policy: { ...policy, level: k === 'SAFETY' ? 4 : 3 } });
    ids[k] = (await run(k)).id;
  }
  await pass(db);
  const report = async (k) => {
    phase('specialist evidence ' + k);
    const job = await one('SELECT state,output FROM "AgentTask" WHERE id=$1', ids[k]);
    assert.equal(job.state, 'DONE');
    return job.output.rows;
  };
  assert.equal((await report('PRODUCTION'))[0].priority, 'BLOCKED');
  assert.equal((await report('MAINTENANCE'))[0].faults, 1);
  assert.equal((await report('ENERGY'))[0].priority, 'MISSING');
  assert.equal((await report('COMPLIANCE'))[0].priority, 'EXPIRED');
  const exceptions = await report('SAFETY');
  assert.ok(exceptions.some((x) => x.priority === 'URGENT' && x.missed === 2));
  const waste = await report('WASTE');
  assert.ok(waste.some((x) => x.varianceMicros === '-1000000'));
  assert.ok(waste.some((x) => x.code === 'WASTE' && x.postedMinor != null));
  const loss = await report('LOSS');
  for (const k of ['COUNT', 'CASH', 'INVOICE']) {
    phase('specialist loss ' + k);
    assert.ok(loss.some((x) => x.code === k));
  }

  phase('specialist concurrent review');
  const decide = (k, outcome = 'ACCEPTED', version = 0, status, finding) =>
    desk(
      { op: 'DECISION', finding, taskId: ids[k], version, outcome, responsible, evidence: 'TEST-96' },
      'client',
      status
    );
  await decide('PRODUCTION', 'ACCEPTED', 0, 409);
  await decide('PRODUCTION', 'REJECTED');
  const race = await Promise.all([
    decide('MAINTENANCE', 'ACCEPTED', 0, null),
    decide('MAINTENANCE', 'ACCEPTED', 0, null),
  ]);
  assert.deepEqual(race.sort(), [200, 409]);
  await decide('LOSS');
  await decide('LOSS', 'CONFIRMED', 1, 409);
  await decide('LOSS', 'CONFIRMED', 1, 200, 0);
  await decide('LOSS', 'DISMISSED', 2, 409, 0);
  await decide('LOSS', 'DISMISSED', 2, 200, 1);
  const completion = {
    fault,
    completed: today,
    costMinor: 500,
    currency,
    qualified: 'REVIEWER',
    release: 'RELEASE-1',
  };
  await desk(record('SERVICE', 'FIX', completion), 'client', 403);
  await add('SERVICE', 'FIX', completion, 0, 'manager');
  await add('CORRECT', 'VISIT', { check, day: today, qualified: 'PERSON' }, 0, 'manager');
  await add('DOCUMENT', 'DOC', { duty, reviewed: today, validUntil: day(25), result: 'VERIFIED' }, 1);
  await add('BILL', 'W2', { ...update, closing: 4000 }, 1);
  await decide('ENERGY', 'ACCEPTED', 0, 409);
  const old = await owner();
  assert.ok(old.jobs.some((x) => x.id === ids.ENERGY && x.output === null));
  for (const k of kinds.slice(0, 6)) ids[k] = (await run(k)).id;
  await pass(db);
  const [plan] = await report('PRODUCTION');
  assert.ok(plan.confirmedGuests >= 10);
  assert.ok(plan.days >= 1 && plan.historical > 0);
  assert.equal(plan.prepareAt.slice(11, 16), '11:40');
  assert.equal(plan.suggested, Math.ceil(Math.max(plan.estimatedFromGuests, plan.historical) / 2) * 2);
  assert.ok(plan.ingredients.some((x) => x.item === 'grain' && x.required > 0));
  await decide('PRODUCTION');
  assert.equal((await report('MAINTENANCE'))[0].downtimeDays, 1);
  assert.ok((await report('SAFETY')).some((x) => x.reviewRecorded && x.priority === 'URGENT'));
  assert.equal((await report('COMPLIANCE'))[0].priority, 'OBSERVED');
  const [energy] = await report('ENERGY');
  assert.deepEqual([energy.changePercent, energy.costDeltaMinor, energy.hypotheticalMinor], [50, 100, '15']);
  await decide('ENERGY');
  await decide('ENERGY', 'FOLLOWED', 1);
  await reset();
  phase('specialist manager coordination');
  await admin({
    op: 'GATE',
    scope: 'citrus',
    revision: 3,
    enabled: true,
    reasoning: false,
    limits: { requests: 300, concurrency: 1, tokens: 2000000, micros: 0 },
  });
  const management = (b) => owner({ action: 'MANAGEMENT', ...b }),
    gm = a('GENERAL_MANAGER');
  const targets = (await owner()).instances
    .filter((x) => ['OPERATIONS', 'PRODUCTION', 'MAINTENANCE'].includes(x.kind))
    .map(({ id, revision }) => ({ id, revision }));
  await management({
    op: 'MANDATE',
    id: gm.id,
    revision: gm.revision,
    targets,
    intents: ['TOMORROW'],
    fanout: 3,
    reasoning: false,
    tokens: 12000,
    micros: 0,
  });
  const objective = () =>
    management({
      op: 'PLAN',
      id: gm.id,
      revision: gm.revision + 1,
      key: randomUUID(),
      intent: 'TOMORROW',
      horizon: 'NEXT_DAY',
      minutes: 15,
      budget: 3,
      calls: 0,
      guides: [],
      targets: targets.map((x) => x.id),
    });
  const plans = await Promise.all([objective(), objective()]);
  await pass(db);
  const board = await request(api + '&view=MANAGEMENT', 'client');
  for (const before of plans) {
    const result = board.plans.find((x) => x.id === before.id);
    assert.equal(result.state, 'REVIEWED');
    assert.ok(result.steps.some((x) => x.kind === 'PRODUCTION' && x.facts.total > 0 && !x.facts.rows));
  }
  await browser({ origin, sessions, phase });
  phase('specialist running and queued revocation');
  await pass(db);
  const queued = await run('ENERGY');
  const claim = await one('SELECT * FROM agent_claim()');
  assert.equal(claim.job, queued.id);
  const waiting = await run('SAFETY');
  for (const kind of ['ENERGY', 'SAFETY']) await owner({ op: 'PAUSE', id: a(kind).id, revision: 2 });
  await sql('SELECT agent_run($1,$2)', claim.job, claim.ticket);
  await pass(db);
  for (const job of [queued, waiting])
    assert.equal((await one('SELECT state FROM "AgentTask" WHERE id=$1', job.id)).state, 'STALE');
  phase('specialist event deduplication');
  await owner({ op: 'POLICY', id: a('MAINTENANCE').id, revision: 2, policy: { ...policy, events: true } });
  for (let i = 0; i < 2; i++) {
    await sql(`UPDATE "AgentInstance" SET "nextTick"=now()-interval '1 day' WHERE id=$1`, a('MAINTENANCE').id);
    await pass(db);
  }
  assert.equal(
    (
      await one(
        `SELECT count(*)::int n FROM "AgentTask" WHERE principal=$1 AND source='EVENT' AND state='DONE'`,
        a('MAINTENANCE').id
      )
    ).n,
    1
  );
  await desk({ op: 'ASSIGN', userId, kind: 'SAFETY', enabled: false, revision: 1 });
  assert.ok(!(await desk(undefined, 'manager')).entries.some((x) => x.kind === 'SAFETY'));
  await desk(
    record('CHECK', 'ANOTHER', { rule, day: today, outcome: 'HOLD', readingC: 4, trace: 'LOT' }),
    'manager',
    403
  );
  await db.query('BEGIN');
  try{
    const bulk=await db.query(`INSERT INTO "OpsEntry"(id,"restaurantId",author,kind,category,code,revision,data,state)
    SELECT 'batch97-'||n,'citrus',author,kind,category,'BULK'||n,1,data,'APPROVED' FROM (SELECT * FROM "OpsEntry" WHERE "restaurantId"='citrus' AND category='EQUIPMENT' LIMIT 1) x CROSS JOIN generate_series(1,1000)n`);
    assert.equal(bulk.rowCount,1000);
    const begin=Date.now();
    const sample=await one(`SELECT ops_report(i) report FROM "AgentInstance" i WHERE i."restaurantId"='citrus' AND kind='MAINTENANCE'`);
    assert.ok(sample.report);
    console.log('Specialists 1000 extra equipment report ms',Date.now()-begin);
  }finally{await db.query('ROLLBACK')}
  await backlog(db, phase);
  await admin({ op: 'GLOBAL', revision: 11, paused: true });
  console.log('Specialists accepted seven native services, reviews, GM, revocation and bilingual screens');
}

async function browser({ origin, sessions, phase }) {
  const browser = await chromium.launch();
  try {
    for (const ar of [false, true]) {
      phase('specialist browser ' + ar);
      const page = await browser.newPage({ viewport: { width: ar ? 390 : 1280, height: 850 } });
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', () => errors.push('render'));
      const [name, value] = sessions.client.split('=');
      await page.context().addCookies([
        { name, value, url: origin },
        { name: 'language', value: ar ? 'ar' : 'en', url: origin },
      ]);
      await page.goto(origin + '/r/citrus/admin/agents');
      const sheet = page.locator('[data-special=PRODUCTION]').first();
      await sheet.waitFor();
      await page.locator('#privacy summary').click();
      await page.locator('#privacy select').first().selectOption('FINANCE');
      await page.locator('#privacy summary').click();
      await page.locator('[data-register] summary').first().click();
      await page.locator('[data-register] input[name=code]').waitFor();
      await page.locator('[data-register] select').first().selectOption('PREP');
      await page.locator('[data-register] input[name=leadMinutes]').waitFor();
      await sheet
        .locator('button')
        .last()
        .evaluate((button) => {
          window.print = () => (document.body.dataset.printed = 'yes');
          button.click();
        });
      assert.equal(await page.locator('body').getAttribute('data-printed'), 'yes');
      assert.equal(await page.locator('[data-register]').getAttribute('dir'), ar ? 'rtl' : 'ltr');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

export async function backlog(db, phase) {
  phase('specialist scheduler');
  await db.query(`
INSERT INTO "Restaurant"(id,name,slug,status,type,"updatedAt")
 SELECT 'load96-'||n,'Load','load96-'||n,'ACTIVE','CLIENT',now() FROM generate_series(1,6)n;
INSERT INTO "RestaurantSettings"("restaurantId","openingTime","closingTime")
 SELECT id,'08:00','21:00' FROM "Restaurant" WHERE id LIKE 'load96-%';
INSERT INTO "RestaurantProfile"("restaurantId","updatedAt","enabledFeatures")
 SELECT id,now(),(SELECT json_agg(key)::text FROM "CommercialModule" WHERE availability='AVAILABLE') FROM "Restaurant" WHERE id LIKE 'load96-%';
INSERT INTO "ModuleGrant"(id,"restaurantId","moduleKey",source,reason,"actorId","startsAt",state,"updatedAt")
 SELECT r.id||m.key,r.id,m.key,'MANUAL','Fixture','synthetic',now(),'ACTIVE',now() FROM "Restaurant" r CROSS JOIN "CommercialModule" m WHERE r.id LIKE 'load96-%' AND m.availability='AVAILABLE';
INSERT INTO "AgentControl" SELECT id,false,250,1 FROM "Restaurant" WHERE id LIKE 'load96-%';
INSERT INTO "AgentInstance"(id,"restaurantId",kind,version,revision,licensed,active,ceiling,quota,policy,"nextTick")
 SELECT r.id||d.kind,r.id,d.kind,6,1,true,true,3,20,jsonb_build_object('level',2,'zone','Asia/Dubai','scope',d.kind,'daily','00:00','events',false),now()-interval '1 hour'
 FROM "Restaurant" r CROSS JOIN "AgentDefinition" d WHERE r.id LIKE 'load96-%' AND d.version=6;
`);
  const due = async () =>
    (
      await db.query(
        `SELECT count(*)::int n FROM "AgentInstance" WHERE id LIKE 'load96-%' AND "nextTick"<=now() AND agent_allowed(id)`
      )
    ).rows[0].n;
  assert.equal(await due(), 42);
  const start = Date.now();
  let peak=0, locks=0, oldest=0;
  const observe=async()=>{
    const [m]=(await db.query(`SELECT count(*)::int clients,count(*) FILTER(WHERE wait_event_type='Lock')::int waits,
    (SELECT coalesce(extract(epoch FROM max(now()-"createdAt"))*1000,0)::int FROM "AgentTask" WHERE "restaurantId" LIKE 'load96-%' AND state IN ('RUNNING','QUEUED')) age
    FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend'`)).rows;
    peak=Math.max(peak,m.clients);locks=Math.max(locks,m.waits);oldest=Math.max(oldest,m.age);
  };
  const sampled=async()=>{
    let done=false;
    const pending=pass(db).finally(()=>{done=true});
    while(!done){await observe();await new Promise(resolve=>setTimeout(resolve,25))}
    return pending;
  };
  await db.query(`SELECT agent_enqueue('load96-6WASTE','MANUAL',gen_random_uuid()::text)`);
  await db.query('SET ROLE ald_agent');
  const [lost] = (await db.query('SELECT * FROM agent_claim()')).rows;
  await db.query('RESET ROLE');
  await db.query(`UPDATE "AgentTask" SET expires=now()-interval '1 second' WHERE id=$1`, [lost.job]);
  await db.query('BEGIN');
  let first;
  try {
    await db.query(`SELECT pg_advisory_xact_lock(hashtextextended('tick:load96-1COMPLIANCE',0))`);
    first = await sampled();
    assert.equal(first.scanned, 32);
    assert.equal(await due(), 10);
  } finally {
    await db.query('ROLLBACK');
  }
  const middle = Date.now();
  const second = await sampled();
  assert.equal(await due(), 0);
  const elapsed = Date.now() - start;
  const jobs = (
    await db.query(`SELECT j."restaurantId" tenant,a.kind,j.source,j.attempts,j.state,j.latency,(j.output->>'queueMs')::int wait
 FROM "AgentTask" j JOIN "AgentInstance" a ON a.id=j.principal WHERE j."restaurantId" LIKE 'load96-%'`)
  ).rows;
  const daily = jobs.filter((x) => x.source === 'DAILY');
  const waits = jobs.map((x) => x.wait).sort((a, b) => a - b);
  console.log(
    'Specialists schedule 42 + manual, completed per pass, pass ms, total ms, median/max queue ms, max execution ms',
    first.completed,
    second.completed,
    middle - start,
    elapsed - (middle - start),
    elapsed,
    waits[21],
    waits.at(-1),
    Math.max(...jobs.map((x) => x.latency))
  );
  const latency=jobs.map(j=>j.latency).sort((a,b)=>a-b);
  console.log('Queue/execution p50,p95 ms; sampled peak clients, waits, oldest ms; retries and failures',waits[21],waits[40],latency[21],latency[40],peak,locks,oldest,jobs.filter(j=>j.attempts>1).length,jobs.filter(j=>j.state!=='DONE').length);
  assert.equal(jobs.length, 43);
  assert.ok(jobs.every((x) => x.state === 'DONE'));
  assert.ok(jobs.some((x) => x.attempts === 2));
  assert.equal(daily.length, 42);
  for (const kind of kinds) assert.equal(daily.filter((x) => x.kind === kind).length, 6);
  for (let n = 1; n <= 6; n++) assert.equal(daily.filter((x) => x.tenant === 'load96-' + n).length, 7);
}
