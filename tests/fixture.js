import {populate} from './demo-data.js';
import {roles} from './roles.js';
import { upgrade81 } from './upgrade81.js';
import { contract } from './provider-contract.js';
import { assertCatalog, rehearseIntegrityMigration } from './tenant-integrity.js';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync,unlinkSync,mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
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
export async function fixture(t,interactive=false) {
  const dir = mkdtempSync(join(tmpdir(), 'aldayaa-test-'));
  const data = join(dir, 'data');
  const port = await freePort();
  // A single-use random role for this loopback-only database. No credentials on disk.
  const role = 'runner_' + secret().slice(0, 32);
  const run = (command, args) => execFileSync(command, args, {
    windowsHide: true, stdio: 'ignore', timeout: 60000,
  });
  const pwfile=join(dir,'init-password');
  const auth=interactive?['-A','scram-sha-256','--pwfile='+pwfile]:['-A','trust'];
  if(interactive){
    process.env.PGPASSWORD=secret();
    writeFileSync(pwfile,process.env.PGPASSWORD+'\n',{mode:0o600,flag:'wx'});
  }
  try{run('initdb',['-D',data,'-U',role,...auth,'-E','UTF8','--no-locale']);}
  finally{if(interactive)unlinkSync(pwfile);}
  run('pg_ctl', ['-D', data, '-l', join(dir, 'postgres.log'), '-o',
    `-h 127.0.0.1 -p ${port} -c timezone=UTC -c unix_socket_directories=`, '-w', 'start']);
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
  if(interactive){
    for(const migration of migrations)await db.query(readFileSync(join('prisma/migrations',migration,'migration.sql'),'utf8'));
  }else{
  await upgrade81(db,connectionString,migrations);
  await db.query('CREATE DATABASE fresh');
  const fresh=new pg.Client({connectionString:connectionString.replace('/postgres','/fresh')});
  await fresh.connect();
  await fresh.query(readFileSync('scripts/bootstrap-roles.sql','utf8'));
  await fresh.query('SET ROLE ald_schema');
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
    if(['20261228000000_workforce_payroll','20261229000000_restaurant_accounts','20261230000000_assistant_and_fiscal','20261231000000_agent_workforce','20270101000000_finance_department','20270102000000_workforce_department','20270103000000_guest_revenue','20270107000000_specialists','20270108000000_completion','20270109000000_evaluation'].includes(migration)){
      const accounts=migration.startsWith('20261229')
      if(accounts)await db.query(`INSERT INTO "Order"(id,name,phone,"deliveryType","totalPrice",reference,"restaurantId") VALUES ('legacy86','Historical','0000','PICKUP',3.3333,'OLD86','legacy75')`)
      const before=async()=> (await db.query(`SELECT (SELECT count(*) FROM "ModuleGrant") grants,(SELECT count(*) FROM "PackageVersion") packages,(SELECT count(*) FROM "QuoteRevision") quotes,(SELECT count(*) FROM "Agreement") agreements`)).rows
      const financeUpgrade=migration.startsWith('20270101')
      const agentHistory=async()=> (await db.query(`SELECT i.*,j.id job,j.state,j.output,z.type,z.detail FROM "AgentInstance" i
        JOIN "AgentTask" j ON j.principal=i.id LEFT JOIN "AgentAction" z ON z."taskId"=j.id ORDER BY j.id`)).rows
      if(financeUpgrade)await db.query(`INSERT INTO "AgentControl" VALUES ('legacy75',true,15,4);
        INSERT INTO "AgentInstance" VALUES ('retained','legacy75','EXECUTIVE',1,3,true,false,3,12,'{"level":3}',now());
        INSERT INTO "AgentTask" (id,"restaurantId",principal,revision,"globalRev","tenantRev",source,"triggerKey",state,attempts,due,output)
         VALUES ('queued','legacy75','retained',3,1,4,'MANUAL','key-a','QUEUED',0,now()+interval '1 year',null),
         ('previous','legacy75','retained',3,1,4,'MANUAL','key-b','DONE',1,now(),'{"issues":1}');
        INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES ('legacy75','previous','BRIEF','{"issues":1}','OPEN')`)
      const history=migration.startsWith('202701')?await agentHistory():null
      const prior=await before()
      await db.query(sql)
      assert.deepEqual(await before(),prior)
      if(migration.startsWith('20270107'))assert.equal((await db.query('SELECT * FROM "AgentDefinition"')).rowCount,36)
      if(migration.startsWith('20270103'))assert.equal((await db.query('SELECT * FROM "AgentDefinition"')).rowCount,28)
      if(migration.startsWith('20270102'))assert.equal((await db.query('SELECT * FROM "AgentDefinition" WHERE version=3')).rowCount,7)
      if(migration.startsWith('202701')){
        assert.equal((await db.query('SELECT * FROM "AgentDefinition" WHERE version=2')).rowCount,8)
        assert.deepEqual(await agentHistory(),history)
        assert.equal((await db.query('SELECT * FROM "AgentInstance"')).rowCount,1)
      }
      if(migration.startsWith('20261231')){
        assert.equal((await db.query('SELECT * FROM "AgentDefinition"')).rowCount,5)
        assert.equal((await db.query('SELECT * FROM "AgentInstance"')).rowCount,0)
        assert.equal((await db.query(`SELECT key FROM "CommercialModule" WHERE availability='AVAILABLE'`)).rowCount,21)
      }
      if(migration.startsWith('20261230')){
        assert.equal((await db.query(`SELECT key FROM "CommercialModule" WHERE availability='AVAILABLE'`)).rowCount,21)
        assert.equal((await db.query(`SELECT id FROM "Order" WHERE id='legacy86' AND "taxSnapshot" IS NULL`)).rowCount,1)
        assert.equal((await db.query('SELECT * FROM "AssistantSetting"')).rowCount,0)
      }
      if(accounts){
        assert.equal((await db.query(`SELECT key FROM "CommercialModule" WHERE key='TAX_REPORTS' AND availability='AVAILABLE'`)).rowCount,1)
        assert.equal((await db.query(`SELECT id FROM "Order" WHERE id='legacy86' AND "taxSnapshot" IS NULL AND "totalMinor" IS NULL AND "totalPrice"=3.3333`)).rowCount,1)
        assert.equal((await db.query('SELECT * FROM "BookEvent"')).rowCount,0)
      }
      assert.equal((await db.query(`SELECT key FROM "CommercialModule" WHERE key IN ('EMPLOYEE_MANAGEMENT','ATTENDANCE','PAYROLL') AND availability='AVAILABLE'`)).rowCount,3)
      continue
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
  await fresh.query('RESET ROLE');
  await roles(fresh);
  const demo=await populate(fresh,{MFA_ENCRYPTION_KEY:secret(),STAFF_MFA_ENCRYPTION_KEY:secret()});
  assert.equal(demo.length,20);
  await fresh.end();
  }
  await roles(db);
  if(interactive==='evaluation')return {db};
  if(!interactive)assert.deepEqual((await db.query(`SELECT groups,"sessionVersion" FROM "AdminUser" WHERE id='legacy75'`)).rows,[{groups:[],sessionVersion:0}]);
  assert.equal((await db.query(`SELECT * FROM "ModuleGrant" WHERE "restaurantId"='legacy75'`)).rowCount,0);
  const restore=async()=>{
    const backup=join(dir,'synthetic.dump');
    run('pg_dump',['--role=ald_backup','-Fc','-f',backup,connectionString]);
    await db.query('CREATE DATABASE restored');
    const destination=connectionString.replace('/postgres','/restored');
    run('pg_restore',['--exit-on-error','-d',destination,backup]);
    const copy=new pg.Client({connectionString:destination});
    await copy.connect();
    try {
      await assertCatalog(copy);
      for(const sql of ['SELECT * FROM "CoordinationGate" ORDER BY scope','SELECT * FROM "GuestFrequency" ORDER BY "restaurantId",token','SELECT * FROM "AgentDefinition" ORDER BY kind','SELECT * FROM "AgentControl" ORDER BY scope'])
        assert.deepEqual((await copy.query(sql)).rows,(await db.query(sql)).rows);
      for (const table of ['FiscalRecord','StewardRecord','FeedSchedule','OpsEntry','OpsAssignment','OpsReview','IntegrationGate','DataFeed','SyncBatch','IntegrationLog','ServiceOffer','ServicePass','GuideRevision','ManagerPlan','ManagerStep','GuestWork','GuestChange','PeopleRecord','Applicant','AgentInstance','AgentAudit','AgentTask','AgentAction','AssistantSetting','AssistantAudit','AssistantUsage','OffSettlement', 'BookAccount', 'BookPeriod', 'BookRule', 'BookEvent', 'BookJournal', 'BookLine', 'StockValue', 'BankRow', 'BankMatch', 'TaxDocument', 'FinanceAudit','Employee', 'ShiftTemplate', 'WorkShift', 'WorkInterval', 'AttendanceEvent', 'LeavePolicy', 'WorkforceRequest', 'Compensation', 'PayrollPolicy', 'Timesheet', 'PayrollRun', 'PayLine', 'Disbursement', 'WorkforceEvent','CashShift','GoodsReceipt','NoticeConsent','ServiceEvent','TableSession','OperationalNotice','RestaurantMedia','TenantDomain','PaymentBarrier','Subscription','SubscriptionRevision','SubscriptionEvent','RenewalSetup','RenewalCollection','RenewalCapture','RenewalPeriod','BillingHold','SettlementObservation','CheckoutIntent','PaymentAttempt','VerifiedPayment','RefundRequest','RefundRecord','PaymentProviderEvent','ServicePeriod','PaidActivation','Agreement','Activation','PlatformVersion','ModuleGrant','QuoteRevision','Restaurant','CommercialAudit']) {
        const sql='SELECT * FROM "'+table+'" ORDER BY '+(table==='FeedSchedule'?'"feedId"':table==='AssistantSetting'?'"restaurantId"':'id');
        assert.deepEqual((await copy.query(sql)).rows,(await db.query(sql)).rows);
      }
      if(interactive){
 await assert.rejects(copy.query('DELETE FROM "AssistantUsage"'),/immutable/i)
 await assert.rejects(copy.query('DELETE FROM "PayLine"'),/immutable/i)
 await assert.rejects(copy.query('DELETE FROM "BookLine"'),/immutable/i)
 await assert.rejects(copy.query(`UPDATE "BookJournal" SET description='changed' WHERE state='POSTED'`),/immutable/i)
 }
      else await assert.rejects(copy.query('DELETE FROM "Activation"'),/immutable/);
    } finally {await copy.end();}
  };
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},
    privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  const mfaKey=secret();
  const httpPort = interactive?(process.argv.includes('--check')?3323:process.argv.includes('--finance')?3324:process.argv.includes('--workforce')?3322:process.argv.includes('--alternate')?3321:3320):await freePort();
  const origin = `http://127.0.0.1:${httpPort}`;
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: tmpdir(), TMP: tmpdir(),
    TENANT_DOMAIN_ROUTES:'{"alpha.example.test":"alpha","beta.example.test":"beta"}',
    STAFF_MFA_ENCRYPTION_KEY:secret(),PAYMENT_MODE:'TEST',PAYMENT_ENVIRONMENT:'ISOLATED',
    PAYMENT_SANDBOX_ID:secret().slice(0,32),STRIPE_TEST_KEY:'sk_test_'+secret(),STRIPE_TEST_WEBHOOK:'whsec_'+secret(),
    STRIPE_TEST_ACCOUNT:'acct_'+secret().slice(0,16),
    DELIVERY_PUBLIC_KEY:publicKey, DELIVERY_PRIVATE_KEY:privateKey, MFA_ENCRYPTION_KEY:mfaKey,
    COMMERCIAL_ISSUANCE_APPROVED:'true', COMMERCIAL_TEST_IPC: 'isolated', NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', DATABASE_URL: connectionString,
    ADMIN_JWT_SECRET: secret(), RESTAURANT_STAFF_JWT_SECRET: secret(), RATE_LIMIT_SECRET: secret(), NOTIFICATION_IDENTITY_KEY: secret(),
    ...(interactive?{PGPASSWORD:process.env.PGPASSWORD,LOCAL_ACCEPTANCE:'yes',ASSISTANT_FIXTURE:'yes'}:{}),
    TRUSTED_CLIENT_IP_HEADER: interactive?'x-forwarded-for':'x-fixture-ip', APP_ORIGIN: origin,
  };
  if(interactive&&process.argv.includes('--check'))process.env.NOTIFICATION_IDENTITY_KEY=env.NOTIFICATION_IDENTITY_KEY;
  const accounts=interactive?await populate(db,env):[];
  const provider=await contract(t,env,db);
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(httpPort)],
    { env, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const inbox = [];
  app.on('message', message => { if (message.type === 'isolated-invite') inbox.push(message); });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (app.exitCode !== null) throw new Error('Test server failed to start');
    const ready = await fetch(origin + '/admin/login').catch(() => null);
    if (ready?.ok) return { db, origin, inbox, restore,provider,accounts,dir };
    await delay(150);
  }
  throw new Error('Local test server unavailable');
}
