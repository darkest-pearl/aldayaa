import { checkOrigin, limit, readBody } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { z } from 'zod';
import { authenticateAdmin, setSessionCookie } from '../../../../lib/auth';
import { success, failure } from '../../../../lib/api-response';

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(6).max(1024),
});

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const body = await readBody(request, 'platformLogin');
    if (body instanceof Response) return body;
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return failure('Email and password are required', 400);
    }

    const blocked = await limit(request, 'platformLogin', [parsed.data.email.trim().toLowerCase()]);
    if (blocked) return blocked;

    const admin = await authenticateAdmin(parsed.data.email, parsed.data.password);

    if (!admin) {
      return failure('Invalid credentials', 401);
    }
    const response = success({ admin: { id: admin.id, email: admin.email, role: admin.role } });
    setSessionCookie(response, admin);  

    return response;
  } catch (error) {
    return failure('Server error', 500);
  }
}
