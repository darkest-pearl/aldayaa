import { normalizeWorkingHoursByDay } from './restaurant-settings';
import { initialConsent, enqueueNotice } from './operational-notices';
import { z } from 'zod';
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const policy = z.strictObject({
  timeZone: z
    .string()
    .max(64)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: zone });
        return !/^[+-]/.test(zone);
      } catch {
        return false;
      }
    }),
  bookingMinutes: z.number().int().min(10).max(480),
  bookingLead: z.number().int().min(0).max(43200),
  bookingCapacity: z.number().int().min(1).max(1000),
  bookingBlocks: z
    .array(
      z
        .strictObject({ date: z.iso.date(), start: clock, end: z.union([clock, z.literal('24:00')]) })
        .refine((b) => b.start < b.end)
    )
    .max(100),
});
function reject(message) {
  throw Object.assign(Error(message), { status: 409 });
}
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
// Resolve only unambiguous wall times, including half-hour offsets.
function instant(date, time, timeZone, duration) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const wall = (ms) => {
    const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
    return Date.parse(p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':00Z');
  };
  const target = Date.parse(date + 'T' + time + ':00Z');
  const offsets = new Set(
    [-1, 0, 1].map((day) => {
      const ms = target + day * 86400000;
      return wall(ms) - ms;
    })
  );
  const valid = [...offsets].map((offset) => target - offset).filter((t) => wall(t) === target);
  if (valid.length !== 1 || wall(valid[0] + duration) !== target + duration)
    reject('Choose another time near the clock change');
  return new Date(valid[0]);
}
export async function reserve(tx, restaurantId, input, reference) {
  await tx.$queryRaw`SELECT id FROM "RestaurantSettings" WHERE "restaurantId"=${restaurantId} FOR UPDATE`;
  const s = await tx.restaurantSettings.findUniqueOrThrow({ where: { restaurantId } });
  const day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][
    new Date(input.date).getUTCDay()
  ];
  const hours =
    normalizeWorkingHoursByDay(s.workingHoursByDay, s.openingTime, s.closingTime).find((d) => d.day === day) || s;
  const start = minutes(input.time),
    end = start + s.bookingMinutes;
  if (
    hours.closed ||
    !(minutes(hours.openingTime) <= start && end <= minutes(hours.closingTime)) ||
    s.bookingBlocks.some((b) => b.date === input.date && start < minutes(b.end) && end > minutes(b.start))
  )
    reject('Outside booking hours');
  const duration = s.bookingMinutes * 60000;
  const date = instant(input.date, input.time, s.timeZone, duration);
  if (date.getTime() < Date.now() + 60000 * s.bookingLead) reject('Choose a later booking');
  const [capacity] = await tx.$queryRaw`WITH overlapping AS (
 SELECT greatest(date,${date}::timestamp) AS a,date+"durationMinutes"*interval '1 minute' AS b,guests
 FROM "Reservation" WHERE "restaurantId"=${restaurantId} AND status IN ('PENDING','CONFIRMED')
 AND date>=${date}::timestamp-interval '8 hours' AND date<${new Date(+date + duration)}::timestamp
 AND date+"durationMinutes"*interval '1 minute'>${date}::timestamp
 ), changes AS (SELECT a AS t,guests AS delta FROM overlapping UNION ALL SELECT b,-guests FROM overlapping),
 running AS (SELECT sum(delta) OVER (ORDER BY t) AS seats FROM changes)
 SELECT coalesce(max(seats),0)::int AS peak FROM running`;
  if (capacity.peak + input.guests > s.bookingCapacity) reject('Booking capacity reached');
  const { name, phone, guests, specialRequests, email, time, consent, locale } = input;
  const reservation = await tx.reservation.create({
    data: {
      restaurantId,
      reference,
      name,
      phone,
      guests,
      specialRequests,
      email,
      time,
      consent,
      locale,
      date,
      bookingZone: s.timeZone,
      durationMinutes: s.bookingMinutes,
    },
  });
  await initialConsent(tx, reservation, false, input);
  return reservation;
}
export async function changeBooking(tx, restaurantId, id, status, expected) {
  const row = await tx.reservation.findFirstOrThrow({ where: { restaurantId, id } });
  if (expected && row.status !== expected) reject('Booking changed');
  if (row.status === status) return row;
  if (!['CONFIRMED', 'PENDING'].includes(row.status)) reject('Closed reservation');
  const updated = await tx.reservation.update({
    where: { id, restaurantId, version: row.version },
    data: { status, version: { increment: 1 } },
  });
  await enqueueNotice(tx, updated, ['CONFIRMED', 'CANCELLED'].includes(status) ? status : 'CHANGED');
  if (status === 'CONFIRMED') await enqueueNotice(tx, updated, 'REMINDER');
  return updated;
}
