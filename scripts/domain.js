import { resolveTxt } from 'node:dns/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { verifyOwnership } from '../src/lib/domains.js';
const [id, command] = process.argv.slice(2);
if (
  !id ||
  !['verify', 'activate'].includes(command) ||
  !process.env.DATABASE_URL ||
  !process.env.APP_ORIGIN?.startsWith('https://')
)
  throw Error('Explicit deployment configuration required');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 }) });
try {
  await verifyOwnership(db, id, resolveTxt, command === 'activate');
  console.info('Domain check complete');
} catch {
  console.error('Domain check failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
