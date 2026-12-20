import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { databaseTime, digest, secret, record, lockLead, currentQuote, invite } from './commercial-identity';
import { blocked } from './module-policy';
import { enqueue } from './delivery';
import { challenge, staffBinding, newSeed, seal, step, unseal } from './mfa';
import { hashPassword } from './auth';
import { prisma } from './prisma';

export async function issueTicket(tx, data) {
  const now = await databaseTime(tx);
  const { purpose, recipient, accountId = null, sponsor } = data;
  await tx.securityTicket.updateMany({
    where: {
      restaurantId: data.restaurantId || null,
      purpose,
      recipient,
      accountId,
      usedAt: null,
      revokedAt: null,
    },
    data: { revokedAt: now, pendingCipher: null },
  });
  const code = secret();
  const ticket = await tx.securityTicket.create({
    data: { ...data, digest: digest(code), expiresAt: new Date(+now + 900000) },
  });
  await enqueue(tx, ticket, code, accountId || ticket.id);
  await record(tx, sponsor || 'self-service', accountId || ticket.id, purpose + '_REQUESTED', {
    ticketId: ticket.id,
    groups: data.groups || [],
  });
  return { queued: true };
}

export async function discover(tx, { purpose, email, reference }) {
  await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
  if (purpose === 'QUOTE') {
    const root = await tx.quotation.findUnique({ where: { reference } });
    if (!root) return;
    await lockLead(tx, root.leadId);
    const quote = await currentQuote(tx, root.leadId);
    if (
      quote.revision.recipient !== email ||
      !['ISSUED', 'ACCEPTED'].includes(quote.state) ||
      (quote.state === 'ISSUED' && quote.revision.expiresAt <= (await databaseTime(tx)))
    )
      return;
    if (!quote.recoveryEnabled) return;
    return invite(tx, {
      purpose,
      revisionId: quote.revision.id,
      recipient: email,
      subject: root.leadId,
      actorId: 'self-service',
      recovery: true,
      deadline: quote.state === 'ISSUED' ? quote.revision.expiresAt : null,
    });
  }
  const staff = purpose === 'STAFF' || purpose === 'STAFF_ENROLL';
  const model = staff ? tx.restaurantUser : tx.adminUser;
  const users = await model.findMany({
    where: {
      email: { equals: email, mode: 'insensitive' },
      isActive: true,
      ...(staff ? { restaurant: { slug: reference, status: { in: ['ACTIVE', 'PAUSED'] } } } : {}),
    },
    take: 2,
  });
  if (users.length !== 1) return;
  const [user] = users;
  if (staff) await tx.$queryRaw`SELECT id FROM "RestaurantUser" WHERE id=${user.id} FOR UPDATE`;
  else await tx.$queryRaw`SELECT id FROM "AdminUser" WHERE id=${user.id} FOR UPDATE`;
  if (!(await model.findFirst({ where: { id: user.id, sessionVersion: user.sessionVersion } }))) return;
  return issueTicket(tx, {
    purpose: purpose === 'STAFF_ENROLL' ? 'ENROLL' : purpose,
    recipient: user.email,
    accountId: user.id,
    restaurantId: user.restaurantId || null,
    sessionVersion: user.sessionVersion,
  });
}

export async function redeemSecurity(input) {
  const hash = digest(input.code);
  const preliminary = await prisma.securityTicket.findFirst({
    where: { digest: hash, usedAt: null, revokedAt: null },
  });
  if (!preliminary) throw blocked();
  const { purpose, accountId, recipient, sessionVersion, restaurantId } = preliminary;
  const enrolling = ['OPERATOR', 'ENROLL'].includes(purpose);
  const staff = Boolean(restaurantId);
  if (staff ? !['STAFF', 'ENROLL'].includes(purpose) : purpose === 'STAFF') throw blocked();
  const replacing = purpose === 'ENROLL';
  const begin = input.action === 'begin';
  if (begin && !enrolling) throw blocked();
  const passwordHash = begin || replacing ? null : await hashPassword(input.password);
  if (replacing && !begin) {
    const prior = await (staff ? prisma.restaurantUser : prisma.adminUser).findUnique({ where: { id: accountId } });
    if (
      !prior ||
      prior.sessionVersion !== sessionVersion ||
      !(await bcrypt.compare(input.password, prior.passwordHash))
    )
      throw blocked();
  }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
    if (staff) {
      await tx.$queryRaw`SELECT id FROM "Restaurant" WHERE id=${restaurantId} FOR SHARE`;
      await tx.$queryRaw`SELECT id FROM "RestaurantUser" WHERE id=${accountId} FOR UPDATE`;
    } else if (accountId) await tx.$queryRaw`SELECT id FROM "AdminUser" WHERE id=${accountId} FOR UPDATE`;
    else {
      await tx.$queryRaw`SELECT id FROM "AdminUser" WHERE id=${preliminary.sponsor} FOR SHARE`;
      if (
        !(await tx.adminUser.findFirst({
          where: { id: preliminary.sponsor, isActive: true, groups: { has: 'OWNER' } },
        }))
      )
        throw blocked();
    }
    await tx.$queryRaw`SELECT id FROM "SecurityTicket" WHERE digest=${hash} FOR UPDATE`;
    const now = await databaseTime(tx);
    const ticket = await tx.securityTicket.findFirst({
      where: { digest: hash, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
    });
    if (!ticket) throw blocked();
    const where = { id: ticket.id };
    const model = staff ? tx.restaurantUser : tx.adminUser;
    const user =
      accountId &&
      (await model.findFirst({
        where: {
          id: accountId,
          email: recipient,
          isActive: true,
          sessionVersion,
          ...(staff ? { restaurantId, restaurant: { status: { in: ['ACTIVE', 'PAUSED'] } } } : {}),
        },
      }));
    if (accountId && !user) throw blocked();
    if (begin) {
      if (ticket.pendingCipher) throw blocked();
      const seed = newSeed();
      await tx.securityTicket.update({ where, data: { pendingCipher: seal(seed, 'ticket:' + ticket.id, staff) } });
      return { seed };
    }
    if (user && !(await challenge(tx, user, input.otp, now, staff))) throw blocked();
    const id = accountId || randomUUID();
    const data = replacing ? {} : { passwordHash };
    let codes;
    if (enrolling) {
      if (!ticket.pendingCipher) throw blocked();
      const seed = unseal(ticket.pendingCipher, 'ticket:' + ticket.id, staff);
      const counter = step(seed, input.confirm, now);
      if (counter === null) throw blocked();
      codes = Array.from({ length: 8 }, () => randomBytes(16).toString('hex'));
      Object.assign(data, {
        mfaStep: counter,
        mfaCipher: seal(seed, staff ? staffBinding(user) : id, staff),
        backupHashes: codes.map(digest),
      });
    }
    if (user) await model.update({ where: { id }, data });
    else {
      if (
        purpose !== 'OPERATOR' ||
        (await tx.adminUser.findFirst({ where: { email: { equals: recipient, mode: 'insensitive' } } }))
      )
        throw blocked();
      await tx.adminUser.create({ data: { ...data, id, email: recipient, role: 'ADMIN', groups: ticket.groups } });
    }
    await tx.securityTicket.update({ where, data: { usedAt: now, pendingCipher: null } });
    await tx.securityTicket.updateMany({
      where: { restaurantId, accountId: id, usedAt: null, revokedAt: null },
      data: { revokedAt: now, pendingCipher: null },
    });
    await record(tx, id, id, purpose + '_COMPLETED', { ticketId: ticket.id }, restaurantId);
    return { updated: true, codes };
  });
}
