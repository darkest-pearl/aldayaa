import { createHash, createPublicKey, publicEncrypt, privateDecrypt, randomUUID } from 'node:crypto';

export function isolated() {
  return (
    process.env.COMMERCIAL_TEST_IPC === 'isolated' &&
    typeof process.send === 'function' &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.APP_ORIGIN || '') &&
    /^postgresql:\/\/runner_[a-f0-9]{32}@127\.0\.0\.1:\d+\/postgres$/.test(process.env.DATABASE_URL || '')
  );
}
function publicKey() {
  const key = createPublicKey(process.env.DELIVERY_PUBLIC_KEY);
  if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048)
    throw Error('Invalid delivery key');
  return key;
}
export function deliveryReady(recipient) {
  try {
    publicKey();
    return isolated()
      ? /^[^@]+@example\.invalid$/.test(recipient)
      : !process.env.COMMERCIAL_TEST_IPC && process.env.DELIVERY_ENABLED === 'true';
  } catch {
    return false;
  }
}
const label = ({ digest, purpose, recipient }) => Buffer.from(JSON.stringify([digest, purpose, recipient]));
export async function enqueue(tx, ticket, code, subject) {
  if (!deliveryReady(ticket.recipient)) throw Object.assign(Error('Delivery unavailable'), { code: 'NO_DELIVERY' });
  const ciphertext = publicEncrypt(
    { key: publicKey(), oaepHash: 'sha256', oaepLabel: label(ticket) },
    Buffer.from(code)
  );
  await tx.deliveryJob.create({
    data: {
      subject,
      purpose: ticket.purpose,
      digest: ticket.digest,
      expiresAt: ticket.expiresAt,
      ciphertext: ciphertext.toString('base64'),
    },
  });
}

async function send(payload, job) {
  if (isolated()) {
    if (
      !payload.recipient.endsWith('@example.invalid') ||
      (payload.recipient === 'retry@example.invalid' && job.attempts === 1)
    )
      throw Error();
    return new Promise((resolve, reject) =>
      process.send({ type: 'isolated-invite', ...payload }, (err) => (err ? reject(Error()) : resolve()))
    );
  }
  const endpoint = new URL(process.env.DELIVERY_ENDPOINT);
  if (
    process.env.COMMERCIAL_TEST_IPC ||
    process.env.DELIVERY_ENABLED !== 'true' ||
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    !process.env.DELIVERY_BEARER
  )
    throw Error();
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + process.env.DELIVERY_BEARER,
      'Idempotency-Key': job.id,
    },
    body: JSON.stringify(payload),
  });
  await response.body?.cancel();
  if (!response.ok) throw Error();
}

// One atomic claim. No database transaction remains open across transport I/O.
export async function dispatch(db) {
  const lease = randomUUID();
  const [job] = await db.$queryRaw`UPDATE "DeliveryJob" SET state='SENDING', lease=${lease},
    attempts=attempts+1,"nextAt"=clock_timestamp()+interval '60 seconds'
    WHERE id=(SELECT id FROM "DeliveryJob" WHERE state IN ('QUEUED','SENDING') AND "nextAt"<=now()
    AND attempts<8 AND "expiresAt">now() ORDER BY "nextAt",id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`;
  if (!job) return false;
  const where = { id: job.id, lease };
  const finish = (state) => db.deliveryJob.updateMany({ where, data: { state, lease: null, ciphertext: null } });
  try {
    const table = ['QUOTE', 'OWNER'].includes(job.purpose) ? db.commercialInvite : db.securityTicket;
    const ticket = await table.findUnique({
      where: { digest: job.digest },
      select: {
        digest: true,
        purpose: true,
        recipient: true,
        usedAt: true,
        revokedAt: true,
        expiresAt: true,
      },
    });
    if (!ticket || ticket.purpose !== job.purpose || ticket.usedAt || ticket.revokedAt) {
      await finish('CANCELLED');
      return true;
    }
    const code = privateDecrypt(
      { key: process.env.DELIVERY_PRIVATE_KEY, oaepHash: 'sha256', oaepLabel: label(ticket) },
      Buffer.from(job.ciphertext, 'base64')
    ).toString();
    if (createHash('sha256').update(code).digest('hex') !== ticket.digest) throw Error();
    const live = await db.$queryRaw`SELECT id FROM "DeliveryJob" WHERE lease=${lease} AND id=${job.id}
      AND "expiresAt">clock_timestamp() AND "nextAt">clock_timestamp()`;
    if (!live.length || ticket.expiresAt.getTime() <= Date.now()) {
      await finish('EXPIRED');
      return true;
    }
    await send(
      { purpose: job.purpose, recipient: ticket.recipient, code, expiresAt: ticket.expiresAt.toISOString() },
      job
    );
    await finish('SENT');
  } catch {
    const delay = Math.min(300, 15 * 2 ** Math.min(job.attempts - 1, 5));
    await db.$executeRaw`UPDATE "DeliveryJob" SET lease=NULL,
      state=CASE WHEN attempts>=5 OR now()+${delay}*interval '1 second'>="expiresAt" THEN 'FAILED' ELSE 'QUEUED' END,
      "nextAt"=now()+${delay}*interval '1 second' WHERE id=${job.id} AND lease=${lease}`;
  }
  return true;
}

export async function drain(db) {
  await db.$executeRaw`UPDATE "DeliveryJob" SET state='FAILED',lease=NULL
    WHERE state='SENDING' AND attempts>=8 AND "nextAt"<=now()`;
  await db.$executeRaw`UPDATE "DeliveryJob" SET state='EXPIRED',ciphertext=NULL,lease=NULL WHERE id IN
    (SELECT id FROM "DeliveryJob" WHERE ciphertext IS NOT NULL AND "expiresAt"<=now() LIMIT 500 FOR UPDATE SKIP LOCKED)`;
  await db.$executeRaw`DELETE FROM "RequestLimit" WHERE key IN (SELECT key FROM "RequestLimit" WHERE "expiresAt"<now() LIMIT 500)`;
  await db.$executeRaw`DELETE FROM "CommercialSession" WHERE digest IN
    (SELECT digest FROM "CommercialSession" WHERE "expiresAt"<now()-interval '1 day' LIMIT 500)`;
  await db.$executeRaw`DELETE FROM "SecurityTicket" WHERE id IN
    (SELECT id FROM "SecurityTicket" WHERE "expiresAt"<now() LIMIT 500)`;
  await db.$executeRaw`DELETE FROM "CommercialInvite" WHERE id IN
    (SELECT id FROM "CommercialInvite" WHERE "expiresAt"<now()-interval '30 days' LIMIT 500)`;
  await db.$executeRaw`DELETE FROM "DeliveryJob" WHERE id IN
    (SELECT id FROM "DeliveryJob" WHERE "expiresAt"<now()-interval '30 days' LIMIT 500)`;
  let count = 0;
  while (count < 25 && (await dispatch(db))) count++;
  return count;
}
export async function flushSynthetic(db) {
  if (isolated()) await drain(db);
}
