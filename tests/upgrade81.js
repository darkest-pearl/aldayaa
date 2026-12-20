import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import pg from 'pg';

// An independent upgrade retains populated initial ledger rows alongside the empty install.
export async function upgrade81(db, connection, migrations) {
  await db.query('CREATE DATABASE prior81');
  const prior = new pg.Client({ connectionString: connection.replace('/postgres', '/prior81') });
  await prior.connect();
  try {
    const sql = (name) => readFileSync(join('prisma/migrations', name, 'migration.sql'), 'utf8');
    const index = migrations.indexOf('20261222000000_subscription_lifecycle');
    assert.ok(index > 0);
    for (const name of migrations.slice(0, index)) await prior.query(sql(name));
    await prior.query(`
 INSERT INTO "Restaurant"(id,name,slug,type,status,"updatedAt") VALUES('site','Site','site','CLIENT','ACTIVE',now());
 INSERT INTO "GatewayLead"(id,"restaurantName","contactName",phone,"updatedAt") VALUES('lead','Site','Owner','000',now());
 INSERT INTO "Quotation"(id,reference,"leadId",number,state,"updatedAt") VALUES('q','Q','lead',1,'ACCEPTED',now());
 INSERT INTO "CommercialCustomer"(id,email,"verifiedAt") VALUES('owner','old@example.invalid',now());
 INSERT INTO "PlatformVersion"(id,kind,number,state,data,"actorId") VALUES
 ('terms','TERMS',1,'APPROVED','{}','fixture'),('tax','TAX',1,'APPROVED','{}','fixture');
 INSERT INTO "QuoteRevision"("termsPolicyId","taxPolicyId",id,"quotationId",number,recipient,business,contact,modules,"termsVersion","termsText",currency,"interval",pricing,"expiresAt","actorId")
 VALUES('terms','tax','original','q',1,'old@example.invalid','Site','Owner',ARRAY['WEBSITE'],'v1','Terms','AED','MONTHLY','{"recurring":{"total":"5.00"}}',now()+interval '1 day','fixture');
 INSERT INTO "Agreement"(id,"revisionId","customerId",recipient,"acceptedAt","termsVersion",pricing,modules)
 SELECT 'agreement',id,'owner',recipient,now(),"termsVersion",pricing,modules FROM "QuoteRevision";
 INSERT INTO "Onboarding"(id,"agreementId","revisionId","restaurantId",name,slug,color,state,"updatedAt")
 VALUES('o','agreement','original','site','Site','site','#123456','OWNER_READY',now());
 INSERT INTO "PaymentSandbox"(id,merchant,"databaseName") VALUES('marker','acct_fixture',current_database());
 INSERT INTO "CheckoutIntent"(id,"agreementId","revisionId","customerId","restaurantId",merchant,currency,expected,"interval",modules)
 VALUES('sale','agreement','original','owner','site','acct_fixture','AED',500,'MONTHLY',ARRAY['WEBSITE']);
 INSERT INTO "PaymentAttempt"(id,"checkoutId",state,"updatedAt") VALUES('attempt','sale','FULFILLED',now());
 INSERT INTO "VerifiedPayment"(id,"attemptId","providerIntent","providerCharge",captured,currency)
 VALUES('sale','attempt','pi_old','ch_old',500,'AED');
 INSERT INTO "ServicePeriod"(id,"startsAt","endsAt") VALUES('sale','2024-01-31','2024-02-29');
 INSERT INTO "PaidActivation"(id,"restaurantId",modules) VALUES('sale','site',ARRAY['WEBSITE']);
 `);
    const ledger = async () =>
      (
        await prior.query(
          'SELECT * FROM "VerifiedPayment" JOIN "ServicePeriod" USING(id) JOIN "PaidActivation" USING(id)'
        )
      ).rows;
    const before = await ledger();
    await prior.query(sql(migrations[index]));
    assert.deepEqual(await ledger(), before);
    assert.deepEqual(
      (
        await prior.query(
          'SELECT s.id,enabled,r.pricing FROM "Subscription" s JOIN "SubscriptionRevision" r ON s."currentId"=r.id'
        )
      ).rows,
      [{ id: 'sale', enabled: false, pricing: { recurring: { total: '5.00' } } }]
    );
  } finally {
    await prior.end();
  }
}
