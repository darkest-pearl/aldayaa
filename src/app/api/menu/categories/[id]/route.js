import { demoWrite } from '../../../../../lib/demo-write';
import { demoDenied } from '../../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../../../lib/prisma';
import { requireAdmin } from '../../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../../lib/api-response';
import { withDemoRestaurantData, withDemoRestaurantWhere } from '../../../../../lib/restaurants';

const updateSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  sortOrder: z.number().int().optional(),
});

export async function PUT(request, { params: pendingParams }) {
  const unavailable = await demoDenied('MENU');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return failure('Invalid category payload', 400, { details: parsed.error.flatten() });

    const existing = await prisma.menuCategory.findFirst({ where: withDemoRestaurantWhere({ id: params.id }) });
    if (!existing) return failure('Category not found', 404);

    const category = await demoWrite(request, 'MENU', (prisma) => prisma.menuCategory.update({
      where: { id: params.id, ...withDemoRestaurantWhere() },
      data: withDemoRestaurantData(parsed.data),
    }));
    return success({ category });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request, { params: pendingParams }) {
  const unavailable = await demoDenied('MENU');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const existing = await prisma.menuCategory.findFirst({ where: withDemoRestaurantWhere({ id: params.id }) });
    if (!existing) return failure('Category not found', 404);

    await demoWrite(request, 'MENU', async (prisma) => {
      await prisma.menuItem.deleteMany({ where: withDemoRestaurantWhere({ categoryId: params.id }) });
      await prisma.menuCategory.deleteMany({ where: withDemoRestaurantWhere({ id: params.id }) });
    });
    return success({});
  } catch (error) {
    return handleApiError(error);
  }
}
