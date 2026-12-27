import { prisma } from '../../../../lib/prisma';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../../lib/api-response';
import { requireOperator } from '../../../../lib/auth';
import { authorizeAdmin } from '../../../../lib/commercial-identity';
import { monitor, configure } from '../../../../lib/assistant-usage';
import { z } from 'zod';
async function run(request, write) {
  try {
    const actor = await requireOperator(request, 'control');
    const raw = write ? await readBody(request) : null;
    if (raw instanceof Response) return raw;
    const page = z.coerce
      .number()
      .int()
      .min(0)
      .max(5000)
      .parse(new URL(request.url).searchParams.get('page') || 0);
    const data = await prisma.$transaction(
      async (tx) => {
        if (!write) return monitor(tx, page);
        await authorizeAdmin(tx, request, actor.id, 'control');
        const { restaurantId, ...settings } = raw;
        const tenant = await tx.restaurant.findUniqueOrThrow({
          where: { id: z.string().min(1).max(128).parse(restaurantId) },
          select: { id: true },
        });
        return configure(tx, tenant.id, actor.id, 'limits', settings);
      },
      { timeout: 15000 }
    );
    return success(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  } catch (e) {
    if (e?.name === 'ZodError') return failure('Check fields', 400);
    if (e?.status === 503) return failure('Assistant unavailable', 503);
    return handleApiError(e);
  }
}
export async function POST(request) {
  return checkOrigin(request) || run(request, true);
}
export async function GET(request) {
  return run(request, false);
}
