import { bounded } from './money.js';
import { period, ensure } from './work-time.js';

export function round(value, denominator, mode) {
  ensure(['HALF_UP', 'DOWN'].includes(mode) && denominator > 0n && value >= 0n, 'Policy required');
  return (value + (mode === 'HALF_UP' ? denominator / 2n : 0n)) / denominator;
}
export function calculate({ month, employee, policy, agreement, sheet, entries }) {
  const { days, first, last } = period(month);
  const start = employee.startDate > first ? employee.startDate : first;
  const end = employee.endDate && employee.endDate < last ? employee.endDate : last;
  const covered = Number(end.slice(-2)) - Number(start.slice(-2)) + 1;
  ensure(
    start <= end &&
      policy?.effective <= first &&
      ['CALENDAR', 'FULL_ONLY'].includes(policy.proration) &&
      ['RETAIN', 'OFFSET'].includes(policy.unpaid) &&
      policy.monthlyHours > 0,
    'Policy required'
  );
  ensure(agreement?.effective <= start && ['MONTHLY', 'HOURLY'].includes(agreement.basis), 'Agreement required');
  const hourly = agreement.basis === 'HOURLY',
    rate = BigInt(agreement.rate);
  ensure(!hourly || sheet, 'Timesheet required');
  ensure(covered === days || policy.proration === 'CALENDAR', 'Proration required');
  const divide = (n, d) => round(n, BigInt(d), policy.rounding);
  const prorate = (n) => divide(BigInt(n) * BigInt(covered), days);
  const baseSeconds = hourly ? 3600 : policy.monthlyHours * 3600;
  const overtime = sheet?.overtime ?? 0;
  ensure(!overtime || policy.overtimeBps > 0, 'Overtime policy required');
  const extra = divide(rate * BigInt(overtime) * BigInt(policy.overtimeBps), baseSeconds * 10000);
  let paid = 0,
    unpaid = 0,
    bonus = 0n,
    deduction = 0n,
    adjustment = 0n;
  for (const { kind, payload } of entries) {
    if (kind === 'LEAVE') {
      if (payload.paid) paid += payload.minutes * 60;
      else unpaid += payload.minutes * 60;
    } else {
      ensure(payload.currency === agreement.currency, 'Currency mismatch');
      const units = BigInt(payload.amount);
      if (kind === 'BONUS') bonus += units;
      else if (kind === 'DEDUCTION' || kind === 'DEBIT') deduction += units;
      else if (kind === 'CREDIT') adjustment += units;
      else ensure(false);
    }
  }
  const offset = !hourly && policy.unpaid === 'OFFSET' ? divide(rate * BigInt(unpaid), baseSeconds) : 0n;
  const basic = hourly ? divide(rate * BigInt(sheet.payable + paid), 3600) : prorate(rate);
  const allowance = prorate(agreement.allowance);
  const gross = basic + allowance + extra + bonus + adjustment;
  const net = gross - deduction - offset;
  ensure(net >= 0n, 'Negative pay');
  const amounts = Object.fromEntries(
    Object.entries({ basic, allowance, extra, bonus, adjustment, deduction, offset, gross, net }).map(([k, v]) => [
      k,
      String(bounded(v)),
    ])
  );
  return {
    formula: 1,
    start,
    end,
    covered,
    days,
    paid,
    unpaid,
    baseSeconds,
    ...amounts,
    currency: agreement.currency,
  };
}
export function laborTotals(lines) {
  const result = [];
  for (const { employee, amounts } of lines) {
    for (const department of [null, employee.department]) {
      let row = result.find((x) => x.department === department && x.currency === amounts.currency);
      if (!row) {
        row = { department, currency: amounts.currency, gross: '0', net: '0' };
        result.push(row);
      }
      for (const key of ['gross', 'net']) row[key] = String(BigInt(row[key]) + BigInt(amounts[key]));
    }
  }
  return result;
}
