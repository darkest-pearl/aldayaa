import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { simulateNotices } from '../src/lib/operational-notices.js';
if (!process.env.NOTICE_DATABASE_URL) throw Error('Dedicated notice connection required');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.NOTICE_DATABASE_URL }) });
try {
  const [role] = await db.$queryRaw`SELECT current_user::text AS name`;
  if (role.name !== 'ald_notice') throw Error();
  const tenants =
    await db.$queryRaw`SELECT "restaurantId" FROM "OperationalNotice" WHERE (state IN ('PENDING','UNCERTAIN') AND "nextAttempt"<=now()) OR (state='SENDING' AND "leaseUntil"<=now()) GROUP BY 1 ORDER BY min("nextAttempt") LIMIT 20`;
  for (const { restaurantId } of tenants) await simulateNotices(db, restaurantId);
  await db.$queryRaw`SELECT public.expire_notices()`;
  console.log('Notice sweep complete');
} catch {
  console.error('Notice sweep failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
