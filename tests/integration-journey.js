import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { capability, providers } from '../src/lib/integration-registry.js';
import { chromium } from 'playwright';
import { setTimeout as delay } from 'node:timers/promises';

export async function connectJourney({
  setup,
  publish,
  terms,
  gm,
  admin,
  send,
  save,
  request,
  login,
  data,
  db,
  emit,
  f,
  work,
  state,
  manager,
  objective,
  cookie,
}) {
  const enable = (scope, target, revision = 0, paused = false, daily = 22) =>
    admin({ op: 'INTEGRATIONS', scope, target, revision, paused, daily, maxRows: 256 });
  const sql = async (q, ...v) => (await db.query(q, v)).rows;
  const denied = async (res) => assert.ok([400, 401, 403, 404, 409].includes((await res).status), 'must deny');
  const service = (kind, mode = 'EXTERNAL', children = 1) => ({
    ...terms,
    kind,
    mode,
    limits: { ...terms.limits, children },
    setup: '5',
    recurring: '15',
  });
  await denied(send(service('GENERAL_MANAGER')));
  await denied(send(service('RECEPTION', 'HYBRID')));
  await denied(send({ ...service('INVENTORY'), ceiling: 2 }));
  const stock = await publish(service('INVENTORY'));
  await enable('GLOBAL', '*');
  for (const k of Object.keys(providers)) await enable('VERSION', k);
  async function provision(offers, keys, ip) {
    const account = await setup(false, offers, keys);
    const cs = f.sessions.get((await data(await account.pay())).url.split('/').at(-1));
    await emit(f.capture(cs).id);
    await f.run();
    const r = account.restaurantId;
    const token = await login(account.staff, ip);
    const api = 'restaurant-admin/agents?restaurantSlug=' + account.staff.restaurantSlug;
    const call = (body, c = token, extra = '') => request(api + extra, { cookie: c, body, ip });
    const act = async (body) => data(await call(body));
    const connect = (body) => ({ action: 'INTEGRATION', ...body });
    const doIt = (body) => act(connect(body));
    await admin({ op: 'TENANT', restaurantId: r, revision: 0, paused: false, quota: 50 });
    await enable('TENANT', r);
    const passes = (await act()).passes;
    assert.equal(passes.length, offers.length);
    for (const p of passes) await act({ op: 'BIND', id: p.id, revision: 0 });
    const agents = (await act()).instances;
    const install = async (provider, domain) => {
      const { id } = await doIt({ op: 'INSTALL', provider, domain, version: 1 });
      await doIt({ op: 'ACCESS', id, revision: 1, state: 'AUTHORIZED' });
      return { id, revision: 2 };
    };
    const sync = (feed, size = 32, scenario = 'NORMAL', delta = false) => ({
      ...feed,
      op: 'SYNC',
      scenario,
      delta,
      size,
    });
    const page = (feed, job, cursor = 0) => ({ ...feed, op: 'PAGE', job, cursor });
    const drain = async (feed, size, scenario, delta) => {
      const { id } = await doIt(sync(feed, size, scenario, delta));
      let x = await doIt(page(feed, id));
      for (let i = 0; i < 16 && x.state === 'READY'; i++) x = await doIt(page(feed, id, x.cursor));
      return x;
    };
    const link = (feed, batch, kind, agentRevision = 1) => ({
      ...feed,
      op: 'LINK',
      batch,
      agent: agents.find((x) => x.kind === kind).id,
      agentRevision,
    });
    return { act, r, account, call, connect, doIt, install, sync, page, drain, link, agents, token, passes };
  }
  const selected = { INVENTORY: stock };
  for (const k of Object.keys(capability))
    if (k !== 'INVENTORY') selected[k] = await publish(service(k, 'EXTERNAL', 0));
  const a = await provision(Object.values(selected), [], '198.51.100.179');
  assert.equal((await sql('SELECT id FROM "ModuleGrant" WHERE "restaurantId"=$1', a.r)).length, 0);
  await denied(
    request('restaurant-admin/menu/categories?restaurantSlug=' + a.account.staff.restaurantSlug, {
      cookie: a.token,
    })
  );
  const feed = await a.install('INVENTORY', 'STOCK');
 const {synchronize}=await import('../src/lib/connector-worker.js');
 const schedule={...feed,op:'SCHEDULE',minutes:5,size:32,version:0,enabled:true};
 await a.doIt(schedule);
 const restricted=async fn=>{await db.query('SET ROLE ald_connector');try{return await fn()}finally{await db.query('RESET ROLE')}};
 const claimed=await restricted(async()=>(await db.query('SELECT feed_claim() job')).rows[0].job);
 assert.ok(claimed?.ticket);
 const fake={cursor:16,records:Array(16).fill({unapproved:true})};
 assert.equal(await restricted(async()=>(await db.query('SELECT feed_finish($1,$2,0,$3) result',[feed.id,claimed.ticket,fake])).rows[0].result),'IGNORED');
 assert.deepEqual(await restricted(()=>synchronize(db,1)),[]);
 const clock=Date.now();
 await db.query(`UPDATE "FeedSchedule" SET expires=now()-interval '1 second' WHERE "feedId"=$1`,[feed.id]);
 assert.deepEqual(await restricted(()=>synchronize(db,1)),['READY']);
 assert.equal((await db.query('SELECT feed_finish($1,$2,0,null) result',[feed.id,claimed.ticket])).rows[0].result,'IGNORED');
 assert.deepEqual(await restricted(()=>synchronize(db,1)),['COMPLETE']);
 console.log('Connector recovery 32 rows ms',Date.now()-clock);
 await db.query('UPDATE "FeedSchedule" SET due=now() WHERE "feedId"=$1',[feed.id]);
 assert.deepEqual(await restricted(()=>synchronize(db,1)),['COMPLETE']);
 await a.doIt({...schedule,version:1,enabled:false});
  const duplicate = await a.doIt({ op: 'INSTALL', provider: 'FILE', domain: 'STOCK', version: 1 });
  await denied(a.call(a.connect({ op: 'ACCESS', state: 'AUTHORIZED', id: duplicate.id, revision: 1 })));
  await denied(a.call(a.connect({ op: 'INSTALL', provider: 'POS', domain: 'STOCK', version: 1 })));
  await denied(a.call(a.connect({ ...a.sync(feed), url: 'https://example.invalid' })));
  await denied(a.call(a.connect(a.sync(feed)), a.account.token));
  const agent = a.agents.find((i) => i.kind === 'INVENTORY');
  const run = (revision) => ({ op: 'RUN', id: agent.id, revision, key: randomUUID() });
  await denied(a.call(run(1)));
  const concurrent = async (body) => {
    const pair = await Promise.all([a.call(a.connect(body)), a.call(a.connect(body))]);
    assert.equal(pair.filter((x) => x.status === 200).length, 1);
    await denied(pair.find((x) => x.status !== 200));
    return data(pair.find((x) => x.status === 200));
  };
  const job = await concurrent(a.sync(feed));
  await concurrent(a.page(feed, job.id));
  await denied(a.call(a.connect(a.link(feed, job.id, 'INVENTORY'))));
  const resume = (await a.act()).integrations.feeds[0].jobs[0];
  assert.equal(resume.cursor, 16);
  await a.doIt(a.page(feed, resume.id, resume.cursor));
  await a.doIt(a.link(feed, job.id, 'INVENTORY'));
  const task = await a.act(run(2));
  await work();
  assert.equal(await state(task.id), 'DONE');
  const read = async () => (await a.act()).jobs.find((x) => x.id === task.id).output;
  assert.equal((await read()).facts.short, 32);
  assert.equal((await read()).facts.batch, job.id);
  assert.equal((await sql('SELECT id FROM "AgentAction" WHERE "taskId"=$1', task.id)).length, 0);
  const jobs = [];
  for (const [provider, domain] of Object.entries(providers)) {
    if (!domain || domain === 'STOCK') continue;
    const source = await a.install(provider, domain);
    const snapshot = await a.drain(source, 16);
    for (const instance of a.agents.filter((i) => capability[i.kind] === domain)) {
      await a.doIt(a.link(source, snapshot.id, instance.kind));
      const x = await a.act({ op: 'RUN', id: instance.id, revision: 2, key: randomUUID() });
      jobs.push({ id: x.id, kind: instance.kind, batch: snapshot.id });
    }
  }
  await work();
  const report = (await a.act()).jobs;
  assert.equal(jobs.length, 7);
  for (const item of jobs) {
    const output = report.find((j) => j.id === item.id)?.output;
    assert.equal(output?.source, 'CONNECTED');
    assert.equal(output.facts.recommendation, item.kind);
    assert.equal(output.facts.batch, item.batch);
  }
  await browse(f.origin, a.account.staff.restaurantSlug, a.token, cookie);
  console.log('Integration standalone eight capabilities passed');
  const start = Date.now();
  const full = await a.drain(feed, 256);
  assert.equal(full.state, 'COMPLETE');
  const end = Date.now();
  const increment = await a.drain(feed, 256, 'NORMAL', true);
  assert.equal(increment.cursor, 64);
  const elapsed = Date.now() - end;
  assert.equal(await read(), null);
  await denied(a.call(run(2)));
  await a.doIt(a.link(feed, increment.id, 'INVENTORY', 2));
  const before = Date.now();
  for (let i = 0; i < 20; i++) assert.ok((await sql('SELECT agent_allowed($1) ok', agent.id))[0].ok);
  console.log(
    'Connector full 256, incremental 64, twenty authorization reads ms',
    end - start,
    elapsed,
    Date.now() - before
  );
  for (const scenario of ['MALFORMED', 'DUPLICATE', 'FORGED', 'STALE', 'VERSION', 'PARTIAL']) {
    const result = await a.drain(feed, 32, scenario);
    assert.equal(result.state, 'DEAD');
  }
  const outage = await a.drain(feed, 16, 'OUTAGE');
  await delay(1100);
  assert.equal((await a.doIt(a.page(feed, outage.id))).state, 'RETRY');
  await delay(2100);
  assert.equal((await a.doIt(a.page(feed, outage.id))).state, 'DEAD');
  const retry = await a.drain(feed, 16, 'RETRY');
  assert.equal(retry.state, 'RETRY');
  await delay(1100);
  assert.equal((await a.doIt(a.page(feed, retry.id))).state, 'COMPLETE');
  const interruption = await a.doIt(a.sync(feed));
  await a.doIt({ ...feed, op: 'CANCEL_SYNC', job: interruption.id });
  await denied(a.call(a.connect(a.page(feed, interruption.id))));
  await a.doIt(a.link(feed, retry.id, 'INVENTORY', 3));
  await denied(send(service('MAINTENANCE')));
  const maintenance=await publish({...terms,kind:'MAINTENANCE'});
  const package96=await publish({...terms,kind:null,family:'OPERATIONS',members:[maintenance],limits:{...terms.limits,tasks:1}});
  const hybrid = await publish(service('INVENTORY', 'HYBRID'));
  const buy = await publish({ ...service('PROCUREMENT'), previous: selected.PROCUREMENT });
  const b = await provision(
    [hybrid, buy, gm, package96],
    ['WEBSITE', 'MENU', 'INVENTORY', 'SUPPLIER_REQUESTS', 'ONLINE_ORDERING', 'RECIPE_CONSUMPTION'],
    '198.51.100.180'
  );
  await denied(b.call({ op: 'BIND', id: a.passes[0].id, revision: 0 }));
  await denied(b.call(b.connect(b.sync(feed))));
  const stockFeed = await b.install('FILE', 'STOCK');
  const orders = await b.install('PROCUREMENT', 'BUY');
  await sql(
    `INSERT INTO "InventoryItem"(id,name,sku,unit,"currentStock","reorderLevel","restaurantId","updatedAt")
SELECT gen_random_uuid()::text,'Fixture','SKU-'||lpad(i::text,3,'0'),'kg',5,6,$1,now() FROM generate_series(1,64) i`,
    b.r
  );
  const wrong = await b.drain(stockFeed, 64, 'CONFLICT');
  await denied(b.call(b.connect(b.link(stockFeed, wrong.id, 'INVENTORY'))));
  assert.equal((await b.act()).integrations.feeds.find((x) => x.id === stockFeed.id).matched, false);
  await denied(b.call(b.connect(b.link(stockFeed, increment.id, 'INVENTORY'))));
  const ok = await b.drain(stockFeed, 64);
  const suppliers = await b.drain(orders, 16);
  const startMatch = Date.now();
  await b.doIt(b.link(stockFeed, ok.id, 'INVENTORY'));
  console.log('Connector reconcile 64 native and 64 external plus activation ms', Date.now() - startMatch);
  await b.doIt(b.link(orders, suppliers.id, 'PROCUREMENT'));
  await admin({
    op: 'GATE',
    scope: b.r,
    revision: 0,
    enabled: true,
    reasoning: false,
    limits: { requests: 1, tokens: 10000, micros: 0, concurrency: 1 },
  });
  const root = b.agents.find((x) => x.kind === 'GENERAL_MANAGER');
  const tech=b.agents.find(x=>x.kind==='MAINTENANCE');
  const [{zone}]=await sql('SELECT "timeZone" zone FROM "RestaurantSettings" WHERE "restaurantId"=$1',b.r);
  const policy={level:1,zone,daily:null,events:false,delay:1,target:2,peak:'12:00',instructions:'',offers:[]};
  await b.act({op:'POLICY',id:tech.id,revision:tech.revision,policy});
  const manual=()=>({op:'RUN',id:tech.id,revision:tech.revision+1,key:randomUUID()});
  await denied(b.call(b.connect({...schedule,version:2})));
  const [job96,external]=await Promise.all([b.act(manual()),a.act(run(4))]);
  await work();
  assert.equal(await state(job96.id),'DONE');
  assert.equal(await state(external.id),'DONE');
  console.log('Integration concurrent native and standalone passed');
  const pending = await a.act(run(4));
  await a.doIt({...schedule,version:2});
  const held=await restricted(async()=>(await db.query('SELECT feed_claim() job')).rows[0].job);
  assert.ok(held.ticket);
  await enable('TENANT', a.r, 1, false, 1);
  assert.equal((await db.query('SELECT feed_finish($1,$2,0,null) result',[feed.id,held.ticket])).rows[0].result,'IGNORED');
  await denied(a.call(a.connect(a.sync(feed))));
  await work();
  assert.equal(await state(pending.id), 'STALE');
  console.log('Integration recovery passed');

  await denied(b.call(manual()));
  await save({action:'RESTRICT',id:b.passes.find(x=>x.kind==='MAINTENANCE').id,restaurantId:b.r,state:'REVOKED',reason:'Evaluation ended'});
  const after96=await b.act();
  assert.equal(after96.instances.find(x=>x.id===tech.id).allowed,false);
  assert.equal(after96.jobs.find(x=>x.id===job96.id).output,null);
  console.log('Integration specialist package allowance and revocation passed');
  const targets = b.agents.filter((x) => x.id !== root.id&&x.id!==tech.id).map((x) => ({ id: x.id, revision: 2 }));
  const mandate = { ...manager, id: root.id, fanout: 2, intents: ['SHORTAGE'], targets };
  await denied(b.call({ ...mandate, targets: [{ id: agent.id, revision: 4 }] }));
  await b.act(mandate);
  const plan = await b.act({
    ...objective,
    intent: 'SHORTAGE',
    id: root.id,
    key: randomUUID(),
    targets: targets.map((t) => t.id),
    budget: 2,
  });
  await work();
  assert.equal(await state(plan.id), 'REVIEWED');
  const inspect = async () => (await data(await b.call(undefined, b.token, '&view=MANAGEMENT'))).plans[0];
  const result = await inspect();
  assert.equal(result.steps.find((x) => x.kind === 'INVENTORY').facts.short, 64);
  assert.ok(result.signals.some((x) => x.code === 'RECONCILE_SUPPLY'));
  assert.equal(JSON.stringify(result).includes('SKU-'), false);
  console.log('Integration hybrid coordination passed');
  await browse(f.origin, b.account.staff.restaurantSlug, b.token, cookie);
  const next = await b.doIt(b.sync(stockFeed));
  await Promise.all([
    b.doIt({ ...stockFeed, op: 'ACCESS', state: 'REVOKED' }),
    b.call(b.connect(b.page(stockFeed, next.id))),
  ]);
  assert.equal((await inspect()).stale, true);
  await denied(b.call({ action: 'MANAGEMENT', op: 'APPROVED', id: plan.id }));
  await denied(b.call(b.connect(b.page(stockFeed, next.id, 16))));
  await save({
    action: 'RESTRICT',
    id: b.passes.find((x) => x.kind === 'PROCUREMENT').id,
    restaurantId: b.r,
    state: 'REVOKED',
    reason: 'Test',
  });
  assert.equal((await b.act()).instances.find((x) => x.kind === 'PROCUREMENT').allowed, false);
  await enable('GLOBAL', '*', 1, true);
  assert.equal(
    (await a.act()).jobs.some((x) => x.output),
    false
  );
  await denied(a.call(a.connect(a.sync(feed))));
  await a.doIt({ ...feed, op: 'ACCESS', state: 'SUSPENDED' });
  await a.doIt({ ...feed, revision: 3, op: 'ACCESS', state: 'REVOKED' });
  await denied(a.call(a.connect({ ...feed, revision: 4, op: 'ACCESS', state: 'AUTHORIZED' })));
  await a.doIt({ ...feed, revision: 4, op: 'ACCESS', state: 'RETIRED' });
  console.log('Integration isolation passed');
}
async function browse(origin, slug, token, cookie) {
  const browser = await chromium.launch();
  try {
    for (const ar of [false, true]) {
      const page = await browser.newPage({
        viewport: { width: ar ? 390 : 1240, height: 920 },
        extraHTTPHeaders: { 'x-fixture-ip': '198.51.100.180' },
      });
      const errors = [];
      page.on('pageerror', () => errors.push('runtime'));
      await page.context().addCookies(
        [token, cookie]
          .map((c) => {
            const [name, value] = c.split(';')[0].split('=');
            return { name, value, url: origin, httpOnly: true };
          })
          .concat([{ name: 'language', value: ar ? 'ar' : 'en', url: origin }])
      );
      page.setDefaultTimeout(8000);
      for (const url of ['/r/' + slug + '/admin/agents', '/platform-admin/agents']) {
        await page.goto(origin + url);
        const panel = page.locator('[data-integrations]');
        await panel.locator('summary').first().click();
        assert.equal(await panel.getAttribute('dir'), ar ? 'rtl' : 'ltr');
        assert.ok(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
