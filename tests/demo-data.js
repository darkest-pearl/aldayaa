import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { newSeed, seal, staffBinding } from '../src/lib/mfa.js';
import { quotePricing } from '../src/lib/quote-pricing.js';
import { graph } from '../src/lib/module-policy.js';

// Called only by the disposable cluster owner, never from an application route.
export async function populate(db, env) {
  assert.match(db.user, /^runner_[a-f0-9]{32}$/);
  assert.equal(db.host, '127.0.0.1');
  assert.equal((await db.query('SELECT id FROM "AdminUser" LIMIT 1')).rowCount, 0);
  const accounts = [];
  for (const group of ['OWNER', 'SALES', 'FINANCE', 'DEMO', 'CLIENT']) {
    const id = group.toLowerCase();
    const email = id + '@example.invalid';
    const password = randomBytes(20).toString('hex');
    const hash = await bcrypt.hash(password, 10);
    const seed = group !== 'CLIENT' ? newSeed() : null;
    accounts.push({ email, password, seed });
    if (seed) {
      const prior = process.env.MFA_ENCRYPTION_KEY;
      let cipher;
      try {
        process.env.MFA_ENCRYPTION_KEY = env.MFA_ENCRYPTION_KEY;
        cipher = seal(seed, id);
      } finally {
        if (prior === undefined) delete process.env.MFA_ENCRYPTION_KEY;
        else process.env.MFA_ENCRYPTION_KEY = prior;
      }
      await db.query('INSERT INTO "AdminUser"(id,email,"passwordHash",groups,"mfaCipher") VALUES($1,$2,$3,$4,$5)', [
        id,
        email,
        hash,
        [group],
        cipher,
      ]);
    } else {
      await db.query(`INSERT INTO "Restaurant"(id,name,slug,type,status,"updatedAt") VALUES
      ('demo-restaurant','Olive House','demo-restaurant','DEMO','ACTIVE',now()),
      ('citrus','Citrus Kitchen','citrus','CLIENT','ACTIVE',now()) ON CONFLICT DO NOTHING`);
      await db.query(
        `INSERT INTO "RestaurantUser"(id,email,"restaurantId",role,"passwordHash","updatedAt") VALUES($1,$2,'citrus','OWNER',$3,now())`,
        [id, email, hash]
      );
    }
  }
  await db.query(`
 INSERT INTO "RestaurantProfile" ("restaurantId","restaurantName","coverUrl","enabledFeatures","updatedAt")
 SELECT id,name,'/images/interior-2.jpg',(SELECT json_agg(key)::text FROM "CommercialModule"),now()
 FROM "Restaurant" WHERE id IN ('demo-restaurant','citrus')
 ON CONFLICT ("restaurantId") DO UPDATE SET "enabledFeatures"=excluded."enabledFeatures","restaurantName"=excluded."restaurantName";
 UPDATE "RestaurantProfile" SET tagline='Lunch by the courtyard', "cuisineType"='Levantine',
 arabic='{"restaurantName":"مطبخ الحمضيات","tagline":"غداء في الفناء","cuisineType":"مطبخ شامي"}' WHERE "restaurantId"='citrus';
 INSERT INTO "RestaurantSettings"  ("restaurantId","openingTime","closingTime")
 VALUES ('demo-restaurant','00:00','23:59'),('citrus','00:00','23:59') ON CONFLICT DO NOTHING;
 INSERT INTO "ModuleGrant" (id,"restaurantId","moduleKey",source,reason,"actorId","startsAt",state,"updatedAt")
 SELECT r.id||m.key,r.id,m.key,CASE WHEN r.id='demo-restaurant' THEN 'DEMO' ELSE 'MANUAL' END,
 'Disposable demonstration','owner',now()-interval '1 hour','ACTIVE',now() FROM "Restaurant" r CROSS JOIN "CommercialModule" m
 WHERE (r.id='demo-restaurant' AND m.availability IN ('AVAILABLE','DEMO_ONLY')) OR (r.id='citrus' AND m.availability='AVAILABLE');
 INSERT INTO "MenuCategory"(id,name,"restaurantId","updatedAt") VALUES ('mezze','To share','demo-restaurant',now()),('lunch','Lunch','citrus',now());
 INSERT INTO "MenuItem"(id,name,"categoryId",price,recommended,"restaurantId","updatedAt") VALUES
 ('hummus','Hummus','mezze',14,true,'demo-restaurant',now()),('grill','Charcoal grill','lunch',42,true,'citrus',now());
 UPDATE "MenuItem" SET "imageUrl"='/images/food-grill.jpg' WHERE id='grill';
 UPDATE "MenuItem" SET "imageUrl"='/images/food-mezze.jpg' WHERE id='hummus';
 INSERT INTO "CommercialPackage" (id,revision,"updatedAt") VALUES('sample',1,now()),('service',1,now());
 INSERT INTO "PackageVersion"(id,"packageId",number,name,description,included,options,currency,setup,monthly,annual,available,published)
 VALUES('sample1','sample',1,'Sample menu','Synthetic website and menu',ARRAY['WEBSITE','MENU'],'{}','AED',1000,500,5000,true,true),
 ('service1','service',1,'Sample service','Synthetic menu and gallery',ARRAY['WEBSITE','MENU','GALLERY'],'{}','AED',1500,900,9000,true,true);
 INSERT INTO "GatewayLead"(id,"restaurantName","contactName",email,phone,"commercialStage",requirements,"updatedAt")
 VALUES ('proposal','Saffron Table','Test Buyer','buyer@example.invalid','0000000','REQUIREMENTS_CONFIRMED','Synthetic menu',now()),
 ('request','Elm Cafe','Test Applicant','applicant@example.invalid','0000001','NEW',NULL,now());
 INSERT INTO "Quotation"(id,reference,"leadId",number,state,"updatedAt") VALUES('draft','Q-SAMPLE','proposal',1,'DRAFT',now());
 `);
  await db.query(
    `INSERT INTO "RestaurantTable"(id,label,slug,"qrToken","restaurantId","updatedAt") VALUES('patio','Patio','patio',$1,'citrus',now())`,
    [randomBytes(24).toString('hex')]
  );
  for (const role of ['MANAGER', 'WAITER', 'KITCHEN', 'CASHIER', 'INVENTORY', 'PROCUREMENT', 'RESERVATIONS','HR','PAY_PREPARE','PAY_APPROVE','SELF','TRAINEE','FINANCE_PREPARE','FINANCE_APPROVE','FINANCE_REPORT']) {
    const id = role.toLowerCase(),
      email = id + '@example.invalid',
      password = randomBytes(22).toString('hex');
    accounts.push({ email, password, seed: null });
    await db.query(
      `INSERT INTO "RestaurantUser"(id,email,"restaurantId",role,permissions,"passwordHash","updatedAt")
    VALUES($1,$2,'citrus',$3,$4,$5,now())`,
      [
        id,
        email,
        role === 'MANAGER' ? role : 'OPERATOR',
        role==='FINANCE_PREPARE'||role==='FINANCE_APPROVE'?[role,role.replace('FINANCE','PAY'),'FINANCE_REPORT','TAX_ADMIN']:role === 'MANAGER' ? [] : [role==='TRAINEE'?'SELF':role],
        await bcrypt.hash(password, 10),
      ]
    );
  }
  for(const id of ['client','pay_prepare','pay_approve','finance_prepare','finance_approve']){
    const account=accounts.find(a=>a.email===id+'@example.invalid')
    account.seed=newSeed()
    const prior=process.env.STAFF_MFA_ENCRYPTION_KEY
    try{
      process.env.STAFF_MFA_ENCRYPTION_KEY=env.STAFF_MFA_ENCRYPTION_KEY
      await db.query('UPDATE "RestaurantUser" SET "mfaCipher"=$1,"mfaStep"=0 WHERE id=$2',[seal(account.seed,staffBinding({restaurantId:'citrus',id}),true),id])
    }finally{if(prior===undefined)delete process.env.STAFF_MFA_ENCRYPTION_KEY;else process.env.STAFF_MFA_ENCRYPTION_KEY=prior}
  }
  await db.query(`INSERT INTO "Employee"(id,"restaurantId","actorId",number,name,contact,position,department,"startDate",type,status,"accountId")
    VALUES ('sample-worker','citrus','client','E01','Noor Sample','self@example.invalid','Cook','Kitchen','2024-01-01','Hourly','ACTIVE','self')`)
  await db.query(`UPDATE "RestaurantSettings" SET "automaticConsumption" =true WHERE "restaurantId"='citrus';
  INSERT INTO "InventoryItem"(id,"restaurantId",name,unit,"currentStock","reorderLevel","updatedAt") VALUES('grain','citrus','Rice','kg',5,1,now());
  INSERT INTO "MenuItemIngredient"(id,"restaurantId","menuItemId","inventoryItemId",unit,quantity,"updatedAt") VALUES('portion','citrus','grill','grain','kg',0.125,now());`);
  const terms = {
    currency: 'AED',
    from: '2020-01-01',
    until: '2099-01-01',
    name: 'Test agreement',
    text: 'Synthetic terms for local rehearsal only.',
  };
  const tax = { currency: 'AED', from: terms.from, until: terms.until, name: 'Test tax', basisPoints: 0 };
  const settings = {
    brand: 'RestaurantOps',
    contact: 'business@example.invalid',
    support: 'help@example.invalid',
    intervals: ['MONTHLY', 'ANNUAL'],
    currency: 'AED',
    validDays: 10,
    trialDays: 7,
    notifications: true,
    maintenance: false,
    policies: ['terms', 'tax'],
  };
  for (const [kind, data] of Object.entries({ TERMS: terms, TAX: tax, SETTINGS: settings })) {
    await db.query(
      `INSERT INTO "PlatformVersion"(id,kind,number,state,data,"actorId") VALUES($1,$2,1,$3,$4,'owner')`,
      [kind.toLowerCase(), kind, kind === 'SETTINGS' ? 'PUBLISHED' : 'APPROVED', data]
    );
  }
  const pricing = quotePricing(
    {
      currency: 'AED',
      interval: 'MONTHLY',
      basisPoints: 0,
      taxLabel: tax.name,
      setupDiscount: '0',
      recurringDiscount: '0',
      lines: [
        { key: 'WEBSITE', setup: '10', recurring: '5' },
        { key: 'MENU', setup: '0', recurring: '2' },
      ],
    },
    graph((await db.query('SELECT * FROM "CommercialModule"')).rows)
  );
  await db.query(
    `INSERT INTO "QuoteRevision"(id,"quotationId",number,recipient,business,contact,modules,"termsVersion","termsText",currency,"interval",pricing,"expiresAt","actorId","termsPolicyId","taxPolicyId")
 VALUES('sample-revision','draft',1,'buyer@example.invalid','Saffron Table','Test Buyer',ARRAY['WEBSITE','MENU'],$1,$2,'AED','MONTHLY',$3,now()+interval '5 days','owner','terms','tax')`,
    [terms.name, terms.text, pricing]
  );
  return accounts;
}
