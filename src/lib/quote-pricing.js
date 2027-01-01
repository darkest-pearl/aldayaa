import { standalone } from './integration-registry.js';
import { minor, bounded, displayMinor } from './money.js';
import { validateSet, invalid } from './module-policy.js';

// Exact fixed discounts by charge period. Tax rounds half up once per period.
export function quotePricing(input, catalog, market = []) {
  const { lines, currency, interval, basisPoints, taxLabel } = input;
  if(lines.length || !standalone(market))validateSet(catalog, lines.map(line => line.key));
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10000) invalid('Invalid tax rate');
  const display = amount => displayMinor(bounded(amount), currency);
  const items = lines.map(line => ({
    key: line.key, label: catalog.get(line.key).label,
    setup: display(minor(line.setup, currency)), recurring: display(minor(line.recurring, currency)),
  }));
  function period(field, discount) {
    const subtotal = bounded([...items,...market].reduce((sum, item) => sum + minor(item[field], currency), 0n));
    const deduction = minor(discount, currency);
    if (deduction > subtotal) invalid('Discount exceeds subtotal');
    const net = subtotal - deduction;
    const tax = (net * BigInt(basisPoints) + 5000n) / 10000n;
    return { subtotal: display(subtotal), discount: display(deduction), tax: display(tax), total: display(net + tax) };
  }
  const setup = period('setup', input.setupDiscount);
  const recurring = period('recurring', input.recurringDiscount);
  return { currency, interval, items, ...(market.length ? { market } : {}), basisPoints, taxLabel, setup, recurring,
    firstPeriod: display(minor(setup.total, currency) + minor(recurring.total, currency)) };
}
