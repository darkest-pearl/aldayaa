import { checkOrigin } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { revokeSessions } from '../../../../lib/logout';
import { ADMIN_TYPE } from '../../../../lib/session.js';
import { clearSessionCookie } from '../../../../lib/auth';

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const response = await revokeSessions(request, ADMIN_TYPE);
  clearSessionCookie(response);
  return response;
}
