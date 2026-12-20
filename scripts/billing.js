import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { reconcile } from '../src/lib/billing-worker.js';
const db = new PrismaClient({
  adapter: new PrismaPg({
    options: '-c timezone=UTC',
    connectionString: process.env.DATABASE_URL,
    max: 2,
    connectionTimeoutMillis: 5000,
  }),
});
try {
  console.info('Sandbox billing jobs processed', await reconcile(db));
} catch {
  console.error('Sandbox reconciliation unavailable');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
