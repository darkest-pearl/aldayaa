import 'server-only';
import { changeGrants } from './grants';
import { graph, validateSet, blocked } from './module-policy';
import { currentQuote, databaseTime, lockLead, record } from './commercial-identity';
import { published } from './platform-versions';

// Only the owner-authorized operations route can submit these two sources.
export async function activate(tx, body, actorId) {
  const { leadId, revisionId, restaurantId, keys, source, reason } = body;
  if (!['MANUAL', 'TRIAL'].includes(source)) throw blocked();
  await lockLead(tx, leadId);
  const quote = await currentQuote(tx, leadId);
  if (quote?.state !== 'ACCEPTED' || quote.revision.id !== revisionId) throw blocked();
  const agreement = await tx.agreement.findUnique({
    where: { revisionId },
    include: { customer: true, onboarding: { include: { activation: true } } },
  });
  const row = agreement?.onboarding;
  if (
    row?.state !== 'OWNER_READY' ||
    row.restaurantId !== restaurantId ||
    agreement.recipient !== quote.revision.recipient ||
    agreement.customer.email !== agreement.recipient ||
    !agreement.customer.verifiedAt
  )
    throw blocked();
  if (row.activation) {
    const prior = row.activation;
    if (
      prior.source !== source ||
      prior.reason !== reason ||
      prior.actorId !== actorId ||
      JSON.stringify(prior.modules) !== JSON.stringify(keys)
    )
      throw blocked();
    return { id: prior.id, duplicate: true };
  }
  if (await tx.checkoutIntent.findUnique({where:{agreementId:agreement.id}})) throw blocked();
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(8071)`;
  const config = await published(tx, 'SETTINGS');
  if (!config || config.maintenance || (source === 'TRIAL' && !config.trialDays)) throw blocked();
  const [tenant] = await tx.$queryRaw`SELECT * FROM "Restaurant" WHERE id=${restaurantId} FOR UPDATE`;
  if (
    tenant?.type !== 'CLIENT' ||
    tenant.status !== 'PAUSED' ||
    tenant.slug !== row.slug ||
    tenant.name !== row.name
  )
    throw blocked();
  const [user] =
    await tx.$queryRaw`SELECT id,email,role,"isActive" FROM "RestaurantUser" WHERE "restaurantId"=${restaurantId} AND role='OWNER' FOR UPDATE`;
  if (
    !user ||
    user.email !== agreement.recipient ||
    user.isActive ||
    (await tx.restaurantUser.count({ where: { restaurantId } })) !== 1 ||
    (await tx.moduleGrant.count({ where: { restaurantId } }))
  )
    throw blocked();
  const profile = await tx.restaurantProfile.findUnique({ where: { restaurantId } });
  const settings = await tx.restaurantSettings.findUnique({ where: { restaurantId } });
  if (
    !profile ||
    profile.primaryColor !== row.color ||
    profile.restaurantName !== row.name ||
    profile.currency !== quote.revision.currency ||
    profile.enabledFeatures !== '[]' ||
    !settings?.openingTime ||
    !settings.closingTime
  )
    throw blocked();
  if (!keys.every((key) => agreement.modules.includes(key) && quote.revision.modules.includes(key)))
    throw blocked();
  validateSet(graph(await tx.commercialModule.findMany()), keys);
  const now = await databaseTime(tx);
  const expiresAt = source === 'TRIAL' ? new Date(+now + config.trialDays * 86400000) : null;
  await tx.restaurant.update({ where: { id: restaurantId }, data: { status: 'ACTIVE' } });
  await tx.restaurantUser.update({ where: { id: user.id }, data: { isActive: true } });
  await changeGrants(
    tx,
    { action: 'grant', restaurantId, keys, source, configure: true, reason, expiresAt: expiresAt?.toISOString() },
    actorId,
    true
  );
  const result = await tx.activation.create({
    data: { onboardingId: row.id, restaurantId, actorId, source, reason, modules: keys, expiresAt },
  });
  await record(
    tx,
    actorId,
    leadId,
    'ACTIVATED',
    { activationId: result.id, revisionId, agreementId: agreement.id, source, keys },
    restaurantId
  );
  return { id: result.id };
}
