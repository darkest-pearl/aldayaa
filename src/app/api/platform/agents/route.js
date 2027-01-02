import { prisma } from '../../../../lib/prisma';
import { limit, checkOrigin, readBody } from '../../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../../lib/api-response';
import { requireOperator } from '../../../../lib/auth';
import { authorizeAdmin } from '../../../../lib/commercial-identity';
import { monitor, configure } from '../../../../lib/agents';
import { z } from 'zod';
async function run(request, write) {
  try {
    const actor = await requireOperator(request, 'control');
    const denied = await limit(request, 'staffAgents', actor.id);
    if (denied) return denied;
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
        if (!write) return monitor(tx, page, actor.id, new URL(request.url).searchParams.get('evaluation') === '1');
        await authorizeAdmin(tx, request, actor.id, 'control');
        return configure(tx, actor.id, raw);
      },
      { timeout: 15000 }
    );
    return success(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  } catch (e) {
    if (e?.name === 'ZodError') return failure('Check fields', 400);
    return handleApiError(e);
  }
}
export async function POST(request) {
  return checkOrigin(request) || run(request, true);
}
export async function GET(request) {
  return run(request, false);
}
