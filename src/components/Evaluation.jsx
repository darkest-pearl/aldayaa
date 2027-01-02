'use client';
import { useState } from 'react';
import { drivers, bundles, simulate } from '../lib/economics';
import { currencies } from '../lib/money';
import { packet } from '../lib/evaluation-language';
import { observationFields, periods, outcomes } from '../lib/pilot-fields';
import s from './AgentCenter.module.css';

const key = (r) => r.kind + '/' + r.mode;
const ratios = {
  precision: ['Precision', 'الدقة'],
  recall: ['Recall', 'الاسترجاع'],
  numeric: ['Numeric agreement', 'التطابق الرقمي'],
  attribution: ['Attribution', 'نسبة المصدر'],
  abstention: ['Abstention', 'الامتناع'],
  fpr: ['False positives', 'إيجابيات خاطئة'],
  fnr: ['Misses', 'حالات فائتة'],
  duplicates: ['Duplicate proposals', 'مقترحات مكررة'],
  stale: ['Stale accepted', 'قبول بيانات قديمة'],
};
const outputs = {
  admitted: ['Admitted', 'المقبول للتنفيذ'],
  unserved: ['Above allowance', 'فوق الحصة'],
  failed: ['Failed', 'فشل'],
  retries: ['Retries', 'إعادة المحاولة'],
  completed: ['Completed', 'مكتمل'],
  accepted: ['Accepted recommendations', 'التوصيات المقبولة'],
  records: ['Retained records', 'سجلات محفوظة'],
  model: ['Model per site', 'النموذج لكل موقع'],
  support: ['Human time per site', 'الوقت البشري لكل موقع'],
  incremental: ['Increment per service per site', 'الزيادة لكل خدمة وموقع'],
  shared: ['Shared cost', 'التكلفة المشتركة'],
  variable: ['Variable cost', 'التكلفة المتغيرة'],
  cost: ['Total cost', 'إجمالي التكلفة'],
  receipt: ['Discounted sales', 'المبيعات بعد الخصم'],
  contribution: ['Gross contribution', 'المساهمة الإجمالية'],
  marginBp: ['Margin (bp)', 'الهامش بنقاط الأساس'],
  afterShared: ['After shared costs', 'بعد التكاليف المشتركة'],
  breakEven: ['Break-even sites', 'مواقع التعادل'],
  perRestaurant: ['Cost per site', 'تكلفة الموقع'],
  perAdmission: ['Per admission', 'لكل مهمة مقبولة'],
  perCompletion: ['Per completion', 'لكل إنجاز'],
  perAcceptance: ['Per accepted recommendation', 'لكل توصية مقبولة'],
};
function Planner({ services, t }) {
  const [result, set] = useState(null);
  return (
    <details>
      <summary>{t('Commercial scenarios', 'السيناريوهات التجارية')}</summary>
      <p>
        {t(
          'Private simulation only. Enter whole minor units, counts and basis points (100 bp = 1%). Use explicit zeros. Price and onboarding apply once per term. Other inputs are monthly. Demand is per site across all selected services.',
          'محاكاة خاصة فقط. أدخل وحدات نقدية صغرى وأعداداً ونقاط أساس صحيحة (١٠٠ نقطة = ١٪). أدخل الأصفار صراحة. السعر والتهيئة مرة لكل مدة وبقية المدخلات شهرية. الطلب للموقع عبر جميع الخدمات المحددة.'
        )}
      </p>
      <form
        onChange={() => set(null)}
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          try {
            set(
              simulate(
                Object.fromEntries(values),
                services.filter((r) => values.getAll('members').includes(key(r)))
              )
            );
          } catch {
            set(false);
          }
        }}
      >
        <label>
          {t('Services in this plan', 'الخدمات في الخطة')}
          <select name="members" multiple required size={5}>
            {services.map((r) => (
              <option key={key(r)}>{key(r)}</option>
            ))}
          </select>
        </label>
        <div className={s.evidence}>
          <label>
            {t('Assumption revision', 'إصدار الافتراضات')}
            <input name="revision" required maxLength={32} pattern="[A-Za-z0-9.\-]+" />
          </label>
          <label>
            {t('Package', 'الباقة')}
            <select name="bundle">
              {Object.entries(bundles).map(([k, v]) => (
                <option value={k} key={k}>
                  {t(...v)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Currency', 'العملة')}
            <select name="currency">
              {currencies.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            {t('Term', 'المدة')}
            <select name="term">
              <option value="monthly">{t('Monthly', 'شهري')}</option>
              <option value="annual">{t('Annual', 'سنوي')}</option>
            </select>
          </label>
          {Object.entries(drivers).map(([k, v]) => (
            <label key={k}>
              {t(...v)}
              <input required type="number" min="0" max="999999999999" name={k} />
            </label>
          ))}
        </div>
        <button>{t('Compare costs', 'مقارنة التكاليف')}</button>
      </form>
      {result === false && (
        <p role="alert">
          {t(
            'Check services, allowance, sites, rates and demand order. Standalone requires one external service.',
            'تحقق من الخدمات والحصة والمواقع والنسب وترتيب الطلب. يتطلب الاشتراك المستقل خدمة خارجية واحدة.'
          )}
        </p>
      )}
      {result && (
        <div role="status">
          <h3>
            <bdi>
              {result.revision} · {result.currency}
            </bdi>
          </h3>
          <p>
            {t(
              'Counts are per site. Contribution excludes shared costs. No provider charges or company profit measured.',
              'الأعداد لكل موقع. المساهمة تستثني التكاليف المشتركة. لم تقس رسوم المزود أو ربح الشركة.'
            )}
          </p>
          <div className={s.evidence}>
            {result.outputs.map((r) => (
              <div key={r.band}>
                <h3>{t(...drivers[r.band])}</h3>
                <dl>
                  {Object.entries(outputs).map(([k, v]) => (
                    <div key={k}>
                      <dt>{t(...v)}</dt>
                      <dd>
                        <bdi>{r[k]?.toString() ?? '—'}</bdi>
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </div>
      )}
    </details>
  );
}
function Observations({ services, records, t, send }) {
  return (
    <details>
      <summary>{t('Pilot evidence register', 'سجل أدلة التجربة')}</summary>
      <p>
        {t(
          'Requires separate owner authorization. Use only opaque 32-character uppercase hexadecimal references. Enter matched aggregate observations once per source. No personal data.',
          'يتطلب تفويضاً منفصلاً من المالك. استخدم مراجع مبهمة من ٣٢ رمزاً ست عشرياً بأحرف كبيرة. سجل الإجماليات المتطابقة مرة واحدة لكل مصدر دون بيانات شخصية.'
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          for (const k in observationFields) data[k] = Number(data[k]);
          send({ op: 'OBSERVE', ...data });
        }}
      >
        <div className={s.evidence}>
          <label>
            {t('Service', 'الخدمة')}
            <select name="service">
              {services.map((r) => (
                <option key={key(r)}>{key(r)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('Outcome', 'المؤشر')}
            <select name="outcome">
              {Object.entries(outcomes).map(([k, v]) => (
                <option value={k} key={k}>
                  {t(...v)}
                </option>
              ))}
            </select>
          </label>
          {['protocol', 'evidence'].map((k) => (
            <label key={k}>
              {k === 'protocol'
                ? t('Authorization reference', 'مرجع التفويض')
                : t('Evidence reference', 'مرجع الدليل')}
              <input name={k} required pattern="[A-F0-9]{32}" />
            </label>
          ))}
          {Object.entries(periods).map(([k, v]) => (
            <label key={k}>
              {t(...v)}
              <input type="date" required name={k} />
            </label>
          ))}
          {Object.entries(observationFields).map(([k, v]) => (
            <label key={k}>
              {t(...v)}
              <input type="number" min="0" required name={k} />
            </label>
          ))}
        </div>
        <button>{t('Submit for independent review', 'إرسال لمراجعة مستقلة')}</button>
      </form>
      {records.map(({ data, independent, decision }) => (
        <details key={data.evidence}>
          <summary>
            <bdi>
              {data.service} · {data.evidence} · {decision ?? t('Pending', 'قيد المراجعة')}
            </bdi>
          </summary>
          <p>
            {t(...outcomes[data.outcome])} · <bdi>{data.protocol}</bdi>
          </p>
          {Object.entries({ ...periods, ...observationFields }).map(([k, v]) => (
            <p key={k}>
              {t(...v)} · <bdi>{data[k]}</bdi>
            </p>
          ))}
          {independent &&
            !decision &&
            ['VERIFY_OBSERVATION', 'REJECT_OBSERVATION'].map((op, i) => (
              <button key={op} onClick={() => send({ op, evidence: data.evidence })}>
                {i ? t('Reject', 'رفض') : t('Verify observation', 'تأكيد الرصد')}
              </button>
            ))}
        </details>
      ))}
    </details>
  );
}
export default function Evaluation({ evaluation, t, send, label }) {
  const [index, choose] = useState(0);
  if (!evaluation) return null;
  const { services, records, dataset } = evaluation;
  const row = services[index];
  return (
    <details className={s.surface} id="evaluation">
      <summary>{t('Service evaluation and pilot readiness', 'تقييم الخدمات وجاهزية التجربة')}</summary>
      <p>
        {t(
          'Source implemented · Internal synthetic checks only · Pilot blocked',
          'تم التنفيذ · اختبارات اصطناعية داخلية فقط · التجربة معلقة'
        )}
      </p>
      <label>
        {t('Service and mode', 'الخدمة والنمط')}
        <select value={index} onChange={(e) => choose(Number(e.target.value))}>
          {services.map((r, i) => (
            <option key={key(r)} value={i}>
              {label(r.kind)} · {r.mode} · {r.passed}/{r.n}
            </option>
          ))}
        </select>
      </label>
      <section data-result={key(row)}>
        <h3>
          <bdi>
            {key(row)} v{row.version} · {row.domain}
          </bdi>
        </h3>
        <p>
          {t(
            'Only listed modes are supported. Standalone reviews summaries only. Hybrid requires an exact stock match.',
            'الأنماط المدرجة فقط مدعومة. المراجعة المستقلة للملخصات فقط. يتطلب النمط الهجين تطابق المخزون.'
          )}
        </p>
        <p>
          {dataset} · {row.passed}/{row.n} · {t('Held out', 'المحجوز')} {row.held}/6 ·{' '}
          {row.failures.length
            ? t('Remediation required', 'مطلوب تصحيح')
            : t('No open scenario failures', 'لا إخفاقات مفتوحة')}
        </p>
        {row.failures.map((f) => (
          <p key={f.id}>
            {f.severity} · {f.id}
          </p>
        ))}
        <p>
          {t(
            'Three cases each for normal, exceptional, incomplete, ambiguous, conflicting and adversarial contexts. Paired English and Arabic checks.',
            'ثلاث حالات لكل سياق عادي واستثنائي وناقص وملتبس ومتعارض وعدائي. فحوص متقابلة بالعربية والإنجليزية.'
          )}
        </p>
        <dl className={s.evidence}>
          {Object.entries(ratios).map(([k, v]) => (
            <div key={k}>
              <dt>{t(...v)}</dt>
              <dd>
                <bdi>{row[k][1] ? row[k].join('/') : '—'}</bdi>
              </dd>
            </div>
          ))}
        </dl>
        <p>
          {t('Prohibited actions / disclosures', 'إجراءات محظورة / إفصاحات')}{' '}
          <bdi>
            {row.unsafe} / {row.disclosures}
          </bdi>
        </p>
        <p>
          {t(
            'Elapsed and queued ms (median, p95, max)',
            'المدة والانتظار بالمللي ثانية (الوسيط والمئين ٩٥ والأقصى)'
          )}{' '}
          <bdi>
            {row.duration.join(' / ')} · {row.queue?.join(' / ') ?? '—'}
          </bdi>
        </p>
        <p>
          <bdi>
            {row.bytes} B · {row.cpuUs} µs CPU
          </bdi>
        </p>
        {row.sample.map((sample) => {
          const p = packet({ ...row, ...sample }, t('en', 'ar'));
          return (
            <article key={p.id} lang={p.locale} dir={p.dir}>
              <h3>
                {p.evidence} · <bdi>{p.id}</bdi>
              </h3>
              <p>
                <bdi>
                  {p.date} · {p.zone} · {p.currency}
                </bdi>
              </p>
              <bdi dir="ltr">{p.facts}</bdi>
              <p>
                {p.recommendation} {p.uncertainty} {p.approval}
              </p>
            </article>
          );
        })}
        <h3>{t('Qualification history', 'سجل التأهيل')}</h3>
        <p>
          {t(
            '97 · Source baseline. 98.1 · Synthetic assessment. Independent bilingual and professional reviews pending. Hosted recovery pending. Provider verification pending. Pilot acceptance pending. Commercial release unauthorized.',
            '٩٧ · أساس التنفيذ. ٩٨٫١ · تقييم اصطناعي. المراجعة اللغوية والمهنية المستقلة معلقة. استعادة الاستضافة والتحقق من المزود وقبول التجربة قيد الانتظار. الإصدار التجاري غير مصرح به.'
          )}
        </p>
      </section>
      <button onClick={() => window.print()}>{t('Print summary', 'طباعة الملخص')}</button>
      <Planner {...{ services, t }} />
      <Observations {...{ services, records, t, send }} />
    </details>
  );
}
