import 'server-only';
import { randomUUID } from 'node:crypto';
import { validateRestaurantSlug, DEMO_RESTAURANT_SLUG } from './restaurants';
import { getDefaultRestaurantSettingsData } from './restaurant-settings';
import { blocked, invalid } from './module-policy';
import { record, invite } from './commercial-identity';

export async function onboardingStep(tx, actorId, quote, input) {
  if (quote.state !== 'ACCEPTED') throw blocked();
  const revisionId = quote.revision.id;
  const agreement = await tx.agreement.findUniqueOrThrow({ where: { revisionId }, include: { onboarding: true } });
  const row = agreement.onboarding;
  const event = (name, details, tenant) => record(tx, actorId, quote.leadId, name, { revisionId, ...details }, tenant);
  if (input.action === 'owner') {
    if (!['PREPARED','INVITED'].includes(row?.state)) throw blocked();
    const [restaurant] = await tx.$queryRaw`SELECT status FROM "Restaurant" WHERE id=${row.restaurantId} FOR UPDATE`;
    if (restaurant?.status !== 'PAUSED' || await tx.restaurantUser.count({ where: { restaurantId: row.restaurantId } })) throw blocked();
    await invite(tx, { purpose: 'OWNER', revisionId, subject: quote.leadId,
      restaurantId: row.restaurantId, recipient: agreement.recipient, actorId });
    await tx.onboarding.update({ where: { id: row.id }, data: { state: 'INVITED' } });
    return { state: 'INVITED' };
  }
  if (row?.restaurantId) return { state: row.state, unchanged: true };
  if (input.action === 'prepare') {
    const { name, color } = input;
    const { valid, slug } = validateRestaurantSlug(input.slug);
    if (!valid || slug === DEMO_RESTAURANT_SLUG) invalid('Invalid or reserved restaurant slug');
    const data = { name, slug, color, state: 'PENDING' };
    if (row && row.name === name && row.slug === slug && row.color === color && row.state === 'PENDING') return { unchanged: true };
    await tx.onboarding.upsert({ where: { agreementId: agreement.id }, create: { ...data, agreementId: agreement.id, revisionId }, update: data });
    await event('IDENTITY_APPROVED', { slug, color });
    return { state: 'PENDING' };
  }
  if (!row || row.slug !== input.slug || row.updatedAt.toISOString() !== input.expected) invalid('Review the approved identity again');
  const restaurantId = randomUUID();
  const inserted = await tx.$executeRaw`INSERT INTO "Restaurant" (id,slug,name,status,type,"updatedAt")
    VALUES (${restaurantId},${row.slug},${row.name},'PAUSED','CLIENT',now()) ON CONFLICT (slug) DO NOTHING`;
  if (!inserted) {
    await tx.onboarding.update({ where: { id: row.id }, data: { state: 'RETRY', attempts: { increment: 1 } } });
    await event('SLUG_CONFLICT', { attempt: row.attempts + 1 });
    return { state: 'RETRY' };
  }
  await tx.restaurantProfile.create({ data: {
    restaurantId, restaurantName: row.name, primaryColor: row.color, currency: quote.revision.currency,
    enabledFeatures: '[]', tagline: '', cuisineType: '', address: '', whatsappNumber: '', whatsappLink: '',
    googleMapsUrl: '', googleMapsEmbedUrl: '', instagramUrl: '', facebookUrl: '', tiktokUrl: '', linktreeUrl: '', logoUrl: '',
  } });
  await tx.restaurantSettings.create({ data: { ...getDefaultRestaurantSettingsData(), restaurantId } });
  await tx.onboarding.update({ where: { id: row.id }, data: { restaurantId, state: 'PREPARED', attempts: { increment: 1 } } });
  await event('PREPARED', { attempt: row.attempts + 1 }, restaurantId);
  return { state: 'PREPARED' };
}
