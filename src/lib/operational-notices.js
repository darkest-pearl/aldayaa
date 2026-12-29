import { createHmac, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { effectiveModules } from './effective.js';
import { publicRestaurant } from './tenant-policy.js';
import { invalid } from './module-policy.js';

export const templates = {
  RECEIVED: ['Order received', 'تم استلام الطلب'],
  ACCEPTED: ['Order confirmed', 'تم تأكيد الطلب'],
  READY: ['Order ready', 'الطلب جاهز'],
  ORDER_CANCELLED: ['Order cancelled', 'تم إلغاء الطلب'],
  CONFIRMED: ['Reservation confirmed', 'تم تأكيد الحجز'],
  REMINDER: ['Your reservation is coming up', 'تذكير بموعد حجزك'],
  CHANGED: ['Reservation changed', 'تم تعديل الحجز'],
  CANCELLED: ['Reservation cancelled', 'تم إلغاء الحجز'],
};
export const preference = z.strictObject({
  channel: z.enum(['LOCAL', 'EMAIL', 'SMS', 'WHATSAPP']),
  recipient: z.string().trim().max(254).optional(),
  locale: z.enum(['en', 'ar']),
  enabled: z.boolean(),
  purpose: z.enum(['TRANSACTIONAL', 'MARKETING']),
});
const version = () => process.env.NOTIFICATION_KEY_VERSION || 'v1';
function secret(v) {
  if (v === 'legacy') return process.env.NOTIFICATION_LEGACY_KEY;
  const key =
    v === version()
      ? process.env.NOTIFICATION_IDENTITY_KEY
      : v === process.env.NOTIFICATION_PREVIOUS_VERSION
        ? process.env.NOTIFICATION_PREVIOUS_KEY
        : null;
  return key?.length >= 32 && key !== process.env.RATE_LIMIT_SECRET ? key : null;
}
const hash = (key, body) => createHmac('sha256', key).update(JSON.stringify(body)).digest('hex');
const resource = (row, order) => ({
  restaurantId: row.restaurantId,
  orderId: order ? row.id : null,
  reservationId: order ? null : row.id,
});
const latest = (db, row, order) =>
  db.noticeConsent.findFirst({
    where: { ...resource(row, order), purpose: 'TRANSACTIONAL' },
    orderBy: { sequence: 'desc' },
  });
function binding(row, c, digest) {
  const key = secret(c.keyVersion);
  if (!key) return null;
  if (c.keyVersion === 'legacy') return hash(key, ['service', row.restaurantId, row.id, row.phone]);
  return (
    digest +
    '.' +
    hash(key, ['notification', row.restaurantId, row.id, row.phone, c.channel, c.purpose, c.locale, digest])
  );
}
export async function recordConsent(tx, row, order, choice) {
  const c = preference.parse(choice),
    keyVersion = version(),
    key = secret(keyVersion);
  // Withdrawal must remain possible during a key incident. A tombstone needs no address.
  if (c.enabled && (!key || keyVersion === 'legacy'))
    throw Object.assign(Error('Notification configuration unavailable'), { status: 503 });
  const address = c.recipient || row.phone;
  if (c.enabled) {
    const valid =
      c.channel === 'EMAIL'
        ? z.email().safeParse(address).success
        : c.channel === 'LOCAL'
          ? /^\+?[\d ()-]{4,30}$/.test(address) && address.replace(/\D/g, '').length >= 4
          : /^\+[1-9]\d{7,14}$/.test(address);
    if (!valid) invalid('Check recipient');
  }
  const { channel, locale, purpose, enabled } = c;
  const recipientHash = !enabled
    ? 'WITHDRAWN'
    : binding(
        row,
        { ...c, keyVersion },
        hash(key, ['target', row.restaurantId, row.id, channel, enabled ? address : 'withdrawn'])
      );
  return tx.noticeConsent.create({
    data: { ...resource(row, order), channel, locale, purpose, enabled, keyVersion, recipientHash },
  });
}
// Recompute the complete LOCAL binding against the current source. Use a
// tenant-specific token solely to enforce a cooldown across duplicate targets.
export function marketingTarget(row, c) {
  const key = secret(c.keyVersion);
  if (
    !key ||
    c.keyVersion !== version() ||
    c.keyVersion === 'legacy' ||
    !c.enabled ||
    c.channel !== 'LOCAL' ||
    c.purpose !== 'MARKETING' ||
    c.orderId !== row.id ||
    c.restaurantId !== row.restaurantId
  )
    return null;
  const target = hash(key, ['target', row.restaurantId, row.id, 'LOCAL', row.phone]);
  if (binding(row, c, target) !== c.recipientHash) return null;
  return hash(key, ['simulation-cooldown', row.restaurantId, row.phone.replace(/[^0-9]/g, '')]);
}
export async function initialConsent(tx, row, order, input) {
  if (order ? !row.notifyWhenReady : !row.consent) return;
  const choice = input.preference || {
    channel: 'LOCAL',
    locale: row.locale,
    enabled: true,
    purpose: 'TRANSACTIONAL',
  };
  if (choice.purpose !== 'TRANSACTIONAL') invalid('Transactional only');
  await recordConsent(tx, row, order, choice);
}
export async function enqueueNotice(tx, row, event) {
  const order = ['RECEIVED', 'ACCEPTED', 'READY', 'ORDER_CANCELLED'].includes(event);
  if (order && row.orderSource !== 'CUSTOMER') return;
  const consent = await latest(tx, row, order);
  if (!consent?.enabled) return;
  const { recipientHash, keyVersion, channel, locale } = consent;
  const now = Date.now(),
    when = event === 'REMINDER' ? Math.max(now, +row.date - 3600000) : now;
  const expiry = !order && event !== 'CANCELLED' ? Math.min(+row.date, when + 86400000) : now + 86400000;
  await tx.operationalNotice.createMany({
    skipDuplicates: true,
    data: [
      {
        ...resource(row, order),
        event,
        eventKey: [event, row.id, row.version].join('/'),
        recipientHash,
        keyVersion,
        channel,
        locale,
        consentId: consent.id,
        nextAttempt: new Date(when),
        expiresAt: new Date(expiry),
      },
    ],
  });
}
export const policyFor = async (db, restaurantId) =>
  (await db.restaurantSettings.findUnique({ where: { restaurantId }, select: { noticePolicy: true } }))
    ?.noticePolicy || {};
const disabled = Object.freeze({ send: async () => 'DISABLED', lookup: async () => 'UNKNOWN' });
// No network transport, credentials, address or arbitrary message input.
export const adapters = Object.freeze({
  EMAIL: disabled,
  SMS: disabled,
  WHATSAPP: disabled,
  LOCAL: Object.freeze({
    // Recording synthetic success is the fenced acknowledgement itself.
    // A lost lease without that record is safe to retry.
    send: async () => 'SIMULATED',
    lookup: async () => 'ABSENT',
  }),
});
async function eligibility(db, n) {
  const { restaurantId } = n,
    order = !!n.orderId;
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: { id: true, slug: true, status: true },
  });
  if (
    !publicRestaurant(restaurant) ||
    !(await effectiveModules(db, restaurantId)).has(order ? 'ONLINE_ORDERING' : 'RESERVATIONS')
  )
    return 'ACCESS';
  const policy = await policyFor(db, restaurantId);
  if (policy.disabled?.includes(n.event) || policy.muted?.includes(n.channel)) return 'MUTED';
  if (!Object.hasOwn(templates, n.event) || !Object.hasOwn(adapters, n.channel)) return 'CONFIG';
  if ((n.expiresAt?.getTime() ?? +n.createdAt + 86400000) <= Date.now()) return 'EXPIRED';
  const row = await (order ? db.order : db.reservation).findFirst({
    where: { restaurantId, id: n.orderId || n.reservationId },
    select: {
      id: true,
      restaurantId: true,
      status: true,
      phone: true,
      ...(order ? { orderSource: true, notifyWhenReady: true } : { date: true, consent: true, version: true }),
    },
  });
  if (!row || !row.phone || (order && row.orderSource !== 'CUSTOMER')) return 'RESOURCE';
  const cancel = ['CANCELLED', 'ORDER_CANCELLED'].includes(n.event);
  if (
    (row.status === 'CANCELLED') !== cancel ||
    (order && n.event === 'READY' && row.status !== 'READY') ||
    (!order && ((!cancel && +row.date <= Date.now()) || n.eventKey.split('/').at(-1) !== String(row.version)))
  )
    return 'OBSOLETE';
  const c = await latest(db, row, order);
  if (
    n.consentId
      ? !c?.enabled ||
        c.id !== n.consentId ||
        c.channel !== n.channel ||
        c.recipientHash !== n.recipientHash ||
        c.locale !== n.locale ||
        c.keyVersion !== n.keyVersion
      : c || !(order ? row.notifyWhenReady : row.consent)
  )
    return 'CONSENT';
  const expected = binding(row, c || n, n.recipientHash.split('.')[0]);
  if (!expected) return 'KEY';
  if (expected !== n.recipientHash) return 'CHANGED';
  return null;
}
async function bounded(call) {
  let timer;
  try {
    return await Promise.race([
      call(),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve('UNKNOWN'), 2000);
      }),
    ]);
  } catch {
    return 'UNKNOWN';
  } finally {
    clearTimeout(timer);
  }
}
export async function simulateNotices(db, restaurantId, local = adapters.LOCAL) {
  const counts = { SIMULATED: 0, SUPPRESSED: 0, PENDING: 0, FAILED: 0, UNCERTAIN: 0, DELIVERED: 0 };
  for (let i = 0; i < 25; i++) {
    const lease = randomUUID();
    const [n] = await db.$queryRaw`WITH candidate AS (
 SELECT id,state FROM "OperationalNotice" WHERE "restaurantId"=${restaurantId}
 AND ((state IN ('PENDING','UNCERTAIN') AND "nextAttempt"<=now()) OR (state='SENDING' AND "leaseUntil"<=now()))
 ORDER BY "nextAttempt",id LIMIT 1 FOR UPDATE SKIP LOCKED)
 UPDATE "OperationalNotice" n SET state='SENDING',lease=${lease},"leaseUntil"=now()+interval '30 seconds',attempts=attempts+1
 FROM candidate c WHERE c.id=n.id RETURNING n.*,c.state AS previous`;
    if (!n) break;
    const adapter = n.channel === 'LOCAL' ? local : adapters[n.channel] || disabled;
    let status = 'UNKNOWN',
      reason = null;
    if (n.previous !== 'PENDING') {
      status = await bounded(() => adapter.lookup(n.id));
      if (status === 'ABSENT') status = 'RETRY';
    } else {
      reason = await eligibility(db, n);
      if (
        !reason &&
        (await db.operationalNotice.findFirst({
          where: { restaurantId, id: n.id, lease, leaseUntil: { gt: new Date(Date.now() + 3000) } },
          select: { id: true },
        }))
      ) {
        status = await bounded(() =>
          adapter.send({
            idempotencyKey: n.id,
            locale: n.locale,
            template: n.event,
            text: templates[n.event][n.locale === 'ar' ? 1 : 0],
          })
        );
      }
    }
    let state = 'FAILED',
      lastCode = reason;
    if (reason) {
      if (!['CONFIG', 'KEY'].includes(reason)) state = 'SUPPRESSED';
    } else if (
      (status === 'SIMULATED' && n.channel === 'LOCAL') ||
      (status === 'DELIVERED' && n.channel !== 'LOCAL')
    ) {
      state = status;
    } else if (status === 'DISABLED') {
      lastCode = 'DISABLED';
    } else {
      const safe = status === 'RETRY';
      lastCode = safe ? 'RETRY' : 'UNKNOWN';
      if (n.attempts < 4) state = safe ? 'PENDING' : 'UNCERTAIN';
    }
    const now = new Date();
    const ack = await db.operationalNotice.updateMany({
      where: { id: n.id, restaurantId, lease, state: 'SENDING' },
      data: {
        state,
        lastCode,
        lease: null,
        leaseUntil: null,
        nextAttempt: new Date(Date.now() + 60000 * 2 ** Math.min(6, n.attempts)),
        finishedAt: ['PENDING', 'UNCERTAIN'].includes(state) ? null : now,
        deliveredAt: ['DELIVERED', 'SIMULATED'].includes(state) ? now : null,
      },
    });
    counts[state] += ack.count;
  }
  return counts;
}
