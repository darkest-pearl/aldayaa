export function sandbox(env = process.env) {
  const {
    PAYMENT_MODE: mode,
    PAYMENT_ENVIRONMENT: area,
    STRIPE_TEST_KEY: key,
    STRIPE_TEST_ACCOUNT: merchant,
    STRIPE_TEST_WEBHOOK: secret,
    APP_ORIGIN: origin,
    DATABASE_URL: url,
    PAYMENT_SANDBOX_ID: id,
  } = env;
  try {
    if (
      mode !== 'TEST' ||
      area !== 'ISOLATED' ||
      env.VERCEL_ENV === 'production' ||
      env.VERCEL_TARGET_ENV === 'production' ||
      (env.VERCEL && env.VERCEL_ENV !== 'preview') ||
      env.APP_ENV === 'production' ||
      ![id, key, secret, merchant, origin, url].every((v) => typeof v === 'string') ||
      !/^sk_test_[A-Za-z0-9]{24,}$/.test(key) ||
      !/^whsec_[A-Za-z0-9]{24,}$/.test(secret) ||
      !/^acct_[A-Za-z0-9]{6,}$/.test(merchant) ||
      !/^[a-f0-9]{32}$/.test(id)
    )
      return null;
    const databaseName = new URL(url).pathname.slice(1);
    const fixture =
      !env.VERCEL && env.COMMERCIAL_TEST_IPC === 'isolated' &&
      /^postgresql:\/\/runner_[a-f0-9]{32}@127\.0\.0\.1:\d+\/postgres$/.test(url);
    const port = Number(env.PAYMENT_CONTRACT_PORT);
    if (
      fixture
        ? !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !Number.isInteger(port) || port < 1 || port > 65535
        : env.PAYMENT_CONTRACT_PORT ||
          !/^aldayaa_sandbox_[a-z0-9_]+$/.test(databaseName) ||
          new URL(origin).protocol !== 'https:'
    )
      return null;
    if (new URL(origin).origin !== origin) return null;
    return { id, merchant, databaseName, key, secret, origin, port: fixture ? port : null };
  } catch {
    return null;
  }
}
export async function approved(db) {
  const c = sandbox();
  if (!c) return null;
  const [row] = await db.$queryRaw`SELECT id FROM "PaymentSandbox" WHERE id=${c.id} AND merchant=${c.merchant}
    AND "databaseName"=${c.databaseName} AND "databaseName"=current_database()`;
  return row ? c : null;
}
export function check(value, kind = 'IDENTITY_MISMATCH') {
  if (!value) throw Object.assign(Error('Payment requires review'), { kind });
}
export const scope = (c) => ({
  merchant: c.merchant,
  domain: 'PLATFORM',
  provider: 'stripe',
  providerMode: 'TEST',
});
export function incident(db, kind, reference) {
  return db.billingException.upsert({
    where: { kind_reference: { kind, reference } },
    create: { kind, reference },
    update: { lastSeen: new Date(), reviewedBy: null, reviewedAt: null },
  });
}
