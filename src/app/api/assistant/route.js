import { checkOrigin, readBody } from '../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../lib/api-response';
import { assist } from '../../../lib/assistant';
export async function POST(request) {
  if (!request.headers.get('x-tenant-domain')) {
    const denied = checkOrigin(request);
    if (denied) return denied;
  }
  try {
    const raw = await readBody(request, 'assistant');
    if (raw instanceof Response) return raw;
    const data = await assist(request, null, raw);
    return success(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  } catch (e) {
    if (e?.name === 'ZodError') return failure('Check fields', 400);
    if (e?.status === 503) return failure('Assistant unavailable', 503);
    return handleApiError(e);
  }
}
