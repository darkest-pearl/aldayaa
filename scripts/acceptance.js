import { operations } from '../tests/operations.js';
import { createInterface } from 'node:readline';
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { TOTP, Secret } from 'otpauth';
import assert from 'node:assert/strict';
import { fixture } from '../tests/fixture.js';
import { execFileSync } from 'node:child_process';

const verify = process.argv.includes('--verify');
async function authenticate(origin, accounts) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    for (const [user, target] of [
      ['owner', '/platform-admin'],
      ['client', '/r/citrus/admin'],
      ['demo', '/admin/dashboard'],
    ]) {
      phase = 'browser authentication ' + user;
      const c = await browser.newContext();
      const page = await c.newPage(),
        client = user === 'client';
      const account = accounts.find((a) => a.email === user + '@example.invalid');
      await page.goto(origin + (client ? '/r/citrus/admin/login' : '/admin/login'));
      await page.locator(client ? '[name=email]' : '#email').fill(account.email);
      await page.locator(client ? '[name=password]' : '#password').fill(account.password);
      if (account.seed) {
        if (Date.now() % 30000 > 26000) await new Promise((resolve) => setTimeout(resolve, 4200));
        await page.locator('input[autocomplete=one-time-code]').fill(code(account.seed));
      }
      await page.locator('form button[type=submit],form button:not([type])').last().click();
      await page.waitForURL(origin + target, { timeout: 15000 });
      const response = await page.reload();
      assert.equal(response.status(), 200);
      assert.equal(new URL(page.url()).pathname, target);
      await page.locator('h1').first().waitFor({ timeout: 7000 });
      console.log('Browser sign-in verified', target);
      await c.close();
    }
  } finally {
    await browser.close();
  }
}
const check = process.argv.includes('--check');
const cleanup = [];
const code = (seed) => (seed ? new TOTP({ secret: Secret.fromBase32(seed) }).generate() : '');
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
let phase = 'preflight';
async function start() {
  if (
    process.env.VERCEL ||
    (process.env.CI && !check) ||
    process.env.APP_ENV === 'production' ||
    !/^24\.(?:2[4-9]|[3-9]\d)\./.test(process.versions.node)
  )
    throw Error();
  for (const name of ['.env', '.env.local', '.env.production', '.env.production.local'])
    if (existsSync(name)) throw Error();
  for (const command of ['initdb', 'pg_ctl', 'pg_dump', 'pg_restore']) {
    const version = execFileSync(command, ['--version'], { encoding: 'utf8', windowsHide: true });
    if (!(Number(version.match(/PostgreSQL\) (\d+)/)?.[1]) >= 15)) throw Error();
  }
  if (!existsSync('.next/BUILD_ID')) throw Error();
  const probe = createServer().listen(check ? 3323 : process.argv.includes('--finance') ? 3324 : process.argv.includes('--workforce') ? 3322 : process.argv.includes('--alternate') ? 3321 : 3320, '127.0.0.1');
  await once(probe, 'listening');
  probe.close();
  await once(probe, 'close');
  phase = 'cluster and demo initialization';
  const {
    accounts,
    db,
    origin,
    restore,
    provider: f,
    dir,
    inbox,
  } = await fixture({ after: (fn) => cleanup.unshift(fn) }, true);
  const local = join(dir, 'owner.html');
  const refresh = () => {
    const rows = accounts.map(({ email, password, seed }) => [email, password, code(seed)].join('   '));
    const messages = inbox
      .filter((m) => Date.parse(m.expiresAt) > Date.now())
      .map((m) => [m.recipient, m.purpose, m.code].join('   '));
    writeFileSync(
      local,
      '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><title>Private local rehearsal</title><h1>Disposable restaurant accounts</h1><p>Refresh this private file for current authenticator codes. Codes change every 30 seconds. Platform owner, sales, finance and demo sign in at ' +
        origin +
        '/admin/login. Client owner and restaurant staff use ' +
        origin +
        '/r/citrus/admin/login. Separate browser profiles are recommended.</p><pre>' +
        escape(rows.join('\n')) +
        '</pre><h2>Local deliveries</h2><pre>' +
        escape(messages.join('\n')) +
        '</pre>',
      { mode: 0o600 }
    );
  };
  phase = 'gateway';
  const home = await (await fetch(origin)).text();
  assert.ok(home.includes('Sample menu') && home.includes('Sample service'));
  phase = 'worker';
  await f.run();
  if (check) {
    phase = 'administrator sign-in';
    const account = accounts[0];
    const login = await fetch(origin + '/api/admin/login', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: account.email, password: account.password, otp: code(account.seed) }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    phase = 'quotation and delivery';
    for (const action of ['approve', 'issue', 'invite']) {
      const response = await fetch(origin + '/api/platform/quotations', {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ action, leadId: 'proposal', revisionId: 'sample-revision' }),
      });
      assert.equal(response.status, 200);
    }
    assert.equal(inbox.length, 1);
    phase = 'tenant and monitoring';
    assert.equal((await fetch(origin + '/r/citrus/menu')).status, 200);
    const dashboard = await fetch(origin + '/platform-admin', { headers: { cookie }, redirect: 'manual' });
    assert.equal(dashboard.status, 200);
    assert.ok((await dashboard.text()).includes('Database connected'));
    await operations({
      platform:cookie,
      accounts,
      origin,
      db,
      code,
      phase: (p) => {
        phase = p;
      },
    });
    phase='workforce restoration';await restore();
    refresh();
    console.log('Local acceptance setup, MFA, delivery, dashboard and worker passed.');
    return;
  }
  if (verify) await authenticate(origin, accounts);
  phase = 'interactive rehearsal';
  refresh();
  console.log('Local rehearsal', origin + '/', '\nOpen the private file', local);
  writeFileSync(join(dir, 'active-' + new URL(origin).port), String(process.pid), { mode: 0o600 });
  const timer = setInterval(refresh, 3000);
  cleanup.unshift(() => clearInterval(timer));
  if (process.argv.includes('--background')) {
    while (!existsSync(join(dir, 'stop'))) await new Promise((resolve) => setTimeout(resolve, 2000));
    return;
  }
  console.log('Commands - refresh, agents, settle, renew, decline, stop');
  const input = createInterface({ input: process.stdin, output: process.stdout });
  input.on('SIGINT', () => input.close());
  for await (const line of input) {
    const action = line.trim().toLowerCase();
    if (action === 'stop') break;
    if (action === 'agents') {
      const {pass}=await import('../tests/agents.js')
      console.log(await pass(db))
    } else if (action === 'settle') {
      for (const session of f.sessions.values()) {
        if (session.status !== 'open') continue;
        const event =
          session.mode === 'setup'
            ? await f.emit(f.finish(session.url).id, { type: 'checkout.session.completed' })
            : await f.emit(f.capture(session).id);
        assert.equal(event.status, 204);
      }
      await f.run();
    } else if (['renew', 'decline'].includes(action)) {
      const { rows } = await db.query(`SELECT min(due) AS due FROM "Subscription" WHERE enabled OR cancel`);
      if (rows[0].due) {
        f.decline = action === 'decline';
        try {
          await f.run({ FIXTURE_BILLING_TIME: rows[0].due.toISOString() });
        } finally {
          f.decline = false;
        }
      } else console.log('No scheduled boundary.');
    } else if (action !== 'refresh') {
      console.log('Use refresh, agents, settle, renew, decline or stop.');
      continue;
    }
    refresh();
    console.log('Reload the private file and refresh your browser.');
  }
}
try {
  await start();
} catch (e) {
  console.error(
    e.name,
    e.code,
    e.stack?.match(/(?:operations|workforce|finance|assistant|agents|agent-finance|agent-people|agent-guest|agent-manager|specialists|fiscal|governance)\.js:\d+/g),
    Number.isInteger(e.actual) ? e.actual : ''
  );
  console.error('Acceptance failed during ' + phase + '. Check the local prerequisites.');
  process.exitCode = 1;
} finally {
  for (const finish of cleanup)
    try {
      await finish();
    } catch {
      console.error('Local cleanup incomplete. See the recovery steps.');
      process.exitCode = 1;
    }
  delete process.env.PGPASSWORD;
}
