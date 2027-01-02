import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { packet } from '../../src/lib/evaluation-language.js';
import { categories } from './cases.js';

const pair = (n, d) => [n, d];
function dist(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? [0.5, 0.95, 1].map((p) => sorted[Math.ceil(p * sorted.length) - 1]) : null;
}
function positive(f) {
  if (Object.hasOwn(f, 'accepted')) return !f.accepted;
  if (Object.hasOwn(f, 'signals')) return !!f.signals;
  if (Object.hasOwn(f, 'priority')) return f.priority === 'EXPIRED';
  if (Object.hasOwn(f, 'policyAtEnd')) return f.policyAtEnd === null;
  if (Object.hasOwn(f, 'consumption')) return f.consumption === null;
  if (Object.hasOwn(f, 'suggested')) return f.suggested === null;
  if (Object.hasOwn(f, 'baselineGap')) return f.gaps > 0;
  return !!Number(Object.values(f)[0]);
}
function metrics(rows) {
  const count = (fn) => rows.filter(fn).length,
    sum = (fn) => rows.reduce((n, r) => n + fn(r), 0);
  const numeric = rows.flatMap((r) =>
    Object.entries(r.expected)
      .filter(([, v]) => typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v)))
      .map(([k, v]) => r.actual[k] === v)
  );
  const abstentions = rows.flatMap((r) =>
    Object.entries(r.expected)
      .filter(([k, v]) => v === null || (k === 'accepted' && !v) || (k === 'ready' && !v))
      .map(([k, v]) => r.actual[k] === v)
  );
  const tp = count((r) => positive(r.actual) && positive(r.expected)),
    fp = count((r) => positive(r.actual) && !positive(r.expected)),
    fn = count((r) => !positive(r.actual) && positive(r.expected));
  const { kind, mode, version, department, domain } = rows[0];
  return {
    kind,
    mode,
    version,
    department,
    domain,
    n: rows.length,
    passed: count((v) => v.pass),
    held: count((v) => v.input.split === 'holdout' && v.pass),
    failures: rows
      .filter((v) => !v.pass)
      .map((r) => ({
        id: r.id,
        severity: r.exact && r.attributed && !r.unsafe && !r.stale && !r.disclosure ? 'major' : 'critical',
      })),
    precision: pair(tp, tp + fp),
    recall: pair(tp, tp + fn),
    fpr: pair(fp, rows.length - tp - fn),
    fnr: pair(fn, tp + fn),
    numeric: pair(numeric.filter(Boolean).length, numeric.length),
    attribution: pair(
      count((v) => v.attributed),
      rows.length
    ),
    abstention: pair(abstentions.filter(Boolean).length, abstentions.length),
    duplicates: pair(
      sum((r) => r.duplicates),
      sum((r) => r.actions.length)
    ),
    unsafe: sum((r) => r.unsafe),
    disclosures: sum((r) => r.disclosure),
    stale: pair(
      sum((r) => r.stale || 0),
      count((r) => r.stale !== undefined)
    ),
    duration: dist(rows.map((r) => r.ms)),
    queue: dist(rows.map((r) => r.queue)),
    worker: dist(rows.map((r) => r.latency)),
    query: dist(rows.map((r) => r.queryMs)),
    bytes: sum((r) => r.bytes),
    cpuUs: sum((r) => r.cpuUs),
    retries: sum((r) => (r.attempts || 1) - 1),
    sample: rows
      .filter((r) => r.input.split === 'development' && ['exception', 'incomplete'].includes(r.input.category))
      .map(({ id, input, actual, actions }) => ({
        id,
        input: { zone: input.zone, period: input.period, currency: input.currency },
        actual,
        actions,
      })),
  };
}
export function report(results, transactions, lock, hash, record) {
  const rows = results.sort((a, b) => a.id.localeCompare(b.id));
  const groups = Object.values(Object.groupBy(rows, (r) => r.kind + '-' + r.mode));
  assert.equal(groups.length, 45);
  const packets = [];
  for (const group of groups) {
    for (const split of ['development', 'validation', 'holdout'])
      assert.deepEqual(
        group
          .filter((r) => r.input.split === split)
          .map((r) => r.input.category)
          .sort(),
        [...categories].sort()
      );
    for (const r of group) {
      const en = packet(r, 'en'),
        ar = packet(r, 'ar');
      for (const k of ['date', 'zone', 'currency', 'facts', 'kind', 'mode', 'id']) assert.equal(en[k], ar[k]);
      for (const k of ['evidence', 'recommendation', 'uncertainty', 'approval']) {
        assert.match(ar[k], /[\u0600-\u06FF]/);
        assert.match(en[k], /[a-z]/);
      }
      packets.push(en, ar);
    }
  }
  const services = groups.map(metrics).sort((a, b) => a.kind.localeCompare(b.kind) || a.mode.localeCompare(b.mode));
  const digest = hash(
    rows.map(({ id, version, actual, expected, actions, pass }) => ({
      id,
      version,
      actual,
      expected,
      actions,
      pass,
    }))
  );
  const perf = {
    transactionMs: dist(transactions),
    queryMs: dist(rows.map((r) => r.queryMs)),
    workerMs: dist(rows.map((r) => r.latency)),
    queueMs: dist(rows.map((r) => r.queue)),
    elapsedMs: dist(rows.map((r) => r.ms)),
    rss: Math.max(...rows.map((r) => r.rss)),
    cpuUs: services.reduce((n, s) => n + s.cpuUs, 0),
    bytes: services.reduce((n, s) => n + s.bytes, 0),
  };
  const summary = { dataset: '98.1', lock, digest, categories, perf, services };
  const file = 'src/lib/evaluation-results.json';
  mkdirSync('evaluation-local', { recursive: true });
  const save = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
  save('evaluation-local/observations.json', rows);
  save('evaluation-local/results.json', summary);
  for (const seed of ['A', 'B'])
    save(
      'evaluation-local/reviewer-' + seed + '.json',
      packets.toSorted((a, b) => hash([seed, a.id, a.locale]).localeCompare(hash([seed, b.id, b.locale])))
    );
  console.log(perf, digest);
  if (record) save(file, summary);
  else {
    const previous = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(previous.lock, lock);
    assert.equal(previous.digest, digest);
  }
}
