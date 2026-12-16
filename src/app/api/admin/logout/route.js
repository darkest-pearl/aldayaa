import { checkOrigin } from '../../../../lib/request-policy';
export const dynamic = "force-dynamic";
import { success } from '../../../../lib/api-response';
import { clearSessionCookie } from '../../../../lib/auth';

export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  const response = success({});
  clearSessionCookie(response);
  return response;
}
