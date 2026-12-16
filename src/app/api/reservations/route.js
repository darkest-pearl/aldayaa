import { demoWrite } from '../../../lib/demo-write';
import { demoDenied } from '../../../lib/entitlements';
import { renderModules, publicWrite } from '../../../lib/entitlements';
import { demoAcceptsPublicRequests } from '../../../lib/restaurants';
import { publicRestaurant } from '../../../lib/tenant-policy';
import { FEATURE_KEYS, isFeatureEnabled } from '../../../lib/features';
import { getRestaurantProfile } from '../../../lib/restaurant-profile';
import { checkOrigin, readBody } from '../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../lib/prisma';
import { requireAdmin } from '../../../lib/auth';
import { generateReservationReference } from "../../../lib/reference";
import { DAYS_OF_WEEK, getRestaurantSettings, normalizeWorkingHoursByDay } from '../../../lib/restaurant-settings';
import { handleApiError, success, failure } from '../../../lib/api-response';
import { DEMO_RESTAURANT_SLUG, withDemoRestaurantData, withDemoRestaurantWhere } from '../../../lib/restaurants';

const createSchema = z.object({
  name: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(4).max(60),
  email: z.string().email().max(254).optional().nullable(),
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  guests: z.number().int().min(1).max(1000),
  specialRequests: z.string().max(1200).optional().nullable(),
  restaurantSlug: z.string().trim().min(1).max(160).optional().nullable(),
});

const RESERVATION_STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLED', 'NO_SHOW'];
const updateSchema = z.object({ id: z.string().min(3), status: z.enum(RESERVATION_STATUSES) });
const deleteSchema = z.object({ id: z.string().min(3) });
const RESTAURANT_TIME_ZONE = 'Asia/Dubai';

function timeToMinutes(time) {
  const [hours, minutes] = (time || '').split(':').map((v) => Number(v));
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

const DAY_KEYS_BY_INDEX = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function getDayKey(dateString) {
  if (!dateString) return null;
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const dayIndex = date.getUTCDay();
  return DAY_KEYS_BY_INDEX[dayIndex] || null;
}

function formatDateOnly(dateValue) {
  if (!dateValue) return null;
  if (typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    return dateValue;
  }

  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: RESTAURANT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const getPart = (type) => parts.find((part) => part.type === type)?.value;
  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');

  return year && month && day ? `${year}-${month}-${day}` : null;
}

function serializeReservation(reservation) {
  return {
    ...reservation,
    date: formatDateOnly(reservation.date),
    createdAt: reservation.createdAt?.toISOString?.(),
  };
}

function normalizeReservationRestaurantSlug(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

async function resolveReservationCreationContext(restaurantSlug) {
  const normalizedSlug = normalizeReservationRestaurantSlug(restaurantSlug);

  if (!normalizedSlug || normalizedSlug === DEMO_RESTAURANT_SLUG) {
    if (!await demoAcceptsPublicRequests('RESERVATIONS')) return { error: failure('Restaurant unavailable', 404) };
    return {
      isDemoRestaurant: true,
      restaurantId: DEMO_RESTAURANT_SLUG,
      profile: await getRestaurantProfile({ fallbackOnError: false }),
      settings: await getRestaurantSettings(),
    };
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { slug: normalizedSlug },
    select: { id: true, slug: true, status: true },
  });

  if (!publicRestaurant(restaurant)) {
    return {
      error: failure('Restaurant is not available for reservations', 404),
    };
  }

  if (!(await renderModules(restaurant.id)).has('RESERVATIONS')) {
    return { error: failure('Reservations unavailable', 403) };
  }
  const [profile, settings] = await Promise.all([
    prisma.restaurantProfile.findUnique({
      where: { restaurantId: restaurant.id },
      select: { id: true, enabledFeatures: true },
    }),
    prisma.restaurantSettings.findUnique({
      where: { restaurantId: restaurant.id },
    }),
  ]);

  if (!profile || !settings) {
    return {
      error: failure('Restaurant reservations are not initialized yet', 404),
    };
  }

  return {
    isDemoRestaurant: false,
    restaurantId: restaurant.id,
    profile,
    settings,
  };
}

export async function GET(request) {
  const unavailable = await demoDenied('RESERVATIONS');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const reservations = await prisma.reservation.findMany({
      where: withDemoRestaurantWhere(),
      orderBy: { createdAt: 'desc' },
    });
    return success({ reservations: reservations.map(serializeReservation) });
  } catch (error) {
    console.error('Reservations GET error:');
    return handleApiError(error);
  }
}

export async function POST(request) {
  try {
    const body = await readBody(request, 'reservations');
    if (body instanceof Response) return body;
    const parsed = createSchema.safeParse({
      ...body,
      guests: Number(body.guests),
      email: body.email === "" ? null : body.email,
      restaurantSlug: body.restaurantSlug,
    });

    if (!parsed.success) return failure('Invalid reservation data', 400, { details: parsed.error.flatten() });

    const reservationContext = await resolveReservationCreationContext(parsed.data.restaurantSlug);
    if (reservationContext.error) return reservationContext.error;

    if (!isFeatureEnabled(reservationContext.profile.enabledFeatures, FEATURE_KEYS.RESERVATIONS)) {
      return failure('Reservations are not available', 403);
    }
    const settings = reservationContext.settings;
    const workingHoursByDay = normalizeWorkingHoursByDay(
      settings.workingHoursByDay,
      settings.openingTime,
      settings.closingTime,
    );

    const reservationDayKey = getDayKey(parsed.data.date);
    const daySettings =
      workingHoursByDay.find((entry) => entry.day === reservationDayKey) ||
      workingHoursByDay.find((entry) => entry.day === DAYS_OF_WEEK[0]) ||
      {
        openingTime: settings.openingTime,
        closingTime: settings.closingTime,
        closed: false,
      };

    if (daySettings.closed) {
      return failure('Restaurant is closed on the selected day', 400);
    }

    const reservationMinutes = timeToMinutes(parsed.data.time);
    const openingMinutes = timeToMinutes(daySettings.openingTime ?? settings.openingTime);
    const closingMinutes = timeToMinutes(daySettings.closingTime ?? settings.closingTime);

    if (
      reservationMinutes === null ||
      openingMinutes === null ||
      closingMinutes === null ||
      reservationMinutes < openingMinutes ||
      reservationMinutes > closingMinutes
    ) {
      return failure('Restaurant is closed at this time', 400);
    }

    const reservationDate = new Date(`${parsed.data.date}T${parsed.data.time}:00+04:00`);

    if (Number.isNaN(reservationDate.getTime())) {
      return failure('Invalid reservation date or time', 400);
    }

    const reference = generateReservationReference();

    const reservationData = {
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      date: reservationDate,
      time: parsed.data.time,
      guests: parsed.data.guests,
      specialRequests: parsed.data.specialRequests,
      reference,
    };

    const reservation = await publicWrite(reservationContext.restaurantId, 'RESERVATIONS', (prisma) => prisma.reservation.create({
      data: reservationContext.isDemoRestaurant
        ? withDemoRestaurantData(reservationData)
        : {
            ...reservationData,
            restaurantId: reservationContext.restaurantId,
          },
    }));

    const serializedReservation = serializeReservation(reservation);

    return success({ reservation: serializedReservation, reference });
  } catch (error) {
    if (error?.code === 'FORBIDDEN') return failure('Restaurant unavailable', 403);
    console.error('Reservations POST error:');
    return failure('Unable to create reservation', 500);
  }
}

export async function PUT(request) {
  const unavailable = await demoDenied('RESERVATIONS');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return failure('Invalid reservation update', 400, { details: parsed.error.flatten() });

    const existing = await prisma.reservation.findFirst({
      where: withDemoRestaurantWhere({ id: parsed.data.id }),
      select: { id: true },
    });
    if (!existing) return failure('Reservation not found', 404);

    const reservation = await demoWrite(request, 'RESERVATIONS', (prisma) => prisma.reservation.update({
      where: { id: parsed.data.id, ...withDemoRestaurantWhere() },
      data: withDemoRestaurantData({ status: parsed.data.status }),
    }));
    return success({ reservation: serializeReservation(reservation) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request) {
  const unavailable = await demoDenied('RESERVATIONS');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) return failure('Invalid reservation id', 400);
    const deleted = await demoWrite(request, 'RESERVATIONS', (prisma) => prisma.reservation.deleteMany({
      where: withDemoRestaurantWhere({ id: parsed.data.id }),
    }));
    if (deleted.count !== 1) return failure('Reservation not found', 404);
    return success({});
  } catch (error) {
    return handleApiError(error);
  }
}
