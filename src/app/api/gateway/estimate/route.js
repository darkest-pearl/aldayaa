import { z } from 'zod';
import { readBody } from '../../../../lib/request-policy';
import { handleApiError, success, failure } from '../../../../lib/api-response';
import { estimate } from '../../../../lib/commercial';
import { prisma } from '../../../../lib/prisma';

export async function POST(request) {
  try {
    const body = await readBody(request, 'estimates');
    if (body instanceof Response) return body;
    const parsed = z.object({ versionId: z.string().min(1).max(100), extras: z.array(z.string().max(64)).max(32) }).safeParse(body);
    if (!parsed.success) return failure('Invalid selection', 400);
    return success(await prisma.$transaction(tx => estimate(tx, parsed.data.versionId, parsed.data.extras)));
  } catch (error) { return handleApiError(error); }
}
