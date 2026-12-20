import { checkOrigin, readBody } from '../../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { validNewPassword, PASSWORD_GUIDANCE } from '../../../../../lib/password-policy';
import { prisma } from '../../../../../lib/prisma';
import { hashPassword, requireAdmin, lockDemoAdmin } from '../../../../../lib/auth';
import { handleApiError, success, failure } from '../../../../../lib/api-response';

const updateSchema = z.object({
  role: z.enum(['ADMIN', 'MANAGER', 'SUPPORT']).optional(),
  password: z.string().refine(validNewPassword, PASSWORD_GUIDANCE).optional(),
});

export async function PUT(request, { params: pendingParams }) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    if ((await requireAdmin(request, ['ADMIN'])).groups.length) return failure('Legacy accounts only',403);
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return failure('Invalid admin payload', 400, { details: parsed.error.flatten() });

    const data = { ...parsed.data };
    if (data.password) {
      data.passwordHash = await hashPassword(data.password);
      delete data.password;
    }
    return await prisma.$transaction(async (tx) => {
      await lockDemoAdmin(tx,request,true);
      const existing = await tx.adminUser.findUnique({ where: { id: params.id } });
      if (!existing || existing.groups.length || existing.mfaCipher) return failure('Admin user not found', 404);

      if (existing.isActive && existing.role === 'ADMIN' && parsed.data.role && parsed.data.role !== 'ADMIN') {
        const adminCount = await tx.adminUser.count({ where: { role: 'ADMIN', isActive: true, groups:{isEmpty:true} } });
        if (adminCount <= 1) {
          return failure('Cannot demote the last remaining ADMIN user', 400);
        }
      }

      const admin = await tx.adminUser.update({
        where: { id: params.id },
        data,
        select: { id: true, email: true, role: true },
      });
      return success({ admin });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request, { params: pendingParams }) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const params = await pendingParams;
  try {
    const currentAdmin = await requireAdmin(request, ['ADMIN']);
    if (currentAdmin.id === params.id) {
      return failure('Cannot delete the currently logged-in admin user', 400);
    }

    return await prisma.$transaction(async (tx) => {
      await lockDemoAdmin(tx,request,true);
      const existing = await tx.adminUser.findUnique({ where: { id: params.id } });
      if (!existing || existing.groups.length || existing.mfaCipher) return failure('Admin user not found', 404);

      if (existing.isActive && existing.role === 'ADMIN') {
        const adminCount = await tx.adminUser.count({ where: { role: 'ADMIN', isActive: true, groups:{isEmpty:true} } });
        if (adminCount <= 1) {
          return failure('Cannot delete the last remaining ADMIN user', 400);
        }
      }

      await tx.adminUser.delete({ where: { id: params.id } });
      return success({});
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    return handleApiError(error);
  }
}
