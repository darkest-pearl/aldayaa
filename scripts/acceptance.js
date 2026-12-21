import {operations} from '../tests/operations.js';
import { createInterface } from 'node:readline';
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { TOTP, Secret } from 'otpauth';
import assert from 'node:assert/strict';
import { fixture } from '../tests/fixture.js';
import { execFileSync } from 'node:child_process';

const check = process.argv.includes('--check');
const cleanup = [];
const code = (seed) => (seed ? new TOTP({ secret: Secret.fromBase32(seed) }).generate() : '');
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
let phase = 'preflight';
async function start() {
  if (
    process.env.VERCEL || process.env.CI && !check ||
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
  const probe = createServer().listen(3320, '127.0.0.1');
  await once(probe, 'listening');
  probe.close();
  await once(probe, 'close');
  phase = 'cluster and demo initialization';
  const {
    accounts,
    db,
    origin,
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
      '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><title>Private local rehearsal</title><h1>Disposable restaurant accounts</h1><p>Use refresh in PowerShell and reload this page for an updated authenticator code and inbox.</p><pre>' +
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
    await operations({accounts,origin,db,code,phase:p=>{phase=p}});
    refresh();
    console.log('Local acceptance setup, MFA, delivery, dashboard and worker passed.');
    return;
  }
  phase = 'interactive rehearsal';
  refresh();
  console.log('Local rehearsal', origin + '/', '\nOpen the private file', local);
  console.log('Commands - refresh, settle, renew, decline, stop');
  const input = createInterface({ input: process.stdin, output: process.stdout });
  input.on('SIGINT', () => input.close());
  for await (const line of input) {
    const action = line.trim().toLowerCase();
    if (action === 'stop') break;
    if (action === 'settle') {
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
      console.log('Use refresh, settle, renew, decline or stop.');
      continue;
    }
    refresh();
    console.log('Reload the private file and refresh your browser.');
  }
}
try {
  await start();
} catch (e) {
  console.error(e.name,e.code,e.stack?.match(/operations.js:\d+/)?.[0],Number.isInteger(e.actual)?e.actual:'');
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
