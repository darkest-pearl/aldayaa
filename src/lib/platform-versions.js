import 'server-only';
import { z } from 'zod';
import { currencies } from './money';
import { databaseTime, record } from './commercial-identity';
import { invalid, blocked } from './module-policy';

const text = (max) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^<>\u0000]+$/);
const currencyPrice = new RegExp(
  '(?:' + currencies.join('|') + ')\\s*\\d|\\d\\s*(?:' + currencies.join('|') + ')',
  'i'
);
const marketing = (max) =>
  text(max).refine(
    (v) =>
      !currencyPrice.test(v) &&
      !/(?:https?:|javascript:|www\.|[$\u20ac\u00a3]|\d[.,]?\d*\s*(?:USD|AED|KWD)\b|\b(?:USD|AED|KWD)\s*\d)/i.test(
        v
      )
  );
const policy = { name: text(120), currency: z.enum(currencies), from: z.iso.date(), until: z.iso.date() };
const schemas = {
  TERMS: z.strictObject({ ...policy, text: text(12000).min(10) }),
  TAX: z.strictObject({ ...policy, basisPoints: z.number().int().min(0).max(10000) }),
  SETTINGS: z.strictObject({
    brand: marketing(100),
    contact: z.email(),
    support: z.email(),
    currency: z.enum(currencies),
    intervals: z
      .array(z.enum(['MONTHLY', 'ANNUAL']))
      .min(1)
      .max(2),
    validDays: z.number().int().min(1).max(180),
    trialDays: z.number().int().min(0).max(90),
    notifications: z.boolean(),
    maintenance: z.boolean(),
    policies: z.array(text(128)).min(2).max(100),
  }),
  WEBSITE: z.strictObject({
    heading: marketing(100),
    description: marketing(400),
    intro: marketing(700),
    services: marketing(1500),
    cta: marketing(45),
    contact: z.email(),
    seoTitle: marketing(100),
    seoDescription: marketing(200),
    faq: z.array(z.strictObject({ question: marketing(180), answer: marketing(500) })).max(12),
    stories: z.array(z.strictObject({ name: marketing(100), text: marketing(500), publish: z.boolean() })).max(8),
  }),
};
export async function published(db, kind) {
  return (await db.platformVersion.findFirst({ where: { kind, state: 'PUBLISHED' }, select: { data: true } }))
    ?.data;
}
async function checkSettings(tx, data) {
  const rows = await tx.platformVersion.findMany({ where: { id: { in: data.policies }, state: 'APPROVED' } });
  if (
    rows.length !== data.policies.length ||
    !['TAX', 'TERMS'].every((kind) => rows.some((v) => v.kind === kind && v.data.currency === data.currency))
  )
    invalid('Select approved terms and tax policies for the default currency');
}
export async function versionChange(tx, body, actorId) {
  const { kind, action, id } = body;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(8071)`;
  const library = ['TERMS', 'TAX'].includes(kind);
  const model = tx.platformVersion;
  const old = id && (await model.findFirst({ where: { id, kind } }));
  let version;
  if (action === 'save' || action === 'rollback') {
    if (action === 'rollback' && (library || old?.state !== 'RETIRED')) throw blocked();
    const parsed = schemas[kind].safeParse(action === 'save' ? body.data : old.data);
    if (!parsed.success)
      invalid('Check field ' + parsed.error.issues[0].path.join('.') + ' and remove links, HTML or pricing');
    const data = parsed.data;
    if (library && data.from >= data.until) invalid('Choose an end date after the effective date');
    if (kind === 'SETTINGS') await checkSettings(tx, data);
    const last = await model.findFirst({ where: { kind }, orderBy: { number: 'desc' } });
    version = await model.create({ data: { kind, data, actorId, number: (last?.number || 0) + 1 } });
  } else {
    if (!old || (action === 'retire' ? !library || old.state !== 'APPROVED' : old.state !== 'DRAFT'))
      throw blocked();
    if (kind === 'SETTINGS') await checkSettings(tx, old.data);
    if (!library) {
      const live = await model.findFirst({ where: { kind, state: 'PUBLISHED' } });
      if ((live?.id || null) !== body.expected) invalid('Published revision changed. Reload first.');
      await model.updateMany({ where: { kind, state: 'PUBLISHED' }, data: { state: 'RETIRED' } });
    }
    const state = action === 'retire' ? 'RETIRED' : library ? 'APPROVED' : 'PUBLISHED';
    version = await model.update({ where: { id }, data: { state } });
  }
  await record(tx, actorId, version.id, kind + '_' + version.state, { number: version.number, prior: id || null });
  return { id: version.id };
}

export async function availablePolicies(db) {
  const settings = await published(db, 'SETTINGS');
  if (!settings) return { policies: [] };
  const { intervals, currency, validDays, policies } = settings;
  const rows = await db.platformVersion.findMany({ where: { id: { in: policies }, state: 'APPROVED' }, take: 100 });
  return { defaults: { intervals, currency, validDays }, policies: rows };
}
export async function resolvePolicies(tx, input) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(8071)`;
  const settings = await published(tx, 'SETTINGS');
  const ids = [input.termsPolicyId, input.taxPolicyId];
  if (
    !settings ||
    settings.maintenance ||
    !settings.intervals.includes(input.interval) ||
    !ids.every((id) => settings.policies.includes(id))
  )
    invalid('Review active policy references and billing interval');
  const rows = await tx.platformVersion.findMany({ where: { id: { in: ids }, state: 'APPROVED' } });
  const now = await databaseTime(tx);
  const date = now.toISOString().slice(0, 10);
  function choose(kind, index) {
    const row = rows.find((v) => v.kind === kind && v.id === ids[index]);
    if (!row || row.data.currency !== input.currency || row.data.from > date || row.data.until <= date)
      invalid('Approved effective ' + kind + ' policy required for this currency');
    return row.data;
  }
  const terms = choose('TERMS', 0);
  const tax = choose('TAX', 1);
  return { termsVersion: terms.name, termsText: terms.text, taxLabel: tax.name, basisPoints: tax.basisPoints };
}
