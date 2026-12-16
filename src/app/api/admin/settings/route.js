import { demoWrite } from '../../../../lib/demo-write';
import { demoDenied } from '../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { requireAdmin } from '../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../lib/api-response';
import { prisma } from '../../../../lib/prisma';
import {
  DAYS_OF_WEEK,
  getDisplayHours,
  getRestaurantSettings,
  normalizeWorkingHoursByDay,
} from '../../../../lib/restaurant-settings';
import { withDemoRestaurantWhere, withDemoRestaurantData } from '../../../../lib/restaurants';

const displayHoursSchema = z
  .object({
    weekday: z.string().min(1).optional(),
    friday: z.string().min(1).optional(),
    saturday: z.string().min(1).optional(),
  })
  .optional();
  
  const workingHoursSchema = z.object({
  day: z.enum(DAYS_OF_WEEK),
  openingTime: z.string().min(1),
  closingTime: z.string().min(1),
  closed: z.boolean().optional(),
});

const settingsSchema = z
  .object({
    openingTime: z.string().min(1),
    closingTime: z.string().min(1),
    allowCancelPaid: z.boolean().optional(),
    allowCancelInProgress: z.boolean().optional(),
    cancellationFee: z.number().min(0).optional(),
    workingHoursByDay: z.array(workingHoursSchema).optional(),
    displayHours: displayHoursSchema,
  })
  .superRefine((data, ctx) => {
    if (!data.workingHoursByDay) return;
    const seen = new Set();
    data.workingHoursByDay.forEach((entry, index) => {
      if (seen.has(entry.day)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate day provided for ${entry.day}`,
          path: ['workingHoursByDay', index, 'day'],
        });
      }
      seen.add(entry.day);
    });
  });
  
export async function GET(request) {
  const unavailable = await demoDenied('WEBSITE');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ['ADMIN']);
    const settings = await getRestaurantSettings();
    return success({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request) {
  const unavailable = await demoDenied('WEBSITE');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = settingsSchema.safeParse({
      ...body,
      cancellationFee: Number(body.cancellationFee ?? 0),
    });

    if (!parsed.success) {
      return failure('Invalid settings payload', 400, { details: parsed.error.flatten() });
    }

    const existingSettings = await getRestaurantSettings();

    const normalizedWorkingHours = normalizeWorkingHoursByDay(
      parsed.data.workingHoursByDay,
      parsed.data.openingTime,
      parsed.data.closingTime,
    );

    const fallbackDisplayHours = getDisplayHours(existingSettings);
    const nextDisplayHours = parsed.data.displayHours
      ? {
          weekday: parsed.data.displayHours.weekday?.trim() || fallbackDisplayHours.weekday,
          friday: parsed.data.displayHours.friday?.trim() || fallbackDisplayHours.friday,
          saturday: parsed.data.displayHours.saturday?.trim() || fallbackDisplayHours.saturday,
        }
      : fallbackDisplayHours;

    const settings = await demoWrite(request, 'WEBSITE', (prisma) => prisma.restaurantSettings.update({
      where: { id: existingSettings.id, ...withDemoRestaurantWhere() },
      data: withDemoRestaurantData({
        openingTime: parsed.data.openingTime,
        closingTime: parsed.data.closingTime,
        allowCancelPaid: Boolean(parsed.data.allowCancelPaid),
        allowCancelInProgress: Boolean(parsed.data.allowCancelInProgress),
        cancellationFee: parsed.data.cancellationFee ?? 0,
        workingHoursByDay: JSON.stringify(normalizedWorkingHours),
        displayHours: JSON.stringify(nextDisplayHours),
      }),
    }));

    return success({
      settings: {
        ...settings,
        workingHoursByDay: normalizedWorkingHours,
        displayHours: nextDisplayHours,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
