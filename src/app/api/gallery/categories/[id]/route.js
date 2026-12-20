import { demoWrite } from '../../../../../lib/demo-write';
import { demoDenied } from '../../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../../../lib/prisma';
import { requireAdmin } from '../../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../../lib/api-response';
import { withDemoRestaurantData, withDemoRestaurantWhere } from '../../../../../lib/restaurants';

const updateSchema = z.object({ name: z.string().min(2).optional() });

export async function PUT(request, { params: pendingParams }) {
  const unavailable = await demoDenied('GALLERY');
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
    const existing = await prisma.galleryCategory.findFirst({ where: withDemoRestaurantWhere({ id: params.id }) });
    if (!existing) return failure('Gallery category not found', 404);

    const category = await demoWrite(request, 'GALLERY', (prisma) => prisma.galleryCategory.update({
      where: { id: params.id, ...withDemoRestaurantWhere() },
      data: withDemoRestaurantData(parsed.data),
    }));
    return success({ category });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request, { params: pendingParams }) {
  const unavailable = await demoDenied('GALLERY');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const existing = await prisma.galleryCategory.findFirst({ where: withDemoRestaurantWhere({ id: params.id }) });
    if (!existing) return failure('Gallery category not found', 404);

    await demoWrite(request, 'GALLERY', async (prisma) => {
      await prisma.photo.deleteMany({ where: withDemoRestaurantWhere({ categoryId: params.id }) });
      await prisma.galleryCategory.deleteMany({ where: withDemoRestaurantWhere({ id: params.id }) });
    });
    return success({});
  } catch (error) {
    return handleApiError(error);
  }
}
