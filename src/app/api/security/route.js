import { z } from 'zod';
import { checkOrigin, readBody, limit } from '../../../lib/request-policy';
import { success, failure } from '../../../lib/api-response';
import { prisma } from '../../../lib/prisma';
import { discover, redeemSecurity } from '../../../lib/recovery';
import { flushSynthetic } from '../../../lib/delivery';

const code = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const schema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('request'),
    purpose: z.enum(['STAFF_ENROLL','STAFF', 'ADMIN', 'ENROLL', 'QUOTE']),
    email: z.email().max(254).toLowerCase(),
    reference: z.string().max(128).default(''),
  }),
  z.object({ action: z.literal('begin'), code }),
  z.object({
    action: z.literal('finish'),
    code,
    password: z.string().min(1).max(1024),
    otp: z.string().max(64).optional(),
    confirm: z.string().max(6).optional(),
  }),
]);
export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const raw = await readBody(request, 'recovery');
  if (raw instanceof Response) return raw;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return failure('Check recovery details', 400);
  const input = parsed.data;
  const discovery = input.action === 'request';
  const limited = await limit(request, discovery ? 'discovery' : 'recovery', [input.email || input.code]);
  if (limited) return limited;
  const headers = { 'Cache-Control': 'private, no-store' };
  if (discovery) {
    try {
      await prisma.$transaction((tx) => discover(tx, input));
      await flushSynthetic(prisma);
    } catch {
      console.warn('Recovery request unavailable');
    }
    return success({ received: true }, { headers });
  }
  try {
    return success(await redeemSecurity(input), { headers });
  } catch {
    return failure('Check the code, password policy and authenticator, or request fresh access.', 400);
  }
}
