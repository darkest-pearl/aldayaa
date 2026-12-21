import { z } from 'zod';
import { prisma } from '../../../../lib/prisma';
import { tenantWrite } from '../../../../lib/tenant-write';
import {
  requireRestaurantStaffAccess,
  getRestaurantSlugFromRequest,
} from '../../../../lib/restaurant-staff-access';
import { blocked } from '../../../../lib/module-policy';
import { effectiveModules } from '../../../../lib/entitlements';
import { audit, optimize, storage } from '../../../../lib/media';
import { assets, mediaPath } from '../../../../lib/branding';
import { claim } from '../../../../lib/domains';
import { checkOrigin, readBody, limit } from '../../../../lib/request-policy';
import { success, handleApiError, failure } from '../../../../lib/api-response';

export async function GET(request) {
  try {
    const staff = await requireRestaurantStaffAccess(request, getRestaurantSlugFromRequest(request));
    if (!['OWNER', 'MANAGER'].includes(staff.role)) throw blocked();
    const { restaurantId } = staff;
    const preview = new URL(request.url).searchParams.get('preview');
    if (preview) {
      const file = await storage.read(prisma, restaurantId, preview, true);
      if (!file || (file.purpose === 'gallery' && !staff.modules.has('GALLERY'))) throw blocked();
      return new Response(file.content, {
        headers: {
          'Content-Type': 'image/webp',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
        },
      });
    }
    const media = await prisma.restaurantMedia.findMany({
      where: { restaurantId, ...(!staff.modules.has('GALLERY') ? { purpose: { not: 'gallery' } } : {}) },
      select: { published: true, purpose: true, id: true, label: true },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    const domains =
      staff.role === 'OWNER'
        ? await prisma.tenantDomain.findMany({ where: { restaurantId, state: { not: 'REVOKED' } }, take: 8 })
        : [];
    return success(
      { media, domains, gallery: staff.modules.has('GALLERY') },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
const actions = z.union([
  z.strictObject({ action: z.literal('claim'), host: z.string().max(253) }),
  z.strictObject({ action: z.enum(['canonical', 'revoke', 'delete', 'publish', 'unpublish']), id: z.uuid() }),
]);
async function upload(request, query) {
  const { purpose, label, replace } = z
    .object({
      purpose: z.enum(['cover', 'logo', 'favicon', 'gallery']),
      label: z
        .string()
        .trim()
        .min(1)
        .max(90)
        .regex(/^[^<>]+$/),
      replace: z.uuid().optional(),
    })
    .parse(Object.fromEntries(query));
  const reader = request.body?.getReader();
  if (!reader) throw blocked();
  let total = 0;
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 2097152) {
      await reader.cancel();
      throw blocked();
    }
    chunks.push(value);
  }
  const content = await optimize(Buffer.concat(chunks), purpose, request.headers.get('content-type'));
  return { action: 'upload', purpose, label, content, replace };
}
export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    const staff = await requireRestaurantStaffAccess(request, getRestaurantSlugFromRequest(request), {
      write: true,
    });
    const { restaurantId, restaurantSlug } = staff;
    const limited = await limit(request, 'commercialRequest', [restaurantId, staff.id]);
    if (limited) return limited;
    const query = new URL(request.url).searchParams;
    const raw = query.has('purpose') ? await upload(request, query) : await readBody(request);
    if (raw instanceof Response) return raw;
    const b = query.has('purpose') ? raw : actions.parse(raw);
    const result = await tenantWrite(staff, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "RestaurantProfile" WHERE "restaurantId"=${restaurantId} FOR UPDATE`;
      let id = b.id;
      if (['publish', 'unpublish'].includes(b.action)) {
        if (!(await effectiveModules(tx, restaurantId)).has('GALLERY')) throw blocked();
        const changed = await tx.restaurantMedia.updateMany({
          where: { restaurantId, id, purpose: 'gallery' },
          data: { published: b.action === 'publish' },
        });
        if (!changed.count) throw blocked();
        await audit(tx, staff, 'GALLERY_' + b.action.toUpperCase(), id);
        return { id };
      }
      if (['upload', 'delete'].includes(b.action)) {
        const target = b.replace || id;
        const old = target
          ? await tx.restaurantMedia.findFirst({
              where: { id: target, restaurantId },
              select: { published: true, purpose: true, id: true },
            })
          : null;
        if (target && (!old || (b.purpose && old.purpose !== b.purpose))) throw blocked();
        const purpose = b.purpose || old.purpose;
        if (purpose === 'gallery' && !(await effectiveModules(tx, restaurantId)).has('GALLERY')) throw blocked();
        let published = purpose === 'gallery' && !!old?.published;
        if (old) {
          if (purpose !== 'gallery')
            published = !!(
              await tx.restaurantProfile.updateMany({
                where: { restaurantId, [assets[purpose]]: mediaPath(restaurantSlug, old.id) },
                data: { [assets[purpose]]: '' },
              })
            ).count;
          await storage.remove(tx, restaurantId, old.id);
          await audit(tx, staff, 'MEDIA_REMOVED', old.id);
        }
        if (b.action === 'upload') {
          if ((await tx.restaurantMedia.count({ where: { restaurantId } })) >= 60) throw blocked();
          id = (await storage.put(tx, { restaurantId, purpose, published, label: b.label, content: b.content })).id;
          await audit(tx, staff, 'MEDIA_UPLOADED', id);
          if (published && purpose !== 'gallery')
            await tx.restaurantProfile.update({
              where: { restaurantId },
              data: { [assets[purpose]]: mediaPath(restaurantSlug, id) },
            });
        }
        return { id, url: mediaPath(restaurantSlug, id) };
      }
      if (staff.role !== 'OWNER') throw blocked();
      if (b.action === 'claim') id = (await claim(tx, staff, b.host)).id;
      else {
        const where = { id, restaurantId, state: { not: 'REVOKED' } };
        if (b.action === 'canonical') {
          await tx.tenantDomain.updateMany({
            where: { restaurantId, canonical: true },
            data: { canonical: false },
          });
          Object.assign(where, { state: 'ACTIVE', verifiedAt: { gt: new Date(Date.now() - 30 * 86400000) } });
        }
        const change = await tx.tenantDomain.updateMany({
          where,
          data: b.action === 'canonical' ? { canonical: true } : { state: 'REVOKED', canonical: false },
        });
        if (!change.count) throw blocked();
      }
      await audit(tx, staff, 'DOMAIN_' + b.action.toUpperCase(), id);
      return { id };
    });
    return success(result);
  } catch (e) {
    return e instanceof z.ZodError ? failure('Check the image or domain', 400) : handleApiError(e);
  }
}
