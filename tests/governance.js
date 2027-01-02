import assert from 'node:assert/strict';
export async function governance({ db, request, phase }) {
  phase('governance');
  await db.query(`UPDATE "RequestLimit" SET "expiresAt"=now()-interval '1 second';
 INSERT INTO "Applicant"(id,"restaurantId","vacancyId","actorId",state,"retainUntil",revision,"updatedAt","createdAt")
 SELECT 'expired-test','citrus',id,'client','CLOSED',now()-interval '1 day',1,now(),now()-interval '10 days' FROM "PeopleRecord" WHERE "restaurantId"='citrus' AND kind='VACANCY' LIMIT 1`);
  const api = 'restaurant-admin/agents?restaurantSlug=citrus';
  const action = 'GOVERN',
    category = 'APPLICANT',
    effective = new Date().toISOString().slice(0, 10);
  const owner = (op, b = {}, status) => request(api, 'client', { action, category, op, ...b }, status);
  const b = { action, category, op: 'BOUNDARY', version: 0, effective, min: 2, max: 30, test: true };
  await request(api, 'manager', b, 403);
  await request(
    api.replace('citrus', 'demo-restaurant'),
    'client',
    { action, category, op: 'HOLD', reason: 'LEGAL' },
    403
  );
  await request(api, 'client', b, 403);
  const { id: boundary } = await request('platform/agents', 'platform', b);
  const policy = { version: 0, boundary, effective, days: 3 };
  await owner('POLICY', { ...policy, days: 1 }, 409);
  const { id } = await owner('POLICY', policy);
  const start = Date.now();
  const dry = () => owner('ASSESS', { policy: id });
  const prior = await dry();
  assert.equal(prior.data.count, 1);
  const hold = await owner('HOLD', { reason: 'LEGAL' });
  assert.equal((await dry()).data.status, 'HELD');
  assert.equal((await db.query(`DELETE FROM "Applicant" WHERE id='expired-test'`)).rowCount, 0);
  await owner('EXECUTE', { assessment: prior.id }, 409);
  await owner('RELEASE', { id: hold.id });
  await owner('EXECUTE', { assessment: prior.id }, 409);
  const assessment = (await dry()).id;
  assert.equal((await owner('EXECUTE', { assessment })).data.count, 1);
  await owner('EXECUTE', { assessment }, 409);
  assert.equal((await db.query(`SELECT id FROM "Applicant" WHERE id='expired-test'`)).rowCount, 0);
  const review = await owner('REQUEST', { category: 'FINANCE', type: 'DELETE' });
  await owner('REVIEW', { category: 'FINANCE', id: review.id, result: 'PRESERVE' });
  assert.ok(
    (await request(api, 'client')).governance.history.some(
      (h) => h.kind === 'EXECUTE' && h.data.assessment === assessment
    )
  );
  console.log('Retention with hold, reassessment and recovery checks ms', Date.now() - start);
}
