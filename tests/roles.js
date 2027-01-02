import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { drain } from '../src/lib/delivery.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
export async function roles(db) {
  await db.query(readFileSync('scripts/bootstrap-roles.sql', 'utf8'));
  const script = readFileSync('scripts/roles.sql', 'utf8');
  await db.query(script);
  await db.query(script);
  const delivery = new PrismaClient({
    adapter: new PrismaPg({
      host: db.host,
      port: db.port,
      user: db.user,
      database: db.database,
      options: '-c role=ald_delivery',
    }),
  });
  try {
    assert.equal(await drain(delivery), 0);
  } finally {
    await delivery.$disconnect();
  }
  for (const [role, read, deny] of [
    ['web', 'SELECT id FROM "Restaurant"', 'INSERT INTO "PaymentBarrier"(id) VALUES (NULL)'],
    ['connector','SELECT feed_claim()', 'SELECT * FROM "DataFeed"'],
    ['agent', 'SELECT * FROM agent_claim()', 'SELECT * FROM "AgentTask"'],
    ['monitor', 'SELECT * FROM "OperationalHealth"', 'SELECT email FROM "RestaurantUser"'],
    ['delivery', 'SELECT public.expire_operational_rows()', 'DELETE FROM "CommercialSession"'],
    ['notice','SELECT public.expire_notices()', 'SELECT * FROM "CommercialInvite"'],
    ['billing', 'SELECT id FROM "VerifiedPayment" FOR UPDATE', 'SELECT "passwordHash" FROM "RestaurantUser"'],
    ['backup', 'SELECT id FROM "Subscription"', 'DELETE FROM "Restaurant"'],
  ]) {
    await db.query('SET ROLE ald_' + role);
    await db.query(read);
    if(['connector','agent','billing','monitor','notice','delivery'].includes(role)){
      for(const table of ['AssistantSetting','AssistantAudit','AssistantUsage','BookJournal','BookLine','BookEvent','BankRow','TaxDocument','OffSettlement','Employee','WorkInterval','WorkforceRequest','PayLine','PayrollRun','Compensation'])
        await assert.rejects(db.query('SELECT * FROM "'+table+'"'),{code:'42501'});
    }
    if(role==='connector'){
      for(const q of ['SELECT agent_tick()','SELECT * FROM agent_claim()','SELECT * FROM "VerifiedPayment"','SELECT * FROM "CommercialInvite"','SELECT * FROM "FeedSchedule"','SELECT * FROM "StewardRecord"','SELECT * FROM "FiscalRecord"','SELECT * FROM "SyncBatch"'])
        await assert.rejects(db.query(q),{code:'42501'});
    }
    if(role==='agent'){
      await assert.rejects(db.query('SELECT feed_claim()'),{code:'42501'});
      for(const table of ['FiscalRecord','StewardRecord','FeedSchedule','OpsEntry','OpsAssignment','OpsReview','ops_live','IntegrationGate','DataFeed','SyncBatch','IntegrationLog','ServiceOffer','ServicePass','RestaurantUser','AgentControl','AgentInstance','AgentAction','Order','Reservation','SecurityTicket','PaymentAttempt','ModuleGrant','Supplier','InventoryItem'])
        await assert.rejects(db.query('SELECT * FROM "'+table+'"'),{code:'42501'});
      for(const statement of ["SELECT ops_report(null)","SELECT ops_facts(null)","SELECT integration_epoch(null)","SELECT integration_facts(null)","SELECT integration_valid(null,null)","SELECT market_live('x')","SELECT market_capacity('x','EVENT')",'SELECT * FROM "ManagerPlan"','SELECT * FROM "ManagerStep"','SELECT * FROM "GuideRevision"','SELECT * FROM "CoordinationGate"',"SELECT manager_current('x')","SELECT manager_stop('x','CANCELLED')","SELECT manager_verify('x')","SELECT manager_progress()","SELECT manager_facts(null)",'SELECT * FROM "GuestWork"','SELECT * FROM "GuestChange"','SELECT * FROM "GuestFrequency"', "SELECT agent_guest_refresh('x','record')","SELECT guest_projection(null)","SELECT guest_menu(null,null,null,null)",'SELECT * FROM "PeopleRecord"','SELECT * FROM people_latest','SELECT * FROM "Applicant"', "SELECT agent_people_refresh('x')","SELECT people_projection(null)"])
        await assert.rejects(db.query(statement),{code:'42501'})
      await assert.rejects(db.query("SELECT agent_finance_refresh('x')"),{code:'42501'})
      await assert.rejects(db.query('SELECT finance_projection(NULL::"AgentInstance")'),{code:'42501'})
      await assert.rejects(db.query("SELECT agent_enqueue('x','MANUAL','test')"),{code:'42501'});
    }
    if(role==='notice'){
      await db.query('SELECT id FROM "OperationalNotice" FOR UPDATE SKIP LOCKED');
      for(const table of ['DeliveryJob','CommercialSession','ServiceEvent','GoodsReceipt','PaymentAttempt'])await assert.rejects(db.query('SELECT * FROM "'+table+'"'),{code:'42501'});
    }
    if(role==='web'){
      await db.query('SELECT id FROM "OperationalNotice" FOR UPDATE SKIP LOCKED');
      await assert.rejects(db.query('DELETE FROM "ServiceEvent"'),{code:'42501'});
    }
    if(['delivery','billing'].includes(role))
      await assert.rejects(db.query('SELECT id FROM "OperationalNotice"'),{code:'42501'});
    await assert.rejects(db.query(deny), { code: '42501' });
    await assert.rejects(db.query('CREATE TABLE public.unexpected(id int)'), { code: '42501' });
    await db.query('RESET ROLE');
  }
  await db.query('SET ROLE ald_schema; CREATE TABLE public.probe(id int); DROP TABLE public.probe; RESET ROLE');
}
