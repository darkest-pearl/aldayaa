import { isIP } from 'node:net';
import { createHmac } from 'node:crypto';

const budgets = {
  recovery: 12, discovery: 4, commercialRequest: 40, commercialAccess: 12, commercialDecision: 15, platformLogin: 10, staffLogin: 10, leads: 5, estimates: 90, contact: 5,
  assistant: 24, staffAssistant: 60, staffAgents: 180, orders: 30, reservations: 15, tracking: 60, cancellation: 15,
};

function reject(status, error) {
  return Response.json({ success: false, data: null, error }, {
    status, headers: status === 429 ? { 'Retry-After': '900' } : {},
  });
}

export function checkOrigin(request) {
  const origin = request.headers.get('origin');
  const expected = process.env.APP_ORIGIN ||
    (process.env.NODE_ENV !== 'production' && new URL(request.url).origin);
  if (!expected || origin !== expected || request.headers.get('sec-fetch-site') === 'cross-site') {
    return reject(403, 'Invalid request origin');
  }
}

// The edge must overwrite a single header and prevent direct access to the origin.
export async function limit(request, policy, account) {
  try {
    const header = process.env.TRUSTED_CLIENT_IP_HEADER;
    const ip = header ? request.headers.get(header) :
      (process.env.NODE_ENV !== 'production' ? '127.0.0.1' : null);
    const secret = process.env.RATE_LIMIT_SECRET;
    if (!ip || !isIP(ip) || !secret || secret.length < 32 || !budgets[policy]) {
      return reject(503, 'Request protection unavailable');
    }
    const client = isIP(ip) === 6 ? new URL(`http://[${ip}]`).hostname : ip;
    const key = createHmac('sha256', secret)
      .update(JSON.stringify([policy, account ? 'account' : 'ip', account || client])).digest('hex');
    const { prisma } = await import('./prisma.js');
    const [row] = await prisma.$queryRaw`
      INSERT INTO "RequestLimit" AS b ("key", "count", "expiresAt")
      VALUES (${key}, 1, NOW() + INTERVAL '15 minutes')
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN b."expiresAt" <= NOW() THEN 1 ELSE LEAST(b."count" + 1, 1000) END,
        "expiresAt" = CASE WHEN b."expiresAt" <= NOW() THEN EXCLUDED."expiresAt" ELSE b."expiresAt" END
      RETURNING "count"`;
    if (row.count > budgets[policy]) return reject(429, 'Too many requests');
  } catch {
    return reject(503, 'Request protection unavailable');
  }
}

export async function readBody(request, policy) {
  if (policy) {
    const denied = await limit(request, policy);
    if (denied) return denied;
  }
  const max = policy ? 32768 : 1048576;
  if (Number(request.headers.get('content-length')) > max) return reject(413, 'Request too large');
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return reject(415, 'JSON required');
  }
  try {
    const reader = request.body.getReader();
    const chunks = [];
    let bytes = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > max) {
        await reader.cancel();
        return reject(413, 'Request too large');
      }
      chunks.push(value);
    }
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    const host=request.headers.get('x-tenant-domain');
    if(host){
      const slug=request.headers.get('x-tenant-slug');
      if(!slug||data?.restaurantSlug!==slug||request.headers.get('origin')!=='https://'+host)return reject(403,'Invalid tenant origin');
      const {mapped}=await import('./domains.js');
      const {prisma}=await import('./prisma.js');
      if(!await mapped(prisma,host,slug))return reject(403,'Domain unavailable');
    }
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {
    // Parse, transport and decoding errors must not echo request data.
  }
  return reject(400, 'Invalid JSON object');
}
