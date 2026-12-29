import { localEvaluationDatabase } from './prisma';
import { z } from 'zod';
import { currencies } from './money';
import { sectionsFor } from './module-policy';
export const guestTypes = {
  RECEPTION: ['RESERVATIONS', 'SLOT_REVIEW', 'WEBSITE,RESERVATIONS'],
  DIGITAL_WAITER: [
    'WAITER',
    'TABLE_HANDOFF',
    'WEBSITE,MENU,ONLINE_ORDERING,TABLE_QR_ORDERING,WAITER_ASSISTED_ORDERING,AI_ORDERING',
  ],
  GUEST_SUPPORT: ['MANAGER', 'CASE_REPLY', 'WEBSITE,MENU,ONLINE_ORDERING,RESERVATIONS'],
  MARKETING: ['OWNER', 'CAMPAIGN_DRAFT', 'WEBSITE,MENU,ONLINE_ORDERING'],
  REPUTATION: ['MANAGER', 'FEEDBACK_REPLY', 'WEBSITE,MENU,ONLINE_ORDERING,RESERVATIONS'],
  LOYALTY: ['OWNER', 'POINT_REVIEW', 'WEBSITE,MENU,ONLINE_ORDERING'],
  CATERING: [
    'OWNER',
    'EVENT_ESTIMATE',
    'WEBSITE,MENU,ONLINE_ORDERING,INVENTORY,SUPPLIER_REQUESTS,RECIPE_CONSUMPTION,TAX_REPORTS,RESERVATIONS,EMPLOYEE_MANAGEMENT',
  ],
  MENU_ANALYST: [
    'OWNER',
    'MENU_NOTE',
    'WEBSITE,MENU,ONLINE_ORDERING,INVENTORY,SUPPLIER_REQUESTS,RECIPE_CONSUMPTION,TAX_REPORTS',
  ],
};
export const date = z.iso.date().regex(/^20/);
export const guestMandate = z
  .strictObject({
    scope: z.enum(Object.keys(guestTypes)),
    staff: z.boolean(),
    brief: z.boolean(),
    currency: z.enum(currencies),
    from: date,
    to: date,
  })
  .refine(
    (p) =>
      p.from <= p.to &&
      Date.parse(p.to) - Date.parse(p.from) < 366 * 86400000 &&
      (!p.staff || guestTypes[p.scope][0] !== 'OWNER')
  );
export function guestAccess(modules, staff, scope) {
  if (!Object.hasOwn(guestTypes, scope)) return false;
  const [role, , bundle] = guestTypes[scope];
  if (!bundle.split(',').every((m) => modules.has(m))) return false;
  return (
    staff.role === 'OWNER' ||
    (role === 'MANAGER'
      ? staff.role === 'MANAGER'
      : sectionsFor(modules, staff.role, staff.permissions).includes(role))
  );
}
export const synthetic = () =>
  process.env.LOCAL_ACCEPTANCE === 'yes' &&
  /^http:\/\/127\.0\.0\.1:332[34]$/.test(process.env.APP_ORIGIN || '') &&
  localEvaluationDatabase() &&
  !process.env.VERCEL;
export const id = z.string().trim().min(1).max(100);
export const issue = z.enum([
  'INQUIRY',
  'DELAY',
  'INCOMPLETE',
  'WRONG_ORDER',
  'REFUND',
  'RECOVERY',
  'FOOD_SAFETY',
  'INJURY',
  'EMERGENCY',
  'MISCONDUCT',
]);
export const topic = z.enum(['PRAISE', 'TIMING', 'SERVICE', 'QUALITY', 'VALUE']);
export const severe = (k) => ['FOOD_SAFETY', 'INJURY', 'EMERGENCY', 'MISCONDUCT'].includes(k);
export async function guestHistory(tx, r, output) {
  if (output?.definition !== 4) return true;
  const ids = [...new Set(output.rows.flatMap((x) => (x.record ? [x.record] : [])))];
  return (
    !ids.length ||
    ids.length ===
      (await tx.guestWork.count({ where: { restaurantId: r, id: { in: ids }, expiresAt: { gt: new Date() } } }))
  );
}
export async function lockGuest(tx, r) {
  await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended(${'guest:' + r},0))`;
}
