import pg from 'pg';
import { drain } from '../src/lib/agent-worker.js';
let client;
try {
  const url = new URL(process.env.AGENT_DATABASE_URL);
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.password ||
    url.search ||
    url.hash ||
    !/^\/[\w-]+$/.test(url.pathname)
  )
    throw Error();
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  client = new pg.Client({
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    ssl: local ? false : { rejectUnauthorized: true },
    connectionTimeoutMillis: 4000,
    statement_timeout: 9000,
    lock_timeout: 1500,
    application_name: 'agent-pass',
  });
  await client.connect();
  const {
    rows: [session],
  } =
    await client.query(`SELECT current_user=session_user AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls) AND NOT EXISTS(
 SELECT FROM pg_auth_members m WHERE m.member=r.oid AND m.roleid<>'ald_agent'::regrole) ok FROM pg_roles r WHERE rolname=session_user`);
  if (!session.ok) throw Error();
  console.log(await drain(client));
} catch {
  console.error('Agent pass unavailable. Check dedicated identity, database and timeouts.');
  process.exitCode = 1;
} finally {
  await client?.end().catch(() => {});
}
