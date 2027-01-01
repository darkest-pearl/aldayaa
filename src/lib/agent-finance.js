import {specialists} from './specialist-contract';
import { guestTypes } from './guest-policy';
import { peopleTypes } from './agent-people';
import { accounting } from './accounting';
import { isDeepStrictEqual } from 'node:util';
import { blocked, financialAccess } from './module-policy';
import { z } from 'zod';
import { currencies } from './money';

export const financeTypes = {
  BOOKKEEPING: ['JOURNAL', 'BOOK_CHECK'],
  CONTROLLER: ['VARIANCE'],
  PAYABLES: ['PAYABLE'],
  RECEIVABLES: ['RECEIVABLE', 'DOCUMENT'],
  RECONCILIATION: ['MATCH', 'RECON_CHECK'],
  TAX_ASSISTANT: ['TAX_CHECK'],
  PAYROLL_FINANCE: ['PAY_CHECK'],
  INTERNAL_AUDIT: ['AUDIT_CHECK'],
};
export function versionFor(kind) {
  if(specialists.includes(kind))return 6;
  if(kind==='GENERAL_MANAGER')return 5;
  if (Object.hasOwn(guestTypes, kind)) return 4;
  if (Object.hasOwn(peopleTypes, kind)) return 3;
  if (Object.hasOwn(financeTypes, kind)) return 2;
  if (['INVENTORY', 'PROCUREMENT', 'OPERATIONS', 'WORKFORCE', 'EXECUTIVE'].includes(kind)) return 1;
  throw blocked();
}
export const mandate = z.strictObject({
  scope: z.enum(Object.keys(financeTypes)),
  currency: z.enum(currencies),
  periodId: z.string().min(1).max(120),
  targetMinor: z
    .string()
    .regex(/^(0|[1-9]\d{0,14})$/)
    .nullable(),
  deadline: z.iso.date().nullable(),
  staff: z.boolean(),
  brief: z.boolean(),
});
export function canReadFinance(staff, modules, instance) {
  if (instance?.version !== 2 || instance.policy.finance?.scope !== instance.kind) return false;
  if (staff.role === 'OWNER') return true;
  const rights = financialAccess(modules, staff.role, staff.permissions);
  if (!instance.policy.finance.staff || !rights.includes('FINANCE_REPORT')) return false;
  // The ordinary BANK and HISTORY desks cannot be opened with reporting alone.
  if (
    ['RECONCILIATION', 'BOOKKEEPING', 'INTERNAL_AUDIT'].includes(instance.kind) &&
    !rights.some((x) => ['FINANCE_PREPARE', 'FINANCE_APPROVE'].includes(x))
  )
    return false;
  if (
    ['CONTROLLER', 'PAYROLL_FINANCE'].includes(instance.kind) &&
    !staff.permissions.some((x) => ['PAY_PREPARE', 'PAY_APPROVE'].includes(x))
  )
    return false;
  return ['PAYROLL_FINANCE', 'RECONCILIATION'].includes(instance.kind) || rights.includes('TAX_ADMIN');
}
export function canResolve(staff, modules, a, type) {
  if (!canReadFinance(staff, modules, a) || !financeTypes[a.kind]?.includes(type)) return false;
  const roles = financialAccess(modules, staff.role, staff.permissions);
  return (
    roles.includes('FINANCE_PREPARE') || (!['JOURNAL', 'MATCH'].includes(type) && roles.includes('FINANCE_APPROVE'))
  );
}
export async function resolveFinance(tx, staff, modules, b, action, task, instance, conflict) {
  const { restaurantId: r } = staff,
    principal = task.principal,
    d = action.detail;
  if (
    !canResolve(staff, modules, instance, action.type) ||
    d.action !== action.type ||
    task.output?.source !== instance.kind ||
    task.output?.definition !== 2
  )
    throw blocked();
  if (task.revision !== instance.revision) conflict();
  if (['REJECTED', 'OBSOLETE'].includes(b.decision)) return { id: b.id };
  // Authorization, evidence, human conversion and both audit records commit together.
  // Read the ordinary book lock before the decision update (see decide).
  const [{ fresh }] = await tx.$queryRaw`SELECT agent_finance_refresh(${principal}) fresh`;
  if (
    !fresh ||
    !fresh.rows.some((row) => isDeepStrictEqual(row, d)) ||
    ['book', 'from', 'to', 'currency', 'period', 'periodState', 'adjustment', 'day'].some(
      (key) => task.output[key] !== fresh[key]
    )
  )
    conflict();
  if (!['JOURNAL', 'MATCH'].includes(action.type) && !isDeepStrictEqual(fresh.facts, task.output.facts)) conflict();
  if (b.decision === 'MODIFIED' || !['JOURNAL', 'MATCH'].includes(action.type)) return { id: b.id };
  if (fresh.periodState !== 'OPEN' || fresh.adjustment) conflict();
  const evidence = 'Agent proposal ' + b.id;
  const payload =
    action.type === 'JOURNAL'
      ? {
          action: 'DRAFT',
          kind: 'SOURCE',
          periodId: fresh.period,
          eventId: d.id,
          day: d.day,
          currency: fresh.currency,
          reference: evidence,
          description: 'Prepared from reviewed event ' + d.id,
        }
      : { action: 'MATCH', bankId: d.id, journalId: d.candidate, evidence };
  const result = await accounting(tx, staff, payload, true);
  if (action.type === 'JOURNAL') {
    const journal = await tx.bookJournal.findUniqueOrThrow({ where: { restaurantId: r, id: result.id } });
    if (
      !isDeepStrictEqual(journal.snapshot.lines, d.lines) ||
      journal.currency !== fresh.currency ||
      journal.actorId !== staff.id ||
      journal.state !== 'DRAFT'
    )
      conflict();
  }
  await tx.agentAudit.create({
    data: {
      scope: r,
      actor: staff.id,
      principal,
      operation: action.type,
      revision: instance.revision,
      snapshot: { proposal: action.id, task: action.taskId, record: result.id },
    },
  });
  return { id: b.id, record: result.id };
}
