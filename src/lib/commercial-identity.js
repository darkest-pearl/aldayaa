import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { blocked } from './module-policy';
import { getAdminFromRequest } from './auth';

export const secret = () => randomBytes(32).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');
export const customerCookie = '__Host-commercial';

export async function authorizeAdmin(tx, request, id) {
  await tx.$queryRaw`SELECT id FROM "AdminUser" WHERE id=${id} FOR SHARE`;
  const current = await getAdminFromRequest(request, tx);
  if (current?.id !== id || current.role !== 'ADMIN') throw blocked();
}

export async function databaseTime(tx) {
  const [row] = await tx.$queryRaw`SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS instant`;
  return new Date(Number(row.instant));
}

export function record(tx, actorId, subject, action, detail = {}, restaurantId = null) {
  return tx.commercialAudit.create({ data: { actorId, subject, action, detail, restaurantId } });
}

// The test runner is the only delivery adapter. No HTTP, URL, filesystem or log transport.
export function deliveryReady(recipient) {
  return process.env.COMMERCIAL_TEST_IPC === 'isolated' && typeof process.send === 'function' &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.APP_ORIGIN || '') &&
    /^postgresql:\/\/runner_[a-f0-9]{32}@127\.0\.0\.1:\d+\/postgres$/.test(process.env.DATABASE_URL || '') &&
    /^[^@]+@example\.invalid$/.test(recipient);
}

export async function invite(tx, { purpose, revisionId = null, restaurantId = null, recipient, actorId, subject }) {
  if (!deliveryReady(recipient)) throw Object.assign(new Error('Secure delivery unavailable'), { code: 'NO_DELIVERY' });
  const now = await databaseTime(tx);
  const code = secret();
  const scope = { purpose, revisionId, restaurantId };
  await tx.commercialInvite.updateMany({ where: { ...scope, revokedAt: null, usedAt: null }, data: { revokedAt: now } });
  if (purpose === 'QUOTE') await tx.commercialSession.updateMany({ where: { revisionId, revokedAt: null }, data: { revokedAt: now } });
  const invitation = await tx.commercialInvite.create({ data: { ...scope, recipient, digest: digest(code),
    expiresAt: new Date(now.getTime() + 15 * 60000) } });
  await record(tx, actorId, subject, purpose + '_INVITED', { invitationId: invitation.id, revisionId }, restaurantId);
  // A failed transaction invalidates the code. Never return it to an administrator.
  await new Promise((resolve, reject) => process.send({ type: 'isolated-invite', recipient, purpose, code },
    error => error ? reject(new Error('Delivery failed')) : resolve()));
}

export async function invalidate(tx, revisionId, now) {
  await tx.commercialInvite.updateMany({ where: { revisionId, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
  await tx.commercialSession.updateMany({ where: { revisionId, revokedAt: null }, data: { revokedAt: now } });
}

export async function lockLead(tx, id) {
  await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
  const [lead] = await tx.$queryRaw`SELECT * FROM "GatewayLead" WHERE id=${id} FOR UPDATE`;
  if (!lead) throw blocked();
  return lead;
}

export async function currentQuote(tx, leadId) {
  const quote = await tx.quotation.findUnique({ where: { leadId } });
  if (!quote) return null;
  const revision = await tx.quoteRevision.findUniqueOrThrow({
    where: { quotationId_number: { quotationId: quote.id, number: quote.number } },
  });
  return { ...quote, revision };
}

export async function setState(tx, quote, state, commercialStage, actorId, now) {
  const changed = await tx.quotation.updateMany({ where: { id: quote.id, number: quote.number, state: quote.state },
    data: { state, ...(state === 'ISSUED' ? { issuedAt: now } : {}) } });
  if (!changed.count) throw blocked();
  await tx.gatewayLead.update({ where: { id: quote.leadId }, data: { commercialStage } });
  await record(tx, actorId, quote.leadId, state, { revisionId: quote.revision.id, previous: quote.state, at: now.toISOString() });
}
