import { demoWrite } from '../../../../lib/demo-write';
import { demoDenied } from '../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from "zod";
import { requireAdmin } from "../../../../lib/auth";
import { handleApiError, failure, success } from "../../../../lib/api-response";
import { prisma } from "../../../../lib/prisma";
import { withDemoRestaurantData, withDemoRestaurantWhere } from "../../../../lib/restaurants";

const announcementSchema = z
  .object({
    message: z.string().max(280).optional(),
    isActive: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.isActive && !data.message?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Announcement message is required when active",
        path: ["message"],
      });
    }
  });

export async function GET(request) {
  const unavailable = await demoDenied('ANNOUNCEMENTS');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ["ADMIN"]);
    const announcement = await prisma.announcement.findFirst({
      where: withDemoRestaurantWhere(),
      orderBy: { updatedAt: "desc" },
    });
    return success({ announcement });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request) {
  const unavailable = await demoDenied('ANNOUNCEMENTS');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ["ADMIN"]);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = announcementSchema.safeParse(body);

    if (!parsed.success) {
      return failure("Invalid announcement payload", 400, { details: parsed.error.flatten() });
    }

    const message = parsed.data.message?.trim() || "";
    const isActive = parsed.data.isActive;
    const existing = await prisma.announcement.findFirst({
      where: withDemoRestaurantWhere(),
      orderBy: { updatedAt: "desc" },
    });

    const announcement = await demoWrite(request, 'ANNOUNCEMENTS', async (prisma) => {
      const announcement = existing
        ? await prisma.announcement.update({
            where: { id: existing.id, ...withDemoRestaurantWhere() },
            data: withDemoRestaurantData({ message, isActive }),
          })
        : await prisma.announcement.create({
            data: withDemoRestaurantData({ message, isActive }),
          });

      if (isActive) {
        await prisma.announcement.updateMany({
          where: withDemoRestaurantWhere({ id: { not: announcement.id }, isActive: true }),
          data: { isActive: false },
        });
      }

      return announcement;
    });
    return success({ announcement });
  } catch (error) {
    return handleApiError(error);
  }
}
