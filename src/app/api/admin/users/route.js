import { checkOrigin, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { validNewPassword, PASSWORD_GUIDANCE } from '../../../../lib/password-policy';
import { prisma } from '../../../../lib/prisma';
import { hashPassword, requireAdmin, lockDemoAdmin } from '../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../lib/api-response';

const createSchema = z.object({
  email: z.string().email(),
  password: z.string().refine(validNewPassword, PASSWORD_GUIDANCE),
  role: z.enum(['ADMIN', 'MANAGER', 'SUPPORT']),
});

export async function GET(request) {
  try {
    if ((await requireAdmin(request, ['ADMIN'])).groups.length) return failure('Legacy accounts only',403);
    const users = await prisma.adminUser.findMany({ take:100, where:{groups:{isEmpty:true},mfaCipher:null}, orderBy: { createdAt: 'desc' }, select: { id: true, email: true, role: true } });
    return success({ users });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    if ((await requireAdmin(request, ['ADMIN'])).groups.length) return failure('Legacy accounts only',403);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return failure('Invalid admin payload', 400, { details: parsed.error.flatten() });

    const existing = await prisma.adminUser.findFirst({ where: { email: {equals:parsed.data.email,mode:'insensitive'} } });
    if (existing) {
      return failure('Admin with this email already exists', 400);
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const admin = await prisma.$transaction(async tx => {
      await lockDemoAdmin(tx,request,true);
      return tx.adminUser.create({
        data: { email: parsed.data.email, passwordHash, role: parsed.data.role },
        select: { id: true, email: true, role: true },
      });
    });
    return success({ admin });
  } catch (error) {
    return handleApiError(error);
  }
}
