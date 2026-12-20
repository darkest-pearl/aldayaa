import { billingTests } from './billing.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export async function testQuotes(t, { cookie, finance, provider,sales, onboarding, policies, activateTrial, db, origin, request, login, admin, inbox }) {
  const adminPath = 'platform/quotations';
  const contact = 'buyer@example.invalid';
  async function data(response) {
    const result = await response.json();
    if (!result.success) assert.fail('Unexpected ' + response.status + ' ' + result.error);
    return result.data;
  }
  const customer = (body, session = '', ip = '192.0.2.203') => request('customer', { body, cookie: session, ip });
  const product=await data(await request('platform/commercial',{cookie,body:{
    action:'save',name:'Synthetic journey package',description:'Fixture website and menu',currency:'KWD',included:['WEBSITE','MENU'],
    setup:'10.001',monthly:'20.050',annual:'200.000',options:{},available:true,published:true,
  }}));
  const issue = async (email,ip='192.0.2.201') => {
    const { lead } = await data(await request('gateway/leads', { ip, body: {
      versionId: email===contact?product.id:undefined, restaurantName: 'Saffron Table', contactName: 'Buyer', phone: '555000123', email, interestedModules: ['WEBSITE','MENU'],
    } }));
    const scope = { leadId: lead.id, revisionId: null };
    const post = (action, fields = {}) => request(adminPath, { cookie: ['review','draft'].includes(action)?sales:['prepare','provision','owner'].includes(action)?onboarding:cookie, body: { ...scope, action, ...fields } });
    const perform = async (...args) => data(await post(...args));
    const read = async () => data(await request(adminPath + '?lead=' + lead.id, { cookie }));
    await perform('review', { stage: 'UNDER_REVIEW', requirements: 'Internal only' });
    await perform('review', { stage: 'REQUIREMENTS_CONFIRMED', requirements: 'Internal only' });
    return { scope, post, perform, read };
  };
  const offer = {
    currency: 'KWD', interval: 'MONTHLY', packageVersionId: product.id, lines: [
      { key: 'WEBSITE', setup: '10.001', recurring: '19.000' }, { key: 'MENU', setup: '0', recurring: '1.050' },
    ], setupDiscount: '0.001', recurringDiscount: '0.050', taxPolicyId:policies[2],
    termsPolicyId:policies[0], expiresAt: new Date(Date.now()+86400000).toISOString(),
  };
  const nextCode = async (flow, purpose = 'QUOTE') => {
    const count = inbox.length;
    await flow.perform(purpose === 'OWNER' ? 'owner' : 'invite');
    assert.equal(inbox.length, count + 1);
    assert.equal(inbox.at(-1).purpose, purpose);
    return inbox.at(-1).code;
  };
  const exchange = async code => {
    const response = await customer({ action: 'exchange', code }, '', '192.0.2.211');
    await data(response);
    const header = response.headers.get('set-cookie');
    assert.ok(header.includes('HttpOnly') && header.includes('Secure') && header.includes('SameSite=strict'));
    return header.split(';')[0];
  };
  await t.test('delegated package application through acceptance, onboarding, atomic trial, recovery and revocation', async () => {
    const flow = await issue(contact);
    const { scope, post, perform, read } = flow;
    assert.equal((await request(adminPath, { body: { ...scope, action: 'draft', ...offer } })).status, 401);
    assert.equal((await request(adminPath, { cookie, source: 'https://wrong.invalid', body: {} })).status, 403);
    for (const extra of [{ setupDiscount: '0.0001' }, { recurringDiscount: '21' }, { currency: 'ZZZ' },
      { lines: [offer.lines[0], { ...offer.lines[1], key: 'PAYROLL' }] },
      { lines: [offer.lines[0], { ...offer.lines[1], key: 'ONLINE_ORDERING' }] }]) {
      assert.equal((await post('draft', { ...offer, ...extra })).status, 400);
    }
    assert.equal((await post('draft',{...offer,basisPoints:0})).status,400);
    assert.equal((await read()).lead.packageVersionId,product.id);
    const first = await perform('draft', offer);
    assert.equal(first.pricing.firstPeriod, '31.500');
    scope.revisionId = first.revisionId;
    assert.equal((await post('issue')).status, 403);
    assert.equal((await post('invite')).status, 403);
    assert.equal((await request(adminPath,{cookie:sales,body:{...scope,action:'approve'}})).status,403);
    await perform('approve');
    await perform('issue');
    const prior = await exchange(await nextCode(flow));
    assert.equal((await post('draft',offer)).status,403);
    const revised=await data(await request(adminPath,{cookie,body:{...scope,action:'draft',...offer,termsPolicyId:policies[1]}}));
    const decide = { action: 'accept', revisionId: first.revisionId, confirm: true };
    assert.equal((await customer(decide, prior)).status, 403);
    scope.revisionId = revised.revisionId;
    await perform('approve');
    await perform('issue');
    assert.equal((await customer({ action: 'exchange', code: 'a'.repeat(43) })).status, 403);
    const expired = await nextCode(flow);
    await db.query(`UPDATE "CommercialInvite" SET "createdAt"=now()-interval '1 hour',"expiresAt"=now()-interval '1 second' WHERE "revisionId"=$1`,[scope.revisionId]);
    assert.equal((await customer({ action: 'exchange', code: expired })).status, 403);
    const revoked = await nextCode(flow);
    await perform('revoke');
    assert.equal((await customer({ action: 'exchange', code: revoked })).status, 403);
    const count=inbox.length;
    await request('security',{ip:'192.0.2.194',body:{action:'request',purpose:'QUOTE',reference:(await read()).quote.reference,email:contact}});
    assert.equal(inbox.length,count);
    const code = await nextCode(flow);
    const session = await exchange(code);
    const noOrigin = await request('customer', { cookie: session, body: { action: 'logout' }, source: 'https://other.invalid' });
    assert.equal(noOrigin.status,403);
    assert.equal((await customer({ action: 'exchange', code })).status, 403);
    const other = await issue('second@example.invalid');
    other.scope.revisionId = (await other.perform('draft', offer)).revisionId;
    await other.perform('approve');
    await other.perform('issue');
    const second = await exchange(await nextCode(other));
    decide.revisionId = scope.revisionId;
    assert.equal((await customer(decide, second)).status, 403);
    await other.perform('withdraw');
    assert.equal((await customer({ ...decide, revisionId: other.scope.revisionId }, second)).status, 403);
    assert.equal((await customer({ ...decide, confirm: false }, session)).status, 400);
    assert.equal((await customer({ ...decide, total: '0' }, session)).status, 400);
    await db.query('BEGIN');
    try {
      await db.query('SELECT id FROM "GatewayLead" WHERE id=$1 FOR SHARE',[scope.leadId]);
      const responses=await Promise.all([customer(undefined,session),customer(undefined,session)]);
      assert.ok(responses.every(r=>r.ok),'Shared reads must not wait for an exclusive lead lock');
    } finally {await db.query('ROLLBACK');}
    const view = await data(await customer(undefined, session));
    assert.ok(!JSON.stringify(view).includes('Internal only'));
    assert.equal(view.state, 'ISSUED');
    const attempts = await Promise.all([customer(decide, session), customer(decide, session)]);
    const outcomes = await Promise.all(attempts.map(data));
    assert.equal(outcomes.filter(r => !r.duplicate).length, 1);
    assert.equal((await customer({ ...decide, action: 'decline' }, session)).status, 403);
    const agreement = await db.query('SELECT * FROM "Agreement" WHERE "revisionId"=$1', [scope.revisionId]);
    assert.equal(agreement.rowCount, 1);
    assert.equal(agreement.rows[0].pricing.firstPeriod, '31.500');
    assert.equal(agreement.rows[0].termsVersion, 'Test v2');
    await assert.rejects(db.query('DELETE FROM "Agreement" WHERE "revisionId"=$1',[scope.revisionId]), /immutable/);
    await assert.rejects(db.query('UPDATE "QuoteRevision" SET "termsText"=$1 WHERE id=$2',['change',scope.revisionId]), /immutable/);
    assert.equal((await read()).agreement.onboarding, null);
    const identity = { name: 'Saffron Table', slug: 'alpha', color: '#143a31' };
    assert.equal((await post('prepare', { ...identity, slug: ' demo-restaurant ' })).status, 400);
    await perform('prepare', { ...identity, slug: ' alpha ' });
    assert.equal((await read()).agreement.onboarding.slug, 'alpha');
    const provision = async slug => {
      const expected = (await read()).agreement.onboarding.updatedAt;
      return Promise.all([1,2].map(() => perform('provision', { slug, expected })));
    };
    const expected = (await read()).agreement.onboarding.updatedAt;
    assert.equal((await perform('provision', { slug: 'alpha', expected })).state,'RETRY');
    await perform('prepare', { ...identity, slug: 'saffron-test' });
    assert.equal((await provision('saffron-test')).filter(r => r.unchanged).length, 1);
    const setup = (await read()).agreement.onboarding;
    assert.equal(setup.attempts, 2);
    const ownerCode = await nextCode(flow, 'OWNER');
    const owner = { action: 'owner', code: ownerCode, password: admin.password };
    assert.equal((await customer({ ...owner, password: 'weak' })).status,400);
    assert.equal((await customer({ ...owner, restaurantId: 'a' })).status,400);
    const claims = await Promise.all([customer(owner), customer(owner)]);
    assert.deepEqual(claims.map(r => r.status).sort(), [200,403]);
    const { rows } = await db.query(`SELECT r.status, u."isActive", p."enabledFeatures",
      (SELECT count(*)::int FROM "ModuleGrant" WHERE "restaurantId"=r.id) AS grants
      FROM "Restaurant" r JOIN "RestaurantUser" u ON u."restaurantId"=r.id JOIN "RestaurantProfile" p ON p."restaurantId"=r.id
      JOIN "RestaurantSettings" s ON s."restaurantId"=r.id WHERE r.id=$1`, [setup.restaurantId]);
    assert.deepEqual(rows,[{ status:'PAUSED', isActive:false, enabledFeatures:'[]', grants:0 }]);
    const audit = await db.query('SELECT action,detail FROM "CommercialAudit" WHERE subject=$1',[scope.leadId]);
    assert.equal(audit.rows.filter(row => row.action === 'ACCEPTED').length,1);
    assert.ok(![ownerCode, code, admin.password, contact].some(value => JSON.stringify(audit.rows).includes(value)));
    await activateTrial({...scope,restaurantId:setup.restaurantId},contact,session);
    await data(await customer({ action:'logout' },session));
    assert.equal((await customer(undefined, session)).status,403);
  });

  await t.test('revocation and acceptance serialize with a consistent immutable result',async()=>{
    const flow=await issue('race@example.invalid');
    flow.scope.revisionId=(await flow.perform('draft',offer)).revisionId;
    await flow.perform('approve');
    await flow.perform('issue');
    const session=await exchange(await nextCode(flow));
    const [decision]=await Promise.all([customer({action:'accept',revisionId:flow.scope.revisionId,confirm:true},session,'192.0.2.195'),
      flow.perform('revoke')]);
    assert.ok([200,403].includes(decision.status));
    assert.equal(Boolean((await flow.read()).agreement),decision.ok);
    assert.equal((await customer(undefined,session)).status,403);
  });

  await t.test('expired quote rejects a verified decision and customer access is rate limited', async () => {
    const flow = await issue('expiry@example.invalid');
    const { rows: [clock] } = await db.query('SELECT floor(extract(epoch FROM clock_timestamp()) * 1000) AS instant');
    const expiresAt = new Date(Number(clock.instant) + 4500).toISOString();
    flow.scope.revisionId = (await flow.perform('draft', { ...offer, expiresAt })).revisionId;
    await flow.perform('approve');
    await flow.perform('issue');
    const session = await exchange(await nextCode(flow));
    const remaining = await db.query('SELECT greatest(0, extract(epoch FROM ($1::timestamptz-clock_timestamp()))) AS seconds', [expiresAt]);
    await new Promise(resolve => setTimeout(resolve, 100 + Number(remaining.rows[0].seconds) * 1000));
    assert.equal((await customer({ action: 'accept', confirm: true, revisionId: flow.scope.revisionId }, session)).status, 403);
    assert.equal((await data(await customer(undefined, session))).state, 'EXPIRED');
    await flow.perform('expire');
    await data(await request('platform/operations',{cookie,body:{action:'retire',kind:'TERMS',id:policies[0]}}));
    assert.equal((await flow.read()).quote.revision.termsVersion,'Test v1');
    assert.equal((await flow.post('draft',offer)).status,400);
    const attempts = await Promise.all(Array.from({ length: 13 }, () =>
      customer({ action: 'exchange', code: 'x'.repeat(43) }, '', '192.0.2.216')));
    assert.equal(attempts.filter(r => r.status === 429).length, 1);
  });

  await t.test('browser quote preview and printing, mobile customer verification and explicit decline', async () => {
    const flow = await issue('mobile@example.invalid');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1366, height: 940 } });
      page.setDefaultTimeout(10000);
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin, httpOnly: true }]);
      page.on('dialog', dialog => dialog.accept());
      const loading = page.waitForResponse(r => r.url().includes('/api/platform/quotations?'));
      await page.goto(origin + '/platform-admin/quotations?lead=' + flow.scope.leadId);
      assert.equal((await loading).status(), 200);
      await page.getByLabel('Setup', { exact: true }).first().fill('500.50');
      await page.getByLabel('Recurring', { exact: true }).first().fill('100');
      await page.getByLabel('TAX policy').selectOption(policies[4]);
      await page.getByLabel('TERMS policy').selectOption(policies[3]);
      await page.getByLabel('Expires (local time)').fill('2035-01-01T12:00');
      await page.getByRole('button',{ name:'Preview totals' }).click();
      await page.getByText('AED 600.50').waitFor();
      await page.getByRole('button',{ name:'Save new draft' }).click();
      await page.getByRole('button',{ name:'Approve draft' }).click();
      await page.getByRole('button',{ name:'Issue quotation' }).click();
      await page.getByRole('button',{ name:'Issue new customer code' }).waitFor();
      await page.screenshot({ path: join(tmpdir(), 'aldayaa-quote-admin.png') });
      await page.emulateMedia({ media: 'print' });
      assert.ok(await page.locator('.quote-sheet').isVisible());
      assert.ok(!await page.getByText(/Internal only/).first().isVisible());
      flow.scope.revisionId = (await flow.read()).quote.revision.id;
      const code = await nextCode(flow);
      const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'x-fixture-ip': '192.0.2.215' } });
      mobile.setDefaultTimeout(10000);
      mobile.on('dialog', dialog => dialog.accept());
      const response = await mobile.goto(origin + '/customer');
      assert.equal(response.headers()['referrer-policy'], 'no-referrer');
      await mobile.getByLabel('Single-use code').fill(code);
      await mobile.getByRole('button', { name: 'View quotation' }).click();
      await mobile.getByText('AED 600.50').waitFor();
      assert.equal(mobile.url(), origin + '/customer');
      assert.equal(await mobile.evaluate(() => document.body.scrollWidth <= window.innerWidth),true);
      assert.equal(await mobile.getByRole('checkbox').isChecked(),false);
      await mobile.screenshot({ path: join(tmpdir(), 'aldayaa-quote-buyer.png'), fullPage: true });
      await mobile.getByRole('button',{ name:'Decline' }).click();
      await mobile.getByText('DECLINED', { exact: true }).waitFor();
      assert.equal((await flow.read()).agreement, null);
    } finally { await browser.close(); }
  });
  await billingTests(t,{db,provider,request,login,inbox,password:admin.password,cookie,finance,sales,issue,policies,data,nextCode});
}
