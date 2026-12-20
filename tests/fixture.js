import { upgrade81 } from './upgrade81.js';
import { contract } from './provider-contract.js';
import { assertCatalog, rehearseIntegrityMigration } from './tenant-integrity.js';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
import { randomBytes,generateKeyPairSync } from 'node:crypto';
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
  const migrations=readdirSync('prisma/migrations', { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  assert.equal(migrations[25],'20261216000000_session_revocation_and_throttling');
  await upgrade81(db,connectionString,migrations);
  await db.query('CREATE DATABASE fresh');
  const fresh=new pg.Client({connectionString:connectionString.replace('/postgres','/fresh')});
  await fresh.connect();
  for (const migration of migrations) {
    const sql = readFileSync(join('prisma/migrations', migration, 'migration.sql'), 'utf8');
    await fresh.query(sql);
    if (migration===migrations[25]) {
      await db.query(`INSERT INTO "AdminUser" (id,email,"passwordHash") VALUES ('legacy75','legacy75@example.invalid','disabled');
        INSERT INTO "Restaurant" (id,name,slug,status,"updatedAt") VALUES ('legacy75','Legacy','legacy75','PAUSED',now());
        INSERT INTO "RestaurantProfile" ("restaurantId","enabledFeatures","updatedAt") VALUES ('legacy75','["WEBSITE"]',now())`);
    }
    if (migration==='20261220000000_platform_operations') {
      await db.query(`INSERT INTO "GatewayLead" (id,"restaurantName","contactName",phone,"updatedAt")
        VALUES ('history79','History','Fixture','000000',now());
        INSERT INTO "Quotation" (id,reference,"leadId",number,state,"updatedAt")
        VALUES ('q79','Q-79','history79',1,'WITHDRAWN',now());
        INSERT INTO "QuoteRevision" (id,"quotationId",number,recipient,business,contact,modules,"termsVersion","termsText",currency,"interval",pricing,"expiresAt","actorId")
        VALUES ('r79','q79',1,'past@example.invalid','History','Fixture',ARRAY['WEBSITE'],'old','Test history','AED','MONTHLY','{}',now()+interval '1 day','fixture')`);
    }
    if (migration === '20261216020000_enforce_tenant_integrity') {
      await rehearseIntegrityMigration(db, sql, connectionString);
    } else {
      await db.query(sql);
    }
  }

  assert.deepEqual((await db.query(`SELECT "termsText","termsPolicyId" FROM "QuoteRevision" WHERE id='r79'`)).rows,
    [{termsText:'Test history',termsPolicyId:null}]);
  await assertCatalog(db);
  await assertCatalog(fresh);
  await fresh.end();
  assert.deepEqual((await db.query(`SELECT groups,"sessionVersion" FROM "AdminUser" WHERE id='legacy75'`)).rows,[{groups:[],sessionVersion:0}]);
  assert.equal((await db.query(`SELECT * FROM "ModuleGrant" WHERE "restaurantId"='legacy75'`)).rowCount,0);
  const restore=async()=>{
    const backup=join(dir,'synthetic.dump');
    run('pg_dump',['-Fc','-f',backup,connectionString]);
    await db.query('CREATE DATABASE restored');
    const destination=connectionString.replace('/postgres','/restored');
    run('pg_restore',['--exit-on-error','-d',destination,backup]);
    const copy=new pg.Client({connectionString:destination});
    await copy.connect();
    try {
      await assertCatalog(copy);
      for (const table of ['Subscription','SubscriptionRevision','SubscriptionEvent','RenewalSetup','RenewalCollection','RenewalCapture','RenewalPeriod','BillingHold','SettlementObservation','CheckoutIntent','PaymentAttempt','VerifiedPayment','RefundRequest','RefundRecord','PaymentProviderEvent','ServicePeriod','PaidActivation','Agreement','Activation','PlatformVersion','ModuleGrant','QuoteRevision','Restaurant','CommercialAudit']) {
        const sql='SELECT * FROM "'+table+'" ORDER BY id';
        assert.deepEqual((await copy.query(sql)).rows,(await db.query(sql)).rows);
      }
      await assert.rejects(copy.query('DELETE FROM "Activation"'),/immutable/);
    } finally {await copy.end();}
  };
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},
    privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  const mfaKey=secret();
  const httpPort = await freePort();
  const origin = `http://127.0.0.1:${httpPort}`;
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: tmpdir(), TMP: tmpdir(),
    STAFF_MFA_ENCRYPTION_KEY:secret(),PAYMENT_MODE:'TEST',PAYMENT_ENVIRONMENT:'ISOLATED',
    PAYMENT_SANDBOX_ID:secret().slice(0,32),STRIPE_TEST_KEY:'sk_test_'+secret(),STRIPE_TEST_WEBHOOK:'whsec_'+secret(),
    STRIPE_TEST_ACCOUNT:'acct_'+secret().slice(0,16),
    DELIVERY_PUBLIC_KEY:publicKey, DELIVERY_PRIVATE_KEY:privateKey, MFA_ENCRYPTION_KEY:mfaKey,
    COMMERCIAL_ISSUANCE_APPROVED:'true', COMMERCIAL_TEST_IPC: 'isolated', NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', DATABASE_URL: connectionString,
    ADMIN_JWT_SECRET: secret(), RESTAURANT_STAFF_JWT_SECRET: secret(), RATE_LIMIT_SECRET: secret(),
    TRUSTED_CLIENT_IP_HEADER: 'x-fixture-ip', APP_ORIGIN: origin,
  };
  const provider=await contract(t,env,db);
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(httpPort)],
    { env, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const inbox = [];
  app.on('message', message => { if (message.type === 'isolated-invite') inbox.push(message); });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (app.exitCode !== null) throw new Error('Test server failed to start');
    const ready = await fetch(origin + '/admin/login').catch(() => null);
    if (ready?.ok) return { db, origin, inbox, restore,provider };
    await delay(150);
  }
  throw new Error('Local test server unavailable');
}
