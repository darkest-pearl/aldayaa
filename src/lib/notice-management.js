import { z } from 'zod';
import { policyFor, templates } from './operational-notices';
import { blocked } from './module-policy';
import { conflict, evidence } from './ticket-stock';
const channels = ['LOCAL', 'EMAIL', 'SMS', 'WHATSAPP'];
const eventsFor = (m) =>
  Object.keys(templates).filter((e) =>
    m.has(['RECEIVED', 'ACCEPTED', 'READY', 'ORDER_CANCELLED'].includes(e) ? 'ONLINE_ORDERING' : 'RESERVATIONS')
  );
const safe = ['RETRY', 'KEY'];
export async function noticeBoard(tx, staff, m, section, skip) {
  const { restaurantId } = staff;
  if (section === 'BULLETIN') {
    const { bulletin } = await tx.restaurantSettings.findUniqueOrThrow({
      where: { restaurantId },
      select: { bulletin: true },
    });
    return {
      announcement: m.has('ANNOUNCEMENTS'),
      contact: m.has('CONTACT_WHATSAPP'),
      copy: m.has('ANNOUNCEMENTS') ? { en: bulletin.en, ar: bulletin.ar } : null,
      phone: m.has('CONTACT_WHATSAPP') ? bulletin.phone : null,
    };
  }
  const events = eventsFor(m),
    where = { restaurantId, event: { in: events } };
  const policy = await policyFor(tx, restaurantId);
  const jobs = await tx.operationalNotice.findMany({
    where,
    select: {
      id: true,
      event: true,
      locale: true,
      channel: true,
      state: true,
      createdAt: true,
      nextAttempt: true,
      finishedAt: true,
      deliveredAt: true,
      attempts: true,
      lastCode: true,
      expiresAt: true,
    },
    skip,
    take: 26,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
  for (const j of jobs)
    j.retry =
      j.state === 'FAILED' &&
      safe.includes(j.lastCode) &&
      (!j.expiresAt || +j.expiresAt > Date.now()) &&
      j.attempts < 8;
  const stats = await tx.operationalNotice.groupBy({ by: ['state', 'channel'], where, _count: true });
  return {
    jobs: jobs.slice(0, 25),
    more: jobs.length > 25,
    stats,
    channels,
    muted: policy.muted || [],
    disabled: events.filter((e) => policy.disabled?.includes(e)),
    templates: Object.fromEntries(events.map((e) => [e, templates[e]])),
  };
}
export async function noticeAction(tx, staff, m, section, input) {
  const { restaurantId } = staff,
    where = { restaurantId };
  if (section === 'NOTICES' && input.op === 'RETRY') {
    const id = z.string().min(1).max(100).parse(input.id);
    const changed = await tx.operationalNotice.updateMany({
      where: {
        restaurantId,
        id,
        event: { in: eventsFor(m) },
        state: 'FAILED',
        lastCode: { in: safe },
        attempts: { lt: 8 },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      data: { state: 'PENDING', nextAttempt: new Date(), finishedAt: null, lastCode: null },
    });
    if (!changed.count) conflict('Unsafe retry');
    await evidence(tx, staff, 'NOTICE_RETRY', { subject: id });
    return;
  }
  await tx.$queryRaw`SELECT "restaurantId" FROM "RestaurantSettings" WHERE "restaurantId"=${restaurantId} FOR UPDATE`;
  if (section === 'BULLETIN') {
    const { bulletin } = await tx.restaurantSettings.findUniqueOrThrow({ where, select: { bulletin: true } });
    const b = z
      .strictObject({
        en: z.string().trim().max(240).optional(),
        ar: z.string().trim().max(240).optional(),
        phone: z
          .string()
          .regex(/^(\+[1-9]\d{7,14})?$/)
          .optional(),
      })
      .parse(input);
    if (
      ((b.en !== undefined || b.ar !== undefined) && !m.has('ANNOUNCEMENTS')) ||
      (b.phone !== undefined && !m.has('CONTACT_WHATSAPP'))
    )
      throw blocked();
    await tx.restaurantSettings.update({ where, data: { bulletin: { ...bulletin, ...b } } });
  } else {
    const policy = await policyFor(tx, restaurantId),
      events = eventsFor(m);
    const b = z
      .strictObject({ muted: z.array(z.enum(channels)).max(4), disabled: z.array(z.enum(events)).max(8) })
      .parse(input);
    await tx.restaurantSettings.update({
      where,
      data: {
        noticePolicy: {
          ...b,
          disabled: [...(policy.disabled || []).filter((e) => !events.includes(e)), ...b.disabled],
        },
      },
    });
  }
  await evidence(tx, staff, section);
}
