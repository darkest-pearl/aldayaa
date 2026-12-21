import { createHmac } from 'node:crypto';
import { publicModules } from './entitlements';

const templates = {
  RECEIVED: ['Order received', 'تم استلام الطلب'],
  ACCEPTED: ['Order confirmed', 'تم تأكيد الطلب'],
  READY: ['Order ready', 'الطلب جاهز'],
  CONFIRMED: ['Reservation confirmed', 'تم تأكيد الحجز'],
  CHANGED: ['Reservation changed', 'تم تعديل الحجز'],
  CANCELLED: ['Reservation cancelled', 'تم إلغاء الحجز'],
};
function recipient(row, isOrder) {
  if (!row?.phone?.trim() || !(isOrder ? row.orderSource === 'CUSTOMER' && row.notifyWhenReady : row.consent))
    return null;
  return createHmac('sha256', process.env.RATE_LIMIT_SECRET)
    .update(JSON.stringify(['service', row.restaurantId, row.id, row.phone]))
    .digest('hex');
}
// Only called inside the authorized source transaction. Never retain the destination here.
export async function enqueueNotice(tx, row, event) {
  const order = ['RECEIVED', 'ACCEPTED', 'READY'].includes(event);
  const recipientHash = recipient(row, order);
  if (!recipientHash) return;
  await tx.operationalNotice.createMany({
    skipDuplicates: true,
    data: [
      {
        restaurantId: row.restaurantId,
        event,
        eventKey: [event, row.id, row.version].join('/'),
        recipientHash,
        locale: row.locale,
        ...(order ? { orderId: row.id } : { reservationId: row.id }),
      },
    ],
  });
}

export async function simulateNotices(tx, restaurantId) {
  const modules = await publicModules(restaurantId, tx, true);
  const rows = await tx.$queryRaw`SELECT * FROM "OperationalNotice" WHERE "restaurantId"=${restaurantId}
 AND state='PENDING' AND "nextAttempt"<=now() ORDER BY "nextAttempt" LIMIT 25 FOR UPDATE SKIP LOCKED`;
  const counts = { SIMULATED: 0, SUPPRESSED: 0, PENDING: 0, FAILED: 0 };
  for (const n of rows) {
    const order = !!n.orderId;
    const row = await (order ? tx.order : tx.reservation).findFirst({
      where: { restaurantId, id: n.orderId || n.reservationId },
    });
    let state = 'SUPPRESSED';
    if (
      modules.has(order ? 'ONLINE_ORDERING' : 'RESERVATIONS') &&
      recipient(row, order) === n.recipientHash &&
      !(row.status === 'CANCELLED' && n.event !== 'CANCELLED')
    ) {
      const template = templates[n.event]?.[n.locale === 'ar' ? 1 : 0];
      state = template ? 'SIMULATED' : n.attempts >= 2 ? 'FAILED' : 'PENDING';
    }
    await tx.operationalNotice.update({
      where: { id: n.id, restaurantId },
      data: { state, attempts: { increment: 1 }, nextAttempt: new Date(Date.now() + 60000 * 2 ** n.attempts) },
    });
    counts[state]++;
  }
  return counts;
}
