import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { drain } from '../src/lib/delivery.js';

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 2 }) });
try {
  if (!process.env.DATABASE_URL || !process.env.DELIVERY_PRIVATE_KEY) throw Error();
  console.info('Delivery jobs processed', await drain(db));
} catch {
  console.error('Delivery worker unavailable');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
