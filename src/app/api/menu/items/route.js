import { menuCurrency, requireMenuPrice } from '../../../../lib/menu-price';
import { demoWrite } from '../../../../lib/demo-write';
import { demoDenied } from '../../../../lib/entitlements';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { prisma } from '../../../../lib/prisma';
import { requireAdmin } from '../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../lib/api-response';
import { withDemoRestaurantData, withDemoRestaurantWhere } from '../../../../lib/restaurants';

const imagePathSchema = z
  .string()
  .trim()
  .refine((value) => value.startsWith('/') || value.startsWith('https://') || value.startsWith('http://'), {
    message: 'Image must be a local path or a full URL',
  });

const itemSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional().nullable(),
  price: z.number().min(0),
  categoryId: z.string().min(3),
  isAvailable: z.boolean().optional(),
  imageUrl: imagePathSchema.optional().nullable().or(z.literal('')),
  recommended: z.boolean().optional(),
});

export async function GET(request) {
  const unavailable = await demoDenied('MENU');
  if (unavailable) return unavailable;
  try {
    await requireAdmin(request, ['ADMIN', 'MANAGER', 'SUPPORT']);
    const items = await prisma.menuItem.findMany({
      where: withDemoRestaurantWhere(),
      include: { category: true },
    });
    return success({ currency: await menuCurrency(prisma, 'demo-restaurant'), items });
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
    const parsed = itemSchema.safeParse(body);
    if (!parsed.success) return failure('Invalid item payload', 400, { details: parsed.error.flatten() });

    const category = await prisma.menuCategory.findFirst({
      where: withDemoRestaurantWhere({ id: parsed.data.categoryId }),
      select: { id: true },
    });
    if (!category) return failure('Category not found', 404);

    const item = await demoWrite(request, 'MENU', async (prisma) => {
      const exact=await requireMenuPrice(prisma, 'demo-restaurant', parsed.data.price);
      return prisma.menuItem.create({
        data: withDemoRestaurantData({
          name: parsed.data.name,
          description: parsed.data.description || '',
          ...exact, price: parsed.data.price,
          categoryId: parsed.data.categoryId,
          isAvailable: parsed.data.isAvailable !== false,
          imageUrl: parsed.data.imageUrl || null,
          recommended: Boolean(parsed.data.recommended),
        }),
      });
    });
    return success({ item });
  } catch (error) {
    return handleApiError(error);
  }
}
