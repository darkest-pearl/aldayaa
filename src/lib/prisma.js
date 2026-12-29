import { PrismaPg } from '@prisma/adapter-pg';
import "server-only";
import { checkRelatedOwnership } from './related-ownership';
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({
      options: '-c timezone=UTC', connectionString: process.env.DATABASE_URL || 'postgresql://127.0.0.1:1/unconfigured',
      max: 5,
      connectionTimeoutMillis: 5000,
    }),
  }).$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          const result = await query(args);
          if (args?.include || (args?.select && Object.values(args.select).some(v => typeof v === 'object'))) {
            checkRelatedOwnership(result);
          }
          return result;
        },
      },
    },
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// Local evaluation is limited to an isolated loopback database with no
// connection-string override options. Do not expose connection material.
export function localEvaluationDatabase() {
  try {
    const db = new URL(process.env.DATABASE_URL);
    return ['postgresql:', 'postgres:'].includes(db.protocol) && db.hostname === '127.0.0.1' &&
      !!db.port && !db.search && !db.hash && db.pathname === '/postgres';
  } catch {
    return false;
  }
}
