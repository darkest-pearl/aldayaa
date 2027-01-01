// The objective fixes the only possible one-hop edges. A mandate narrows these further.
// Additional eligible sources are optional. They do not convert earlier mandates into incomplete plans.
const optional = {
  TOMORROW: ['PRODUCTION','MAINTENANCE'],
  SHORTAGE: ['WASTE','LOSS'],
  SERVICE: ['SAFETY'],
  ADMIN: ['COMPLIANCE'],
  WEEKLY: ['ENERGY','WASTE','LOSS'],
  CONFLICTS: ['LOSS'],
  DAILY: ['MAINTENANCE','SAFETY','COMPLIANCE']
};
export function eligible(intent) {
 return [...objectives[intent],...(optional[intent]||[])];
}
export const objectives = {
  DEMAND: ['RECEPTION', 'SCHEDULER', 'WORKFORCE', 'INVENTORY', 'PROCUREMENT', 'CONTROLLER'],
  TOMORROW: ['RECEPTION', 'WORKFORCE', 'INVENTORY', 'OPERATIONS', 'SCHEDULER'],
  SHORTAGE: ['INVENTORY', 'PROCUREMENT', 'MENU_ANALYST'],
  SERVICE: [
    'GUEST_SUPPORT',
    'DIGITAL_WAITER',
    'REPUTATION',
    'RECEPTION',
    'MENU_ANALYST',
    'MARKETING',
    'LOYALTY',
    'CATERING',
  ],
  ADMIN: [
    'BOOKKEEPING',
    'RECONCILIATION',
    'PAYABLES',
    'RECEIVABLES',
    'PAYROLL_PREP',
    'INTERNAL_AUDIT',
    'PAYROLL_FINANCE',
    'TAX_ASSISTANT',
  ],
  WEEKLY: [
    'OPERATIONS',
    'WORKFORCE',
    'INVENTORY',
    'PROCUREMENT',
    'CONTROLLER',
    'REPUTATION',
    'HR_ADMIN',
    'TRAINING',
  ],
  CONFLICTS: [
    'ATTENDANCE_OFFICER',
    'LEAVE_COORDINATOR',
    'SCHEDULER',
    'PAYROLL_PREP',
    'CONTROLLER',
    'CATERING',
    'RECEPTION',
    'PROCUREMENT',
  ],
  DAILY: ['OPERATIONS', 'GUEST_SUPPORT', 'RECEPTION', 'WORKFORCE', 'INVENTORY', 'PAYABLES'],
};
export const horizons = {
  TOMORROW: 'NEXT_DAY',
  DAILY: 'TODAY',
  WEEKLY: 'NEXT_WEEK',
  DEMAND: 'NEXT_WEEK',
  SHORTAGE: 'TODAY',
  SERVICE: 'TODAY',
  ADMIN: 'MANDATES',
  CONFLICTS: 'MANDATES',
};
export const topics = [
  'PROCEDURE',
  'OPEN_CLOSE',
  'DUTIES',
  'STANDARD',
  'MENU',
  'SUPPLIER',
  'INVENTORY',
  'SCHEDULE',
  'RESPONSE',
  'TRAINING',
  'PRIORITY',
];
export const targets = [...new Set(Object.keys(objectives).flatMap(eligible))];
export const sharedGuides = ['OPERATIONS', 'GUEST_SUPPORT', 'REPUTATION', 'RECEPTION', 'DIGITAL_WAITER'];
export function findings(steps, missing, window) {
  const signals = [];
  function add(code, ...sources) {
    signals.push({ code, refs: sources.filter(Boolean).map((s) => s.id) });
  }
  const by = Object.fromEntries(steps.filter((s) => s.facts).map((s) => [s.kind, s]));
  for (const s of steps) {
    const f = s.facts;
    if (!f) {
      add('GAP', s);
      continue;
    }
    if (
      window &&
      ((window.zone && f.zone && f.zone !== window.zone && (f.from || f.week || f.month)) ||
        (f.from && f.to && (f.from > window.start || f.to < window.end)) ||
        (f.week && (f.week > window.start || Date.parse(f.week) + 6 * 86400000 < Date.parse(window.end))) ||
        (f.month && !f.week && (f.month !== window.start.slice(0, 7) || f.month !== window.end.slice(0, 7))))
    )
      add('OUTSIDE', s);
    if(f.incomplete)add('GAP',s);
    if(f.urgent>0)add('ESCALATE_SPECIALIST',s);
    if (f.overlap > 0 || (f.pending > 0 && s.kind === 'PROCUREMENT')) add('CHECK_INBOUND', s);
    if (f.short > 0) add('STOCK_RISK', s);
    if (f.sample < f.total || f.forecast < f.sample || f.missingCosts > 0 || f.unposted > 0) add('COVERAGE', s);
    if (f.gaps > 0 || f.ready === false) add('STAFFING', s);
    if (f.recurring > 0) add('RECURRING', s);
    if (f.conflicts > 0) add('CAPACITY', s);
    if (f.issues > 0) add(s.version === 2 ? 'FINANCE_REVIEW' : 'INSPECT', s);
  }
  if (missing.length) add('UNAVAILABLE');
  const {
    INVENTORY: i,
    PROCUREMENT: p,
    WORKFORCE: w,
    RECEPTION: r,
    SCHEDULER: s,
    CONTROLLER: c,
    DIGITAL_WAITER: d,
    GUEST_SUPPORT: h,
    REPUTATION: b,
    PAYROLL_PREP: y,
  } = by;
  if (i?.facts.short && p?.facts.pending) add('RECONCILE_SUPPLY', i, p);
  if (p?.facts.pending && c?.facts.issues) add('CHECK_BUDGET', p, c);
  if (r?.facts.upcoming || r?.facts.pendingBookings) {
    if (s?.facts.gaps || w?.facts.gaps) add('SEATING_STAFF', r, s?.facts.gaps ? s : w);
    if (i?.facts.short) add('SEATING_STOCK', r, i);
  }
  if ((d?.facts.delayed || h?.facts.issues) && b?.facts.recurring) add('SERVICE_RECOVERY', d, h, b);
  if (y?.facts.ready === false && by.PAYROLL_FINANCE) add('PAY_REVIEW', y, by.PAYROLL_FINANCE);
  const scoped = Object.values(by).filter((x) => x.facts.currency);
  if (new Set(scoped.map((x) => x.facts.currency)).size > 1) add('CURRENCIES', ...scoped);
  const dated = Object.values(by).filter((x) => x.facts.from || x.facts.week || x.facts.month);
  if (new Set(dated.map(({ facts: f }) => [f.from, f.to, f.week, f.month, f.zone].join('/'))).size > 1)
    add('PERIODS', ...dated);
  return signals;
}
