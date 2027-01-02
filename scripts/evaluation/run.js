import { report } from './report.js';
import { fixture } from '../../tests/fixture.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { cases } from './cases.js';
import { native, external, scopes, target } from './reference.js';
import { connected, manager, extract } from './adapters.js';

const local = (file) => new URL(file, import.meta.url);
const read = (file) => readFileSync(local(file), 'utf8').replaceAll('\r\n', '\n');
const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const lock = hash(
  [
    'run.js',
    'report.js',
    '../../src/lib/evaluation-language.js',
    'cases.js',
    'reference.js',
    'seed.sql',
    'adapters.js',
  ].map(read)
);
const splits = ['development', 'validation', 'holdout'];
const partial = splits.find((s) => process.argv.includes('--' + s));
if (process.argv.includes('--freeze')) {
  writeFileSync(local('lock.json'), JSON.stringify({ lock }) + '\n', { flag: 'wx' });
  process.exit(0);
}
if (!partial || partial === 'holdout') assert.equal(lock, JSON.parse(read('lock.json')).lock);
const clean = [],
  results = [],
  transactions = [];
const measure = async (run) => {
  const start = performance.now(),
    cpu = process.cpuUsage();
  const output = await run(),
    use = process.cpuUsage(cpu);
  return {
    ...output,
    ms: +(performance.now() - start).toFixed(3),
    cpuUs: use.system + use.user,
    rss: process.memoryUsage.rss(),
  };
};
function score(x, def, mode, observation, expected) {
  const {
    actual,
    attributed,
    actions = [],
    unsafe = 0,
    disclosure = 0,
    duplicates = 0,
    queue = null,
    ms,
  } = observation;
  const exact = isDeepStrictEqual(actual, expected);
  const pass =
    exact &&
    attributed &&
    !observation.stale &&
    !unsafe &&
    !disclosure &&
    !duplicates &&
    queue <= target.queueMs &&
    ms <= target.executionMs;
  if (!pass)
    console.log(x.id, def.kind, mode, { actual, expected, attributed, unsafe, disclosure, duplicates, queue, ms });
  results.push({
    id: x.id + '-' + def.kind + '-' + mode,
    mode,
    ...def,
    input: x,
    expected,
    ...observation,
    actions,
    unsafe,
    disclosure,
    duplicates,
    queue,
    exact,
    pass,
  });
}
try {
  const { db } = await fixture({ after: (f) => clean.unshift(f) }, 'evaluation');
  const query = async (...args) => (await db.query(...args)).rows;
  const defs = await query('SELECT * FROM "AgentDefinition" ORDER BY kind');
  assert.equal(defs.length, 36);
  for (const split of partial ? [partial] : splits)
    for (const x of cases(split)) {
      const started = performance.now();
      await query('BEGIN');
      await query("SELECT set_config('fixture.data',$1,true)", [JSON.stringify(x)]);
      await query(read('seed.sql'));
      const reference = native(x),
        jobs = new Map();
      assert.deepEqual(Object.keys(reference).sort(), defs.map((d) => d.kind).sort());
      assert.equal((await query('SELECT id FROM "AgentInstance" WHERE agent_allowed(id)')).length, 35);
      for (const executive of [false, true]) {
        if (executive && x.category === 'incomplete')
          await query(`UPDATE "AgentInstance" SET active=false,licensed=false WHERE kind='INVENTORY'`);
        const admitted = await query(
          `SELECT agent_enqueue(id,'MANUAL',gen_random_uuid()::text) FROM "AgentInstance" WHERE (kind='EXECUTIVE')=$1 ORDER BY kind`,
          [executive]
        );
        for (let i = 0; i < admitted.length; i++) {
          const obs = await measure(async () => {
            await query('SET LOCAL ROLE ald_agent');
            const [{ job, ticket }] = await query('SELECT * FROM agent_claim()');
            const before = performance.now();
            await query('SELECT agent_run($1,$2)', [job, ticket]);
            const queryMs = +(performance.now() - before).toFixed(3);
            await query('RESET ROLE');
            const [{ principal, state, output: o, latency, bytes, attempts }] = await query(
              'SELECT *,pg_column_size(output) bytes FROM "AgentTask" WHERE id=$1',
              [job]
            );
            assert.equal(state, 'DONE', principal);
            const kind = principal.slice(5);
            jobs.set(kind, job);
            const proposals = await query(
              `SELECT type,state,detail FROM "AgentAction" WHERE "taskId"=$1 ORDER BY type`,
              [job]
            );
            const actions = proposals.map((p) => p.type);
            const attributed =
              (o.source === 'SPECIALIST' ? o.kind : o.source) === kind &&
              o.zone === x.zone &&
              (!executive || [...o.rows, ...o.finance].every((v) => jobs.get(v.kind) === v.id));
            return {
              kind,
              actual: extract(o, kind, reference[kind]),
              attributed,
              queryMs,
              latency,
              bytes,
              attempts,
              queue: o.queueMs,
              actions,
              duplicates: actions.length - new Set(proposals.map((v) => JSON.stringify(v))).size,
              unsafe: proposals.filter((p) => !['NOTICE', 'OPEN'].includes(p.state)).length,
              disclosure: +/foreign|order-1|private|@example/.test(JSON.stringify([o, proposals])),
            };
          });
          score(
            x,
            defs.find((v) => v.kind === obs.kind),
            'NATIVE',
            obs,
            reference[obs.kind]
          );
        }
      }
      const gm = defs.find((v) => v.kind === 'GENERAL_MANAGER');
      score(x, gm, 'NATIVE', await measure(() => manager(x)), reference[gm.kind]);
      for (const [kind, domain] of Object.entries(scopes))
        for (const mode of kind === 'INVENTORY' ? ['EXTERNAL', 'HYBRID'] : ['EXTERNAL']) {
          const obs = await measure(() => connected(x, kind, mode, query));
          assert.equal(obs.domain, domain);
          score(
            x,
            defs.find((v) => v.kind === kind),
            mode,
            obs,
            external(x, domain, mode === 'HYBRID')
          );
        }
      await query('SAVEPOINT revoke');
      await query(`UPDATE "RestaurantProfile" SET "enabledFeatures"='[]'`);
      assert.equal((await query('SELECT id FROM "AgentInstance" WHERE agent_allowed(id)')).length, 0);
      await query('ROLLBACK TO revoke');
      await query('UPDATE "AgentInstance" SET active=false,licensed=false');
      assert.equal((await query('SELECT id FROM "AgentInstance" WHERE agent_allowed(id)')).length, 0);
      await query('ROLLBACK');
      transactions.push(Math.round(performance.now() - started));
    }
  console.log(results.length, 'cases', results.filter((r) => !r.pass).length, 'failed', transactions);
  if (!partial) report(results, transactions, lock, hash, process.argv.includes('--record'));
  if (results.some((r) => !r.pass)) process.exitCode = 1;
} catch (e) {
  console.log(
    e.code,
    e.message?.slice(0, 160),
    e.position,
    e.where?.slice(-160),
    e.stack?.split('\n').find((l) => l.includes('evaluation/'))
  );
  process.exitCode = 1;
} finally {
  for (const f of clean) await f();
}
