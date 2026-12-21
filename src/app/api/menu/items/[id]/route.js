import { requireMenuPrice } from '../../../../../lib/menu-price';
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
  price: z.number().min(0).optional(),
  categoryId: z.string().optional(),
  isAvailable: z.boolean().optional(),
  imageUrl: z.string().url().optional().nullable(),
  recommended: z.boolean().optional(),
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
    if (!parsed.success) return failure('Invalid item payload', 400, { details: parsed.error.flatten() });

    const existing = await prisma.menuItem.findFirst({ where: withDemoRestaurantWhere({ id: params.id }) });
    if (!existing) return failure('Menu item not found', 404);

    if (parsed.data.categoryId !== undefined) {
      const category = await prisma.menuCategory.findFirst({
        where: withDemoRestaurantWhere({ id: parsed.data.categoryId }),
        select: { id: true },
      });
      if (!category) return failure('Category not found', 404);
    }

    const item = await demoWrite(request, 'MENU', async (prisma) => {
      const exact=await requireMenuPrice(prisma, 'demo-restaurant', parsed.data.price);
      return prisma.menuItem.update({
        where: { id: params.id, ...withDemoRestaurantWhere() },
        data: withDemoRestaurantData({...parsed.data,...exact}),
      });
    });
    return success({ item });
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
    const existing = await prisma.menuItem.findFirst({ where: withDemoRestaurantWhere({ id: params.id }) });
    if (!existing) return failure('Menu item not found', 404);

    await demoWrite(request, 'MENU', (prisma) => prisma.menuItem.deleteMany({ where: withDemoRestaurantWhere({ id: params.id }) }));
    return success({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
