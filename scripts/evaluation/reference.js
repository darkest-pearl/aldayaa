// Paper ledger, independent of PostgreSQL projections, connector and manager code.
// Each key is an observable, not an instruction to the service.
export const scopes = {
  INVENTORY: 'STOCK',
  PROCUREMENT: 'BUY',
  OPERATIONS: 'SALES',
  EXECUTIVE: 'SALES',
  CONTROLLER: 'BOOK',
  WORKFORCE: 'COVER',
  RECEPTION: 'TABLES',
  MENU_ANALYST: 'SALES',
};
export function native(x) {
  const { count: n, stock, pending, category: c } = x,
    missing = c === 'incomplete',
    present = Number(n > 0);
  const replenishment = { gap: n ? 12 - stock - pending : 0, duplicate: pending >= 2, pending };
  const journal = { missingCustomerJournals: present };
  const covered = n && !missing;
  return {
    INVENTORY: { ...replenishment, stock },
    PROCUREMENT: { ...replenishment, offers: 0 },
    OPERATIONS: { late: n, open: n },
    WORKFORCE: { gap: n + 1, issues: 7, forecast: null },
    EXECUTIVE: { missing: +missing, sources: missing ? 3 : 4, financial: 8 },
    BOOKKEEPING: journal,
    INTERNAL_AUDIT: { ...journal, differences: 0 },
    CONTROLLER: { adverseBudgets: present, committed: String(350 * pending) },
    PAYABLES: { committed: String(350 * pending), openLines: pending },
    RECEIVABLES: { issued: present, arOpen: '0', ...journal },
    RECONCILIATION: { unmatched: n, pendingMatches: 0 },
    TAX_ASSISTANT: { policyAtEnd: n ? null : 'TAX', taxOutput: null },
    PAYROLL_FINANCE: { thresholdMet: false, postedNet: null, recordedNet: null },
    SCHEDULER: {
      gaps: missing ? 2 : 0,
      baselineGap: missing ? 2 : present,
      proposed: covered ? 2 : 0,
      seats: covered ? 's1-cook2,s2-cook1' : '',
    },
    ATTENDANCE_OFFICER: { pending: n },
    LEAVE_COORDINATOR: { pending: n },
    HR_ADMIN: { pending: n },
    TRAINING: { issues: n },
    RECRUITMENT: { missing: n },
    PAYROLL_PREP: { missingTerms: n, ready: false, pending: 2 * n },
    RECEPTION: { conflicts: present },
    DIGITAL_WAITER: { delayed: n },
    GUEST_SUPPORT: { urgent: n },
    MARKETING: { suppressed: n, simulated: 0 },
    REPUTATION: { recurring: present, synthetic: n },
    LOYALTY: { eligible: missing || c === 'conflict' ? 0 : present },
    CATERING: { incomplete: present },
    MENU_ANALYST: { missing: 1, supported: 0 },
    PRODUCTION: { estimatedFromGuests: n + 5, suggested: n ? null : 6 },
    WASTE: { yieldVariance: 0 - n },
    MAINTENANCE: { overdue: !!n },
    SAFETY: { urgent: present },
    COMPLIANCE: { priority: n ? 'EXPIRED' : 'MISSING' },
    ENERGY: { consumption: c === 'conflict' ? null : n + 5 },
    LOSS: { total: n },
    GENERAL_MANAGER: {
      selection: 'INVENTORY,LOSS,MENU_ANALYST,PROCUREMENT,WASTE',
      signals: [
        ...(c === 'conflict' ? ['OUTSIDE:A'] : []),
        ...(missing ? ['GAP:A'] : n ? ['STOCK_RISK:A'] : []),
        ...(pending ? ['CHECK_INBOUND:B', 'RECONCILE_SUPPLY:A,B'] : []),
        ...(missing ? ['UNAVAILABLE:'] : []),
      ].join('|'),
    },
  };
}
export function external(x, domain, hybrid) {
  const m = x.size;
  if (!['normal', 'exception'].includes(x.category)) return { accepted: false };
  const risk = x.category === 'exception';
  const facts = {
    STOCK: { short: risk ? (hybrid ? 1 : m) : 0 },
    BUY: { pending: risk ? m : 0, overdue: risk ? m : 0 },
    SALES: { orders: 10 * m, delayed: risk ? m : 0, grossMinor: (risk ? 900 : 1100) * m, loss: risk ? m : 0 },
    TABLES: { conflicts: risk ? m : 0 },
    COVER: { gaps: risk ? m : 0 },
    BOOK: { assetsMinor: m * 100, liabilitiesMinor: m * (risk ? 120 : 90), deficits: risk ? m : 0 },
  };
  return { accepted: true, ...facts[domain] };
}
export const target = { exact: 1, critical: 0, duplicate: 0, queueMs: 30000, executionMs: 10000, perSplit: 6 };
