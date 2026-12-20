import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

// Use exactly the migration's SELECT, even before either Batch 77 migration exists.
const view = readFileSync(new URL('../prisma/migrations/20261216010000_tenant_integrity_report/migration.sql', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const query = view.split('CREATE VIEW "TenantIntegrityCounts" AS\n')[1]?.trim();
if (!query?.startsWith('SELECT ')) throw new Error('Missing integrity query');

export async function auditTenantIntegrity(client) {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await client.query("SET LOCAL statement_timeout = '60s'");
    const { rows } = await client.query(query);
    const findings = rows.filter(row => Number(row.affected) > 0);
    return {
      checks: rows.length,
      blocked: findings.some(row => row.check_name !== 'PaymentProviderEvent.unattributed'),
      findings,
    };
  } finally {
    await client.query('ROLLBACK');
  }
}

export function auditConnection(input) {
  // Never inherit DATABASE_URL or a libpq service. No URL options or remote hosts.
  const url = new URL(input);
  if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' || !url.port ||
      !/^\/(?:[a-z0-9_]+_test|postgres)$/.test(url.pathname) || !url.username ||
      url.search || url.hash || (url.pathname === '/postgres' && !/^runner_[a-f0-9]{32}$/.test(url.username))) {
    throw new Error('Use an isolated loopback test database');
  }
  return { connectionString: input, ssl: false, connectionTimeoutMillis: 5000 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let client;
  try {
    client = new pg.Client(auditConnection(process.env.TENANT_AUDIT_DATABASE_URL));
    await client.connect();
    const report = await auditTenantIntegrity(client);
    console.log(JSON.stringify(report, null, 2));
    if (report.blocked) process.exitCode = 2;
  } catch {
    console.error('Integrity audit unavailable. Check TENANT_AUDIT_DATABASE_URL and the Batch 76 test schema.');
    process.exitCode = 1;
  } finally {
    await client?.end();
  }
}
