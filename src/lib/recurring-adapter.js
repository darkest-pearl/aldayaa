import { check } from './payment-boundary.js';
const valid = (value, prefix) =>
  typeof value === 'string' && value.startsWith(prefix) && /^[a-zA-Z0-9_]{4,128}$/.test(value);
const windowOpen = (row) => check(Date.now() - row.createdAt.getTime() < 23 * 3600000, 'IDEMPOTENCY_WINDOW');
export function recurring(client, c, account) {
  async function method(setup) {
    const si = await client.setupIntents.retrieve(setup.intent);
    check(
      si.id === setup.intent &&
        si.livemode === false &&
        si.customer === setup.customer &&
        si.status === 'succeeded' &&
        si.usage === 'off_session' &&
        si.metadata?.setup === setup.id &&
        si.metadata.subscription === setup.subscriptionId &&
        valid(si.payment_method, 'pm_'),
      'INVALID_SETUP'
    );
    const pm = await client.paymentMethods.retrieve(si.payment_method);
    check(
      pm.id === si.payment_method && pm.livemode === false && pm.customer === setup.customer && pm.type === 'card',
      'INVALID_METHOD'
    );
    return pm.id;
  }
  async function exclusive(customer) {
    const list = await client.subscriptions.list({ customer, status: 'all', limit: 100 });
    check(
      list.has_more === false &&
        list.data.every(
          (s) =>
            s.customer === customer && s.livemode === false && ['canceled', 'incomplete_expired'].includes(s.status)
        ),
      'COMPETING_SUBSCRIPTION'
    );
    // Local invoices are authoritative. Any Stripe Billing invoice needs review.
    const invoices = await client.invoices.list({ customer, limit: 1 });
    check(invoices.has_more === false && invoices.data.length === 0, 'UNEXPECTED_PROVIDER_INVOICE');
  }
  async function inspect(j, setup) {
    const p = await client.paymentIntents.retrieve(j.providerIntent, { expand: ['latest_charge'] });
    const same = (o, k) =>
      Number.isSafeInteger(o[k]) && BigInt(o[k]) === j.expected && o.currency === j.currency.toLowerCase();
    check(
      p.id === j.providerIntent &&
        p.customer === setup.customer &&
        p.livemode === false &&
        p.metadata?.collection === j.id &&
        p.metadata.subscription === j.subscriptionId &&
        p.metadata.revision === j.revisionId &&
        same(p, 'amount'),
      'INVOICE_MISMATCH'
    );
    if (p.status !== 'succeeded') return { state: p.status };
    const ch = p.latest_charge;
    check(
      same(p, 'amount_received') &&
        valid(ch?.id, 'ch_') &&
        ch.customer === setup.customer &&
        ch.livemode === false &&
        ch.payment_intent === p.id &&
        ch.captured === true &&
        ch.paid === true &&
        ch.status === 'succeeded' &&
        same(ch, 'amount') &&
        same(ch, 'amount_captured') &&
        Number.isSafeInteger(ch.amount_refunded) &&
        ch.amount_refunded >= 0 &&
        typeof ch.disputed === 'boolean',
      'NOT_CAPTURED'
    );
    return { state: 'CAPTURED', charge: ch.id, refunded: ch.amount_refunded, disputed: ch.disputed };
  }
  return {
    exclusive,
    inspect,
    async setup(row) {
      const metadata = { setup: row.id, subscription: row.subscriptionId };
      const back = c.origin + '/customer';
      if (!row.session) windowOpen(row);
      const s = row.session
        ? await client.checkout.sessions.retrieve(row.session)
        : await client.checkout.sessions.create(
            {
              mode: 'setup',
              payment_method_types: ['card'],
              ...(row.customer ? { customer: row.customer } : { customer_creation: 'always' }),
              client_reference_id: row.id,
              metadata,
              setup_intent_data: { metadata },
              success_url: back,
              cancel_url: back,
            },
            { idempotencyKey: 'setup:' + row.id }
          );
      check(
        s.livemode === false &&
          s.mode === 'setup' &&
          valid(s.id, 'cs_test_') &&
          (!row.session || s.id === row.session) &&
          s.client_reference_id === row.id &&
          s.metadata?.setup === row.id &&
          s.metadata.subscription === row.subscriptionId
      );
      if (s.status === 'open') {
        check(
          typeof s.url === 'string' &&
            /^https:\/\/checkout\.stripe\.com\/[^\s\\]+$/.test(s.url) &&
            new URL(s.url).origin === 'https://checkout.stripe.com'
        );
        return { session: s.id, url: s.url, state: 'OPEN' };
      }
      if (s.status === 'expired') return { session: s.id, state: 'CLOSED' };
      check(
        s.status === 'complete' &&
          valid(s.customer, 'cus_') &&
          (!row.customer || row.customer === s.customer) &&
          valid(s.setup_intent, 'seti_')
      );
      const data = { session: s.id, customer: s.customer, intent: s.setup_intent, state: 'READY' };
      await method({ ...row, ...data });
      await exclusive(s.customer);
      return data;
    },
    async prepare(j, setup) {
      check(account.charges_enabled === true, 'CHECKOUT_DISABLED');
      await exclusive(setup.customer);
      const payment_method = await method(setup);
      if (!j.providerIntent) {
        windowOpen(j);
        const p = await client.paymentIntents.create(
          {
            amount: Number(j.expected),
            currency: j.currency.toLowerCase(),
            customer: setup.customer,
            payment_method_types: ['card'],
            confirm: false,
            metadata: { collection: j.id, subscription: j.subscriptionId, revision: j.revisionId },
          },
          { idempotencyKey: 'invoice:' + j.id }
        );
        check(valid(p.id, 'pi_') && p.livemode === false);
        j.providerIntent = p.id;
      }
      const result = await inspect(j, setup);
      return { payment_method, result };
    },
    async collect(j, setup, payment_method) {
      try {
        await client.paymentIntents.confirm(
          j.providerIntent,
          { payment_method, off_session: true },
          { idempotencyKey: 'collect:' + j.id + ':' + j.attempts }
        );
      } catch (e) {
        if (e.type !== 'StripeCardError') throw e;
      }
      return inspect(j, setup);
    },
    async refundInfo(id) {
      const r = await client.refunds.retrieve(id);
      check(
        r.id === id &&
          r.livemode !== true &&
          valid(r.charge, 'ch_') &&
          Number.isSafeInteger(r.amount) &&
          r.amount > 0
      );
      return { charge: r.charge, status: r.status, amount: r.amount, currency: r.currency };
    },
    async *settlement() {
      // Re-read recent automatic payouts, including reversals. Keep pages bounded.
      for await (const p of client.payouts.list({
        limit: 50,
        created: { gte: Math.floor(Date.now() / 1000) - 30 * 86400 },
      })) {
        check(valid(p.id, 'po_') && p.livemode === false && Number.isSafeInteger(p.amount));
        yield {
          reference: p.id,
          source: p.id,
          kind: 'PAYOUT',
          status: p.status,
          amount: BigInt(p.amount),
          fee: 0n,
          currency: p.currency.toUpperCase(),
        };
        if (p.automatic && p.status === 'paid') {
          for await (const b of client.balanceTransactions.list({ payout: p.id, limit: 100 })) {
            check(valid(b.id, 'txn_'));
            yield {
              reference: b.id,
              source: p.id,
              kind: 'MEMBER',
              status: p.status,
              amount: BigInt(b.amount),
              fee: BigInt(b.fee),
              currency: b.currency.toUpperCase(),
            };
          }
        }
      }
    },
    async *balances() {
      for await (const b of client.balanceTransactions.list({
        limit: 100,
        created: { gte: Math.floor(Date.now() / 1000) - 30 * 86400 },
      })) {
        check(valid(b.id, 'txn_') && Number.isSafeInteger(b.amount) && Number.isSafeInteger(b.fee));
        yield {
          reference: b.id,
          source: b.source || 'unknown',
          kind: 'BALANCE',
          status: b.status,
          amount: BigInt(b.amount),
          fee: BigInt(b.fee),
          currency: b.currency.toUpperCase(),
        };
      }
    },
  };
}
