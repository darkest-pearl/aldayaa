'use client';
import { useState } from 'react';
import { eligible as eligibleSources, horizons, objectives, targets } from '../lib/manager-contract';
import { term } from './ManagerLabels';
import { useDesk, Feedback } from './GuideLibrary';
import m from './Management.module.css';
import s from './AgentCenter.module.css';

function Values({ t, base, keys }) {
  return (
    <div className={m.stack}>
      {keys.map((k) => (
        <label key={k}>
          {term(t, k)}
          <input type="number" name={k} required min="0" defaultValue={base[k]} />
        </label>
      ))}
    </div>
  );
}
export function Control({ data, scope, t, send }) {
  const g = data.gates.find((x) => x.scope === scope);
  const defaults = g?.limits || { requests: 10000, tokens: 10000000, concurrency: 8, micros: 0 };
  return (
    <details data-coordination={scope} className={m.desk}>
      <summary>
        {t('Coordination & reasoning', 'التنسيق والتفسير')} · {g?.enabled ? t('On', 'مفعل') : t('Off', 'معطل')} · v
        {g?.revision || 0}
      </summary>
      <p>
        {data.month} · {term(t, data.mode)} · {data.model || '—'}
      </p>
      <p className={m.banner}>
        {scope === '*'
          ? t(
              'These monthly ceilings also cover ordering assistant requests. Changing this gate invalidates all current plans.',
              'تشمل الحدود الشهرية مساعد الطلبات. التغيير يبطل الخطط الحالية.'
            )
          : t(
              'The tenant allowance also limits management reviews. Updating this gate invalidates this restaurant’s plans.',
              'يحد مخصص المطعم من المراجعات. التغيير يبطل خطط هذا المطعم.'
            )}
      </p>
      <form
        key={g?.revision}
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          send({
            op: 'GATE',
            scope,
            revision: g?.revision || 0,
            enabled: !!f.enabled,
            reasoning: !!f.reasoning,
            limits: Object.fromEntries(Object.keys(defaults).map((k) => [k, +f[k]])),
          });
        }}
      >
        <label>
          <input type="checkbox" name="enabled" defaultChecked={g?.enabled} />{' '}
          {t('Allow Level 5 coordination', 'السماح بالتنسيق من المستوى الخامس')}
        </label>
        <label>
          <input type="checkbox" name="reasoning" defaultChecked={g?.reasoning} />{' '}
          {t('Allow local review fixtures', 'السماح باختبارات المراجعة المحلية')}
        </label>
        <Values t={t} base={defaults} keys={Object.keys(defaults)} />
        <button>{t('Apply controls', 'تطبيق الضوابط')}</button>
      </form>
      {data.tasks
        .filter((x) => x.restaurantId === scope)
        .map((x) => (
          <p key={x.state}>
            {term(t, x.state)} · {x.n} · {x.latency ?? '—'} ms
          </p>
        ))}
      {data.waiting
        .filter((x) => x.restaurantId === scope)
        .map((x) => (
          <button key={x.id} onClick={() => send({ op: 'STOP', restaurantId: scope, id: x.id })}>
            {t('Cancel objective', 'إلغاء الهدف')} · {x.createdAt}
          </button>
        ))}
      {data.usage
        .filter((x) => x.scope === scope)
        .map((x) => (
          <p key={x.category + x.state}>
            {x.category} · {term(t, x.state)} × {x.n} · {term(t, 'tokens')} {x.tokens || 0} ·{' '}
            {t('Reserved / reported', 'المحجوز / المبلغ عنه')} {x.reserved || 0} / {x.reported || 0} · {x.cost || 0}{' '}
            µ
          </p>
        ))}
    </details>
  );
}
function Choices({ list, name, selected = [], label }) {
  return (
    <div className={m.stack}>
      {list.map((k) => (
        <label key={k} className={m.check}>
          <input type="checkbox" name={name} value={k} defaultChecked={selected.includes(k)} />
          {label(k)}
        </label>
      ))}
    </div>
  );
}
function Mandate({ a, live, t, label, send }) {
  const prev = a.policy.manager;
  return (
    <details open={!a.active} data-mandate>
      <summary>
        {t('Coordination mandate', 'تفويض التنسيق')} · v{a.revision}
      </summary>
      <p>
        {t(
          'Choose purposes and the exact service revisions allowed to contribute observations. Update this mandate after a service changes.',
          'حدد الأغراض وإصدارات الخدمات المسموح لها بالمشاركة بالملاحظات. حدّث التفويض بعد أي تغيير.'
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          send({
            action: 'MANAGEMENT',
            op: 'MANDATE',
            id: a.id,
            revision: a.revision,
            targets: f.getAll('target').map((id) => ({ id, revision: live.find((x) => x.id === id).revision })),
            intents: f.getAll('intent'),
            fanout: +f.get('fanout'),
            reasoning: f.has('reasoning'),
            tokens: +f.get('tokens'),
            micros: +f.get('micros'),
          });
        }}
      >
        <Choices name="intent" list={Object.keys(objectives)} selected={prev?.intents} label={(k) => term(t, k)} />
        <h3>{t('Eligible services', 'الخدمات المؤهلة')}</h3>
        <Choices
          name="target"
          list={live.map((x) => x.id)}
          selected={prev?.targets
            .filter((x) => live.some((i) => i.id === x.id && i.revision === x.revision))
            .map((x) => x.id)}
          label={(id) => {
            const x = live.find((i) => i.id === id);
            return label(x.kind) + ' · v' + x.revision;
          }}
        />
        <label>
          {t('Maximum reviews per objective', 'الحد الأقصى للمراجعات لكل هدف')}
          <input type="number" required min="1" max="8" name="fanout" defaultValue={prev?.fanout || 6} />
        </label>
        <label>
          <input type="checkbox" name="reasoning" defaultChecked={prev?.reasoning} />{' '}
          {t('Allow one synthetic status interpretation per plan', 'السماح بتفسير تجريبي واحد للحالة لكل خطة')}
        </label>
        <Values t={t} base={prev || { tokens: 10000, micros: 0 }} keys={['tokens', 'micros']} />
        <button className={s.primary}>{t('Authorize coordination', 'اعتماد التنسيق')}</button>
      </form>
    </details>
  );
}
function Launch({ a, t, label, live, send, url }) {
  const scope = a.policy.manager;
  const [choice, pick] = useState(scope.intents[0]),
    [q, search] = useState('');
  const library = useDesk(url + '&view=GUIDES&live=1&q=' + encodeURIComponent(q));
  const eligible = live.filter(
    (x) =>
      scope.targets.some((r) => r.id === x.id && r.revision === x.revision) && eligibleSources(choice).includes(x.kind)
  );
  const guides =
    library.data?.rows.filter((g) => g.capability === a.kind || eligible.some((x) => x.kind === g.capability)) ||
    [];
  return (
    <details data-launch>
      <summary>{t('New objective', 'هدف جديد')}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          send({
            op: 'PLAN',
            id: a.id,
            revision: a.revision,
            intent: choice,
            horizon: horizons[choice],
            targets: f.getAll('worker'),
            guides: f.getAll('guide'),
            budget: scope.fanout,
            calls: Number(f.has('calls')),
            minutes: +f.get('minutes'),
            key: crypto.randomUUID(),
          });
        }}
      >
        <div className={m.stack}>
          <label>
            {t('Objective', 'الهدف')}
            <select value={choice} onChange={(e) => pick(e.target.value)}>
              {scope.intents.map((k) => (
                <option key={k} value={k}>
                  {term(t, k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Deadline in minutes', 'المهلة بالدقائق')}
            <input name="minutes" type="number" min="1" max="1440" defaultValue="30" required />
          </label>
        </div>
        <p>
          {term(t, horizons[choice])} ·{' '}
          {t(
            'Original reporting windows remain in force. Choose up to',
            'تبقى فترات التقارير الأصلية سارية. اختر حتى'
          )}{' '}
          {scope.fanout}
        </p>
        <Choices
          key={choice}
          name="worker"
          list={eligible.map((x) => x.id)}
          label={(id) => label(eligible.find((x) => x.id === id).kind)}
        />
        <label>
          {t('Find approved procedures', 'البحث عن الإجراءات المعتمدة')}
          <input type="search" maxLength={80} onBlur={(e) => search(e.target.value)} />
        </label>
        <button type="button" onClick={library.refresh}>
          {t('Search', 'بحث')}
        </button>
        <p>
          {t(
            'Cite up to four procedures for human review. Select their departments above.',
            'استشهد بأربعة إجراءات كحد أقصى للمراجعة البشرية. حدد أقسامها أعلاه.'
          )}
        </p>
        <Choices
          name="guide"
          list={guides.map((g) => g.id)}
          label={(id) => {
            const g = guides.find((g) => g.id === id);
            return g.title + ' · v' + g.version + ' · ' + label(g.capability);
          }}
        />
        {scope.reasoning && (
          <label>
            <input type="checkbox" name="calls" />{' '}
            {t('Reserve the option to interpret review status once', 'السماح بتفسير حالة المراجعة مرة واحدة')}
          </label>
        )}
        <button className={s.primary} disabled={!eligible.length}>
          {t('Start reviews', 'بدء المراجعات')}
        </button>
      </form>
    </details>
  );
}
function Plan({ p, t, label, send, roles, slug }) {
  const w = (k) => term(t, k);
  if (p.stale)
    return (
      <p>
        {p.createdAt} · {w(p.state)} · {t('Evidence unavailable', 'الأدلة غير متاحة')}
      </p>
    );
  const count = p.steps.filter((x) => x.state === 'REVIEWED').length;
  const ready = p.state === 'REVIEWED';
  const number = (id) => 'E' + (p.steps.findIndex((x) => x.id === id) + 1);
  return (
    <article data-plan className={m.sheet}>
      <div className={m.header}>
        <h3>{w(p.intent)}</h3>
        <span className={m.status}>{w(p.state)}</span>
      </div>
      <small>
        {w(p.horizon)}{' '}
        {p.window && (
          <bdi>
            {p.window.start} — {p.window.end}
          </bdi>
        )}{' '}
        · {p.createdAt} · {t('Due', 'الاستحقاق')} {p.deadline}
      </small>
      <progress max={p.steps.length} value={count} aria-label={w(p.intent)} />
      <div className={m.header}>
        <small>
          {count} / {p.steps.length} {t('reviews complete', 'مراجعات مكتملة')} ·{' '}
          {t('Task budget', 'ميزانية المهام')} {p.budget}
        </small>
        <small>{p.latency ?? '—'} ms</small>
      </div>
      {p.state === 'WAITING' && (
        <button onClick={() => send({ op: 'STOP', id: p.id })}>{t('Cancel objective', 'إلغاء الهدف')}</button>
      )}
      {p.missing.length > 0 && (
        <p className={m.banner}>
          {t('Outside this plan', 'خارج الخطة')} · {p.missing.map(label).join(' · ')}
        </p>
      )}
      <div className={m.path}>
        {p.steps.map((x) => (
          <div key={x.id} id={'step-' + x.id} className={m.node} data-ready={!!x.facts}>
            <div className={m.header}>
              <strong>
                {number(x.id)} · {label(x.kind)}
              </strong>
              <span>{w(x.state)}</span>
            </div>
            <div className={m.facts}>
              {Object.entries(x.facts || {}).map(([k, v]) => (
                <span key={k}>
                  {w(k)} <bdi>{typeof v === 'boolean' ? (v ? t('Yes', 'نعم') : t('No', 'لا')) : v}</bdi>
                </span>
              ))}
            </div>
            <small>
              v{x.version}.{x.revision} · {t('Queue / work', 'انتظار / عمل')} {x.wait ?? '—'} / {x.latency ?? '—'}{' '}
              ms · {x.finished}
            </small>
            <details>
              <summary>{t('Evidence source', 'مصدر الدليل')}</summary>
              <bdi>{x.id}</bdi> ·{' '}
              <a href={'/r/' + slug + '/admin/' + roles[x.kind][4]}>{t('Open department', 'فتح القسم')}</a>
            </details>
          </div>
        ))}
      </div>
      {p.citations.map((c) => (
        <p key={c.id}>
          {t('Procedure', 'الإجراء')} · {c.title} v{c.version} · {c.attribution}
        </p>
      ))}
      {ready && (
        <>
          <h3>{t('Proposed review · deterministic', 'مراجعة مقترحة · قواعد ثابتة')}</h3>
          <p>{p.deterministic[t('en', 'ar')]}</p>
          {p.signals.map((x, i) => (
            <p key={i}>
              {x.refs.map((r) => (
                <a key={r} className={m.link} href={'#step-' + r}>
                  {number(r)}
                </a>
              ))}
              {w(x.code)}
            </p>
          ))}
          <div className={m.decision}>
            <small>
              {t('Interpretation allowance', 'حصة التفسير')} {p.usage ? 1 : 0} / {p.calls}{' '}
              {p.usage && (
                <>
                  {' '}
                  · {w(p.usage.state)} · {p.usage.input + p.usage.output} {w('tokens')}
                </>
              )}
            </small>
            {p.fixture && (
              <p>
                {t('Synthetic fixture', 'اختبار اصطناعي')} · {p.fixture[t('en', 'ar')]} ·{' '}
                {p.fixture.refs.join(' / ')}
              </p>
            )}
            {p.decision === 'PENDING' && p.calls > 0 && !p.usage && (
              <button onClick={() => send({ op: 'INTERPRET', id: p.id, language: t('en', 'ar') })}>
                {t('Interpret locally', 'تفسير محلي')}
              </button>
            )}
            <p className={m.banner}>
              {w(p.decision)} ·{' '}
              {t(
                'Approval records review of this plan only. Confirm live conditions and obtain each business approval separately.',
                'الاعتماد يسجل مراجعة الخطة فقط. تحقق من الظروف الحالية واحصل على موافقة منفصلة لكل إجراء.'
              )}
            </p>
            {p.decision === 'PENDING' &&
              ['APPROVED', 'REJECTED'].map((op) => (
                <button key={op} onClick={() => send({ id: p.id, op })}>
                  {op === 'APPROVED'
                    ? t('Approve review plan', 'اعتماد خطة المراجعة')
                    : t('Reject plan', 'رفض الخطة')}
                </button>
              ))}
          </div>
        </>
      )}
    </article>
  );
}
export default function Management({ a, data, t, label, send, roles, slug }) {
  const [page, go] = useState(0);
  const url = '/api/restaurant-admin/agents?restaurantSlug=' + encodeURIComponent(slug);
  const desk = useDesk(url + '&view=MANAGEMENT&page=' + page);
  const live = data.instances.filter((x) => x.allowed && targets.includes(x.kind));
  const apply = async (b) => {
    if ((await desk.send({ action: 'MANAGEMENT', ...b })) && b.op === 'PLAN') go(0);
  };
  return (
    <section data-management className={m.desk}>
      <div className={m.mast}>
        <div>
          <strong>{t('Management reviews', 'مراجعات الإدارة')}</strong>
          <small>
            {desk.data?.today} · {desk.data?.timeZone} ·{' '}
            {t('Level 5 · coordination only', 'المستوى الخامس · تنسيق فقط')}
          </small>
        </div>
        <button onClick={desk.refresh}>{t('Update progress', 'تحديث التقدم')}</button>
      </div>
      <fieldset disabled={desk.busy}>
        <div className={m.sheet}>
          <Mandate key={a.revision} {...{ a, live, t, label, send }} />
          {a.allowed && <Launch key={'launch' + a.revision} {...{ a, live, t, label, url }} send={apply} />}
          <Feedback status={desk} t={t} />
        </div>
        {desk.data?.plans.map((p) => (
          <Plan key={p.id} {...{ p, t, label, roles, slug }} send={apply} />
        ))}
        {desk.data && !desk.data.plans.length && (
          <p>{t('No objectives on this page.', 'لا توجد أهداف في هذه الصفحة.')}</p>
        )}
        <button disabled={!page} onClick={() => go(page - 1)}>
          {t('Newer plans', 'خطط أحدث')}
        </button>
        <button disabled={desk.data?.plans.length !== 6} onClick={() => go(page + 1)}>
          {t('Earlier plans', 'خطط أقدم')}
        </button>
      </fieldset>
    </section>
  );
}
