import { assertCatalog, rehearseIntegrityMigration } from './tenant-integrity.js';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';

const secret = () => randomBytes(32).toString('hex');

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  server.close();
  await once(server, 'close');
  return port;
}

// Never consume a supplied URL, local .env credentials, or an existing cluster.
export async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'aldayaa-test-'));
  const data = join(dir, 'data');
  const port = await freePort();
  // A single-use random role for this loopback-only database. No credentials on disk.
  const role = 'runner_' + secret().slice(0, 32);
  const run = (command, args) => execFileSync(command, args, {
    windowsHide: true, stdio: 'ignore', timeout: 60000,
  });
  run('initdb', ['-D', data, '-U', role, '-A', 'trust', '-E', 'UTF8', '--no-locale']);
  run('pg_ctl', ['-D', data, '-l', join(dir, 'postgres.log'), '-o',
    `-h 127.0.0.1 -p ${port} -c unix_socket_directories=`, '-w', 'start']);
  let app;
  const connectionString = `postgresql://${role}@127.0.0.1:${port}/postgres`;
  const db = new pg.Client({ connectionString, ssl: false });
  t.after(async () => {
    if (app && app.exitCode === null && !app.signalCode) {
      const stopped = once(app, 'exit');
      app.kill();
      await stopped;
    }
    await db.end();
    run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
    rmSync(dir, { recursive: true, maxRetries: 3 });
  });
  await db.connect();
  for (const migration of readdirSync('prisma/migrations', { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()) {
    const sql = readFileSync(join('prisma/migrations', migration, 'migration.sql'), 'utf8');
    if (migration === '20261216020000_enforce_tenant_integrity') {
      await rehearseIntegrityMigration(db, sql, connectionString);
    } else {
      await db.query(sql);
    }
  }

  await assertCatalog(db);
  const httpPort = await freePort();
  const origin = `http://127.0.0.1:${httpPort}`;
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: tmpdir(), TMP: tmpdir(),
    COMMERCIAL_TEST_IPC: 'isolated', NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', DATABASE_URL: connectionString,
    ADMIN_JWT_SECRET: secret(), RESTAURANT_STAFF_JWT_SECRET: secret(), RATE_LIMIT_SECRET: secret(),
    TRUSTED_CLIENT_IP_HEADER: 'x-fixture-ip', APP_ORIGIN: origin,
  };
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(httpPort)],
    { env, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const inbox = [];
  app.on('message', message => { if (message.type === 'isolated-invite') inbox.push(message); });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (app.exitCode !== null) throw new Error('Test server failed to start');
    const ready = await fetch(origin + '/admin/login').catch(() => null);
    if (ready?.ok) return { db, origin, inbox };
    await delay(150);
  }
  throw new Error('Local test server unavailable');
}
