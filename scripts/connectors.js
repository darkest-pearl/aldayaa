import pg from 'pg';
import { synchronize } from '../src/lib/connector-worker.js';

async function main() {
  const connectionString = process.env.CONNECTOR_DATABASE_URL;
  if (
    process.env.VERCEL ||
    process.env.APP_ENV === 'production' ||
    process.env.COMMERCIAL_TEST_IPC !== 'isolated' ||
    !/^postgresql:\/\/[a-z0-9_]+@127\.0\.0\.1:\d+\/postgres$/.test(connectionString)
  )
    throw Error();
  const client = new pg.Client({ connectionString, statement_timeout: 10000 });
  await client.connect();
  try {
    console.log('Synthetic connector results', await synchronize(client));
  } finally {
    await client.end();
  }
}
main().catch(() => {
  console.error('Synthetic connector unavailable. Check isolated runner and database role.');
  process.exitCode = 1;
});
