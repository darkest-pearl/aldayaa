import { prisma } from '../../../../../lib/prisma';
import { publicModules } from '../../../../../lib/entitlements';
import { storage } from '../../../../../lib/media';
import { mapped } from '../../../../../lib/domains';
export async function GET(request, { params }) {
  const { restaurantSlug: slug, id } = await params;
  const host = request.headers.get('x-tenant-domain');
  const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (host && !(await mapped(prisma, host, slug))) return missing();
  const tenant = await prisma.restaurant.findUnique({ where: { slug }, select: { id: true } });
  if (!tenant) return missing();
  const available = await publicModules(tenant.id);
  if (!available.has('WEBSITE')) return missing();
  const file = await storage.read(prisma, tenant.id, id);
  if (!file || (file.purpose === 'gallery' && !available.has('GALLERY'))) return missing();
  return new Response(file.content, {
    headers: {
      'Content-Type': 'image/webp',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'private, no-store',
    },
  });
}
