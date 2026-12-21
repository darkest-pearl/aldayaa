import sharp from 'sharp';
import { blocked } from './module-policy.js';
import { assets, mediaPath, localImage } from './branding.js';
export async function optimize(bytes, purpose, type) {
  if (!bytes.length || bytes.length > 2097152) throw blocked();
  const limit = { logo: 512, cover: 1920, favicon: 96, gallery: 1440 }[purpose];
  if (!limit) throw blocked();
  try {
    const img = sharp(bytes, { limitInputPixels: 16000000, failOn: 'warning' });
    const info = await img.metadata();
    if (
      !['jpeg', 'png', 'webp'].includes(info.format) ||
      type !== 'image/' + info.format ||
      (info.pages || 1) !== 1
    )
      throw blocked();
    const out = await img
      .rotate()
      .resize({ width: limit, height: limit, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    if (out.length > 2097152) throw blocked();
    return out;
  } catch {
    throw blocked();
  }
}
export const storage = {
  async put(tx, data) {
    return tx.restaurantMedia.create({ data, select: { id: true } });
  },
  async read(tx, restaurantId, id) {
    return tx.restaurantMedia.findFirst({ where: { restaurantId, id } });
  },
  async remove(tx, restaurantId, id) {
    return tx.restaurantMedia.delete({ where: { restaurantId, id } });
  },
};
export async function verifyAssets(tx, staff, values) {
  for (const [purpose, key] of Object.entries(assets)) {
    const url = values[key];
    if (!url || localImage(url)) continue;
    const id = url.split('/').at(-1);
    if (
      mediaPath(staff.restaurantSlug, id) !== url ||
      !(await tx.restaurantMedia.findFirst({
        where: { restaurantId: staff.restaurantId, id, purpose },
        select: { id: true },
      }))
    )
      throw blocked();
  }
}
export function audit(tx, staff, action, entityId) {
  return tx.restaurantAuditLog.create({
    data: {
      restaurantId: staff.restaurantId,
      actorRestaurantUserId: staff.id,
      actorRole: staff.role,
      entityType: 'WEBSITE',
      entityId,
      action,
      summary: action.replaceAll('_', ' '),
    },
  });
}
