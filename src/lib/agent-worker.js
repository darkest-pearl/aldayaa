// One bounded pass. No web runtime, model, provider, or tenant credentials.
export async function drain(client, limit = 32) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 32) throw Error('Invalid batch size');
  const {
    rows: [role],
  } = await client.query(`SELECT pg_has_role(current_user,'ald_agent','USAGE') AND NOT
 (has_table_privilege(current_user,'"Restaurant"','SELECT') OR has_table_privilege(current_user,'"AgentTask"','SELECT')
 OR has_schema_privilege(current_user,'public','CREATE') OR pg_has_role(current_user,'ald_billing','MEMBER')
 OR pg_has_role(current_user,'ald_web','MEMBER')) AS ok`);
  if (!role?.ok) throw Error('Incorrect worker role');
  const stats = { scanned: 0, claimed: 0, completed: 0, uncompleted: 0 };
  for (let n = 0; n < limit; n++) {
    if (!(await client.query('SELECT public.agent_tick() due')).rows[0].due) break;
    stats.scanned++;
  }
  for (let n = 0; n < limit; n++) {
    const [task] = (await client.query('SELECT * FROM public.agent_claim()')).rows;
    if (!task) break;
    stats.claimed++;
    if (
      task.ticket &&
      (await client.query('SELECT public.agent_run($1,$2) state', [task.job, task.ticket])).rows[0].state === 'DONE'
    )
      stats.completed++;
    else stats.uncompleted++;
  }
  return stats;
}
