import { demoWrite } from '../../../../lib/demo-write';
import { demoDenied } from '../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../../lib/prisma';
import { requireAdmin } from '../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../lib/api-response';
import { getDemoRestaurantFilter, withDemoRestaurantData, withDemoRestaurantWhere } from '../../../../lib/restaurants';

const categorySchema = z.object({
  name: z.string().min(2),
  description: z.string().optional().nullable(),
  sortOrder: z.number().int().optional(),
});
export async function GET(request) {
  const unavailable = await demoDenied('MENU');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const categories = await prisma.menuCategory.findMany({
      where: withDemoRestaurantWhere(),
      orderBy: { sortOrder: 'asc' },
      include: {
        items: {
          where: getDemoRestaurantFilter(),
        },
      },
    });
    return success({ categories });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request) {
  const unavailable = await demoDenied('MENU');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = categorySchema.safeParse(body);
    if (!parsed.success) {
      return failure('Invalid category payload', 400, { details: parsed.error.flatten() });
    }
    const category = await demoWrite(request, 'MENU', (prisma) => prisma.menuCategory.create({
      data: withDemoRestaurantData({
        name: parsed.data.name,
        description: parsed.data.description || '',
        sortOrder: parsed.data.sortOrder || 0,
      }),
    }));
    return success({ category });
  } catch (error) {
    return handleApiError(error
    );
  }
}
