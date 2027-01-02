'use client';
import { useState } from 'react';
import { catalog, domains, recommendations } from '../lib/integration-registry';
import s from './AgentCenter.module.css';

const names = {
  STOCK: ['Stock balances', 'أرصدة المخزون'],
  BUY: ['Supplier deliveries', 'توريدات الموردين'],
  BOOK: ['Approved balances', 'الأرصدة المعتمدة'],
  COVER: ['Staff coverage', 'تغطية الموظفين'],
  TABLES: ['Reservation capacity', 'سعة الحجوزات'],
  SALES: ['Sales & menu', 'المبيعات والقائمة'],
  AUTHORIZED: ['Authorized', 'مصرّح'],
  INSTALLED: ['Installed', 'مثبت'],
  SUSPENDED: ['Suspended', 'موقوف'],
  REVOKED: ['Revoked', 'ملغى'],
  READY: ['In progress', 'قيد المزامنة'],
  RETRY: ['Retry scheduled', 'إعادة المحاولة'],
  CANCELLED: ['Cancelled', 'ملغاة'],
  COMPLETE: ['Complete', 'مكتملة'],
  DEAD: ['Rejected · start again', 'مرفوضة · أعد البدء'],
};
const title = (k, t) => (names[k] ? t(...names[k]) : k);
const grid = 'grid gap-3 md:grid-cols-2';
function Platform({ db, tenants, t, send }) {
  const [key, set] = useState('*');
  const gate = db.gates.find((x) => x.id === key);
  return (
    <>
      <form
        key={key + gate?.revision}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          send({
            op: 'INTEGRATIONS',
            target: key === '*' ? '*' : key.startsWith('V:') ? key.split(':')[1] : key.slice(2),
            scope: key === '*' ? 'GLOBAL' : key.startsWith('V:') ? 'VERSION' : 'TENANT',
            revision: gate?.revision || 0,
            paused: !f.has('enabled'),
            daily: Number(f.get('daily')),
            maxRows: Number(f.get('rows')),
          });
        }}
      >
        <label>
          {t('Control scope', 'نطاق التحكم')}
          <select value={key} onChange={(e) => set(e.target.value)}>
            <option value="*">{t('All connections', 'جميع الاتصالات')}</option>
            {tenants.map((r) => (
              <option key={r.id} value={'R:' + r.id}>
                {r.name}
              </option>
            ))}
            {catalog.map((x) => (
              <option key={x.provider} value={'V:' + x.provider + ':1'}>
                {x.provider} v1
              </option>
            ))}
          </select>
        </label>
        <div className={grid}>
          <label>
            {t('Daily jobs per restaurant', 'المهام اليومية للمطعم')}
            <input type="number" name="daily" required min="0" max="200" defaultValue={gate?.daily ?? 10} />
          </label>
          <label>
            {t('Rows per sync', 'السجلات لكل مزامنة')}
            <input type="number" name="rows" required min="1" max="256" defaultValue={gate?.maxRows ?? 32} />
          </label>
        </div>
        <label>
          <input type="checkbox" name="enabled" defaultChecked={gate && !gate.paused} />{' '}
          {t('Allow simulations in this scope', 'السماح بالمحاكاة ضمن النطاق')}
        </label>
        <p>
          {t(
            'All three scopes must allow access. Changes invalidate earlier snapshots.',
            'يلزم السماح في النطاقات الثلاثة. التغيير يبطل اللقطات السابقة.'
          )}
        </p>
        <button className={s.primary}>{t('Apply controls', 'تطبيق الضوابط')}</button>
      </form>
      <h3>{t('Jobs and rows processed', 'المهام والسجلات المعالجة')}</h3>
      {db.stats.map((x) => (
        <p key={x.state}>
          {title(x.state, t)} · {x.jobs} / {x.records}
        </p>
      ))}
      <details>
        <summary>{t('Recent events', 'أحدث الأحداث')}</summary>
        {db.events.map((x) => (
          <p key={x.id}>
            <bdi>
              {x.createdAt} · {x.scope} · {x.operation}
            </bdi>
          </p>
        ))}
      </details>
    </>
  );
}
function Feed({ f, data, send, t, label }) {
  const call = (body) => send({ action: 'INTEGRATION', id: f.id, revision: f.revision, ...body });
  const access = (state) => call({ op: 'ACCESS', state });
  const active = f.jobs.find((j) => ['READY', 'RETRY'].includes(j.state));
  return (
    <article>
      <h3>
        {title(f.domain, t)} · {f.provider} v1
      </h3>
      <p>
        <bdi>{f.id}</bdi> · {title(f.state, t)}
      </p>
      {['INSTALLED', 'SUSPENDED'].includes(f.state) && (
        <button onClick={() => access('AUTHORIZED')}>
          {t('Authorize summary reads', 'السماح بقراءة الملخصات')}
        </button>
      )}
      {f.state==='AUTHORIZED'&&<details data-clock=""><summary>{t('Background sync','مزامنة الخلفية')} · {f.schedule?.status||'OFF'}</summary>
       {f.schedule&&<p>{t('Due','الموعد')} <bdi>{f.schedule.due}</bdi> · {t('Retries and failures','المحاولات والإخفاقات')} {f.schedule.failures} · {t('Lease attempts','محاولات الحجز')} {f.schedule.attempts}</p>}
       <form onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);call({op:'SCHEDULE',version:f.schedule?.revision||0,enabled:!f.schedule?.enabled,minutes:Number(fd.get('minutes')),size:Number(fd.get('size'))})}}>
       <label>{t('Frequency in minutes','التكرار بالدقائق')}<input type="number" min="5" max="10080" name="minutes" defaultValue={f.schedule?.minutes||60} required/></label>
       <label>{t('Synthetic records','سجلات تجريبية')}<input type="number" min="1" max="256" name="size" defaultValue={f.schedule?.size||32} required/></label>
       <button>{f.schedule?.enabled?t('Stop schedule','إيقاف الجدول'):t('Authorize supervised sync','تصريح المزامنة المراقبة')}</button></form></details>}
      {f.state === 'AUTHORIZED' && <button onClick={() => access('SUSPENDED')}>{t('Suspend', 'تعليق')}</button>}
      <button onClick={() => access(f.state === 'REVOKED' ? 'RETIRED' : 'REVOKED')}>
        {f.state === 'REVOKED' ? t('Retire', 'إخراج من الخدمة') : t('Revoke permanently', 'إلغاء نهائياً')}
      </button>
      <p>
        {t('Last success', 'آخر نجاح')} · <bdi>{f.lastSuccess || '—'}</bdi>
      </p>
      {!f.enabled ? (
        <p>{t('Waiting for authorization and platform controls', 'بانتظار التصريح وضوابط المنصة')}</p>
      ) : (
        <>
          <strong>
            {f.fresh ? t('Current evidence', 'أدلة حديثة') : t('Fresh complete sync required', 'يلزم تحديث مكتمل')}
          </strong>
          {f.matched != null && (
            <p>
              {f.matched
                ? t('Stock matched', 'المخزون متطابق')
                : t(
                    'Conflict · check SKU, units, balance and minimum before hybrid use.',
                    'تعارض · راجع رمز الصنف والوحدات والرصيد والحد الأدنى قبل الاستخدام الهجين.'
                  )}
            </p>
          )}
          {!active && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                call({
                  op: 'SYNC',
                  size: Number(form.get('size')),
                  scenario: form.get('scenario'),
                  delta: form.has('delta'),
                });
              }}
            >
              <label>
                {t('Synthetic rows', 'سجلات تجريبية')}
                <input type="number" required name="size" min="1" max="256" defaultValue={f.jobs[0]?.size || 16} />
              </label>
              <label>
                {t('Simulation', 'المحاكاة')}
                <select name="scenario">
                  <option value="NORMAL">{t('Valid snapshot', 'لقطة سليمة')}</option>
                  <option value="RETRY">{t('Temporary outage', 'انقطاع مؤقت')}</option>
                  <option value="PARTIAL">{t('Incomplete data', 'بيانات ناقصة')}</option>
                  {f.domain === 'STOCK' && <option value="CONFLICT">{t('Conflict', 'تعارض')}</option>}
                </select>
              </label>
              {f.current && (
                <label>
                  <input type="checkbox" name="delta" />
                  {t('Incremental, same day and size', 'تزايدي بنفس اليوم والحجم')}
                </label>
              )}
              <button>{t('Queue sync', 'إدراج مزامنة')}</button>
            </form>
          )}
          {active && f.schedule?.job!==active.id && (
            <button
              className={s.primary}
              onClick={() => call({ op: 'PAGE', job: active.id, cursor: active.cursor })}
            >
              {t('Read next page', 'قراءة الصفحة التالية')}
            </button>
          )}
          {f.fresh &&
            data.passes
              .filter((p) => p.live && p.bound && p.connection?.domain === f.domain)
              .map((p) => {
                const a = data.instances.find((x) => x.passId === p.id);
                return (
                  a && (
                    <button
                      key={p.id}
                      disabled={p.connection.mode === 'HYBRID' && !f.matched}
                      onClick={() => call({ op: 'LINK', batch: f.current, agent: a.id, agentRevision: a.revision })}
                    >
                      {t('Use this snapshot and activate', 'اعتماد هذه اللقطة وتفعيل')} · {label(a.kind)}
                    </button>
                  )
                );
              })}
        </>
      )}
      {active && f.schedule?.job!==active.id && (
        <button onClick={() => call({ op: 'CANCEL_SYNC', job: active.id })}>
          {t('Cancel job', 'إلغاء المهمة')}
        </button>
      )}
      {f.jobs.map((j) => (
        <p key={j.id}>
          #{j.sequence} · {title(j.state, t)} · {j.cursor}/{j.base ? Math.ceil(j.size / 4) : j.size} · {j.scenario}{' '}
          {j.state === 'RETRY' && j.due}
        </p>
      ))}
    </article>
  );
}
export default function IntegrationCenter({ data, send, t, label }) {
  const db = data.integrations;
  const [choice, select] = useState('INVENTORY');
  const schema = catalog.find((x) => x.provider === choice);
  if (!db) return null;
  return (
    <details
      id="integrations" data-integrations=""
      dir={t('ltr', 'rtl')}
      className="my-4 rounded-xl border border-emerald-900/20 bg-white p-4"
    >
      <summary className="cursor-pointer font-semibold">{t('Integration Center', 'مركز التكامل')}</summary>
      <p>
        {t(
          'Local evaluation only · suspend the active source before authorizing another in the same domain · read-only daily summaries · complete within 60 minutes · 16 rows per page. Each new snapshot needs explicit linking.',
          'تقييم محلي فقط · علّق المصدر النشط قبل اعتماد مصدر آخر لنفس المجال · ملخصات يومية للقراءة فقط · صلاحية ساعة · ١٦ سجلاً لكل صفحة. اربط كل لقطة جديدة صراحة.'
        )}
      </p>
      <p>
        {t(
          'Revocation blocks use. Audit records and evidence remain until the isolated database is discarded.',
          'الإلغاء يمنع الاستخدام. تبقى الأدلة وسجلات التدقيق حتى حذف قاعدة الاختبار.'
        )}
      </p>
      <label>
        {t('First-party simulator', 'المحاكي الداخلي')}
        <select value={choice} onChange={(e) => select(e.target.value)}>
          {catalog.map((x) => (
            <option value={x.provider} key={x.provider}>
              {x.provider} · {x.provider === 'FILE' ? t('Structured file', 'ملف منظم') : title(x.schemas[0], t)}
            </option>
          ))}
        </select>
      </label>
      <p>
        v1 · {schema.scope} · {t('Temporary test signature', 'توقيع تجريبي مؤقت')} · {schema.fields.join(' · ')}
      </p>
      {schema.schemas.map((k) => (
        <div key={k}>
          <p>
            {title(k, t)} · <bdi>{domains[k].join(' · ')}</bdi>
          </p>
          {db.feeds && (
            <button
              onClick={() =>
                send({ action: 'INTEGRATION', op: 'INSTALL', domain: k, provider: choice, version: 1 })
              }
            >
              {t('Install', 'تثبيت')} · {title(k, t)}
            </button>
          )}
        </div>
      ))}
      {db.feeds ? (
        <div className={grid}>
          {db.feeds.map((f) => (
            <Feed key={f.id} {...{ f, t, data, send, label }} />
          ))}
        </div>
      ) : (
        <Platform {...{ db, t, send }} tenants={data.tenants} />
      )}
    </details>
  );
}
export function ConnectedReport({ facts: f, t }) {
  return (
    <article>
      <h3>
        {f.issues
          ? t(...recommendations[f.recommendation])
          : t('Monitor · no exceptions in this sample', 'متابعة · لا استثناءات في العينة')}
      </h3>
      <p>
        {t('Human review required', 'مراجعة بشرية مطلوبة')} · {f.issues} {t('signals across', 'إشارات ضمن')}{' '}
        {f.sample} {t('records', 'سجلات')}
      </p>
      <p>
        {title(f.domain, t)} · {f.provider} v{f.edition} · #{f.sequence} · <bdi>{f.batch}</bdi>
      </p>
      <p>
        {f.mode} · {f.from} · {f.zone} · {f.observed}
      </p>
    </article>
  );
}
