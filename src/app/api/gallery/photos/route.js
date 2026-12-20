import { demoWrite } from '../../../../lib/demo-write';
import { demoDenied } from '../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../../lib/prisma';
import { requireAdmin } from '../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../lib/api-response';
import { withDemoRestaurantData, withDemoRestaurantWhere } from '../../../../lib/restaurants';

const schema = z.object({
  title: z.string().min(2),
  description: z.string().optional().nullable(),
  imageUrl: z.string().url(),
  categoryId: z.string().min(3),
});

export async function GET(request) {
  const unavailable = await demoDenied('GALLERY');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const photos = await prisma.photo.findMany({
      where: withDemoRestaurantWhere(),
      include: { category: true },
    });
    return success({ photos });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request) {
  const unavailable = await demoDenied('GALLERY');
  if (unavailable) return unavailable;
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER']);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = schema.safeParse(body);
    if (!parsed.success) return failure('Invalid photo payload', 400, { details: parsed.error.flatten() });
    const category = await prisma.galleryCategory.findFirst({
      where: withDemoRestaurantWhere({ id: parsed.data.categoryId }),
      select: { id: true },
    });
    if (!category) return failure('Gallery category not found', 404);

    const photo = await demoWrite(request, 'GALLERY', (prisma) => prisma.photo.create({ data: withDemoRestaurantData(parsed.data) }));
    return success({ photo });
  } catch (error) {
    return handleApiError(error);
  }
}
