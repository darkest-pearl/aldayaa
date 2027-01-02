import { retrieve, project } from './connector.js';

// A supervisor supplies a restricted local connection. No provider credentials or network adapter.
export async function synchronize(client, limit = 8) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 32) throw Error('Invalid limit');
  const [access] = (
    await client.query(`SELECT current_database()='postgres' AND
  pg_has_role(current_user,'ald_connector','USAGE') AND NOT EXISTS(SELECT FROM unnest(ARRAY['ald_agent','ald_web','ald_billing','ald_schema','ald_backup']) n WHERE pg_has_role(current_user,n,'MEMBER'))
 AND NOT (has_table_privilege(current_user,'"DataFeed"','SELECT') OR has_table_privilege(current_user,'"BookJournal"','INSERT') OR has_schema_privilege(current_user,'public','CREATE')) allowed`)
  ).rows;
  if (!access?.allowed) throw Error('Incorrect connector role');
  const results = [];
  for (let n = 0; n < limit; n++) {
    const { work } = (await client.query('SELECT public.feed_claim() work')).rows[0];
    if (!work) break;
    if (work.state) {
      results.push(work.state);
      continue;
    }
    const { job, feed, ticket } = work;
    job.observed = new Date(job.observed);
    let payload = null;
    try {
      const page = retrieve(job, feed, new Date(work.now));
      payload = {
        cursor: page.cursor,
        records: page.records,
        ...(page.done && { facts: project(job, feed.domain, page.records) }),
      };
    } catch {
      /* validation failure is retried under the database ceiling */
    }
    const { state } = (
      await client.query('SELECT public.feed_finish($1,$2,$3,$4) state', [feed.id, ticket, job.cursor, payload])
    ).rows[0];
    results.push(state);
  }
  return results;
}
