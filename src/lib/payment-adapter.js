import { recurring } from './recurring-adapter.js';
import Stripe from 'stripe';
import { check } from './payment-boundary.js';

const version = '2026-12-16.endive';
const types = new Map([
  ...['completed', 'expired', 'async_payment_succeeded', 'async_payment_failed'].map((t) => [
    'checkout.session.' + t,
    'cs_test_',
  ]),
  ...['succeeded', 'payment_failed', 'processing', 'canceled', 'amount_capturable_updated'].map((t) => [
    'payment_intent.' + t,
    'pi_',
  ]),
  ...['created', 'updated', 'failed'].map((t) => ['refund.' + t, 're_']),
  ['charge.refunded', 'ch_'],
  ['charge.dispute.created', 'dp_'],
]);
const objectId = (id, prefix) =>
  typeof id === 'string' && id.startsWith(prefix) && /^[A-Za-z0-9_]{4,128}$/.test(id);
function sdk(c) {
  return new Stripe(c.key, {
    apiVersion: version,
    timeout: 5000,
    maxNetworkRetries: 0,
    telemetry: false,
    ...(c.port ? { protocol: 'http', host: '127.0.0.1', port: c.port } : {}),
  });
}
export function signedEvent(c, bytes, header) {
  const e = sdk(c).webhooks.constructEvent(bytes, header, c.secret, 300);
  const t = Number(header.match(/(?:^|,)t=(\d+)(?:,|$)/)?.[1]);
  check(
    Math.abs(Date.now() / 1000 - t) <= 300 &&
      e.object === 'event' &&
      e.livemode === false &&
      (!e.account || e.account === c.merchant) &&
      !e.context &&
      e.api_version === version &&
      objectId(e.id, 'evt_')
  );
  const prefix = types.get(e.type);
  if (!prefix) return null;
  const o = e.data.object;
  check(objectId(o.id, prefix) && o.livemode !== true);
  if (e.type === 'charge.dispute.created') check(objectId(o.charge, 'ch_'));
  return {
    riskCharge: e.type === 'charge.dispute.created' ? o.charge : e.type === 'charge.refunded' ? o.id : null,
    providerEventId: e.id,
    eventType: e.type,
    relatedEntityId: o.id,
  };
}
function sameMoney(o, i, field) {
  check(o.currency === i.currency.toLowerCase(), 'CURRENCY_MISMATCH');
  check(Number.isSafeInteger(o[field]) && BigInt(o[field]) === i.expected, 'AMOUNT_MISMATCH');
}
function linked(o, a) {
  check(o.livemode === false && o.metadata?.attempt === a.id && o.metadata.checkout === a.checkoutId);
}
export function supported(currency, amount) {
  const minimum = { AED: 200n, USD: 50n }[currency];
  return !!minimum && amount >= minimum && amount <= 99999999n;
}
// Adapter contract: return only validated identifiers, hosted URL and normalized states.
// Transient failures throw without a kind. Neither errors nor responses go to logs.
export async function provider(c) {
  const client = sdk(c);
  const account = await client.accounts.retrieve();
  check(account.id === c.merchant, 'UNEXPECTED_MERCHANT');
  async function capture(a, id) {
    const i = a.checkout;
    const pi = await client.paymentIntents.retrieve(id, { expand: ['latest_charge'] });
    check(pi.id === id);
    linked(pi, a);
    sameMoney(pi, i, 'amount');
    if (pi.status !== 'succeeded')
      return {
        state: ['requires_payment_method', 'canceled'].includes(pi.status) ? 'FAILED' : 'PENDING',
        intent: id,
        canceled: pi.status === 'canceled',
      };
    sameMoney(pi, i, 'amount_received');
    const charge = pi.latest_charge;
    check(
      charge?.payment_intent === id &&
        objectId(charge.id, 'ch_') &&
        charge.livemode === false &&
        charge.paid === true &&
        charge.captured === true &&
        charge.status === 'succeeded',
      'NOT_CAPTURED'
    );
    sameMoney(charge, i, 'amount_captured');
    sameMoney(charge, i, 'amount');
    check(Number.isSafeInteger(charge.amount_refunded));
    return {
      state: 'CAPTURED',
      intent: id,
      charge: charge.id,
      refunded: BigInt(charge.amount_refunded),
      disputed: charge.disputed,
    };
  }
  return {
    recurring: recurring(client, c, account),
    async locate(event) {
      const id = event.relatedEntityId;
      if (id.startsWith('cs_')) return (await client.checkout.sessions.retrieve(id)).metadata?.attempt;
      if (id.startsWith('pi_')) return (await client.paymentIntents.retrieve(id)).metadata?.attempt;
      if (id.startsWith('re_')) return (await client.refunds.retrieve(id)).metadata?.request;
      return null;
    },
    async checkout(a) {
      const i = a.checkout;
      if (!a.providerSession) check(account.charges_enabled === true, 'CHECKOUT_DISABLED');
      const metadata = { attempt: a.id, checkout: i.id };
      const back = c.origin + '/customer';
      if (!a.providerSession) check(Date.now() - a.createdAt.getTime() < 23 * 3600000, 'IDEMPOTENCY_WINDOW');
      const s = a.providerSession
        ? await client.checkout.sessions.retrieve(a.providerSession)
        : await client.checkout.sessions.create(
            {
              mode: 'payment',
              client_reference_id: a.id,
              metadata,
              payment_intent_data: { metadata },
              adaptive_pricing: { enabled: false },
              success_url: back,
              cancel_url: back,
              line_items: [
                {
                  quantity: 1,
                  price_data: {
                    currency: i.currency.toLowerCase(),
                    unit_amount: Number(i.expected),
                    product_data: { name: 'Restaurant setup and first service period' },
                  },
                },
              ],
            },
            { idempotencyKey: 'checkout:' + a.id }
          );
      check(
        objectId(s.id, 'cs_test_') &&
          (!a.providerSession || a.providerSession === s.id) &&
          s.mode === 'payment' &&
          s.client_reference_id === a.id
      );
      linked(s, a);
      sameMoney(s, i, 'amount_total');
      const result = { session: s.id, state: 'PENDING' };
      if (s.payment_intent) {
        check(objectId(s.payment_intent, 'pi_'));
        Object.assign(result, await capture(a, s.payment_intent));
      }
      if (result.state === 'CAPTURED') {
        check(s.status === 'complete' && s.payment_status === 'paid', 'SESSION_INCONSISTENT');
      } else if (
        s.status === 'expired' &&
        s.payment_status === 'unpaid' &&
        (!s.payment_intent || result.canceled)
      ) {
        result.state = 'EXPIRED';
      } else if (
        s.status === 'open' &&
        s.payment_status === 'unpaid' &&
        (!s.payment_intent || result.state === 'FAILED')
      ) {
        check(
          typeof s.url === 'string' &&
            /^https:\/\/checkout\.stripe\.com\/[^\s\\]+$/.test(s.url) &&
            new URL(s.url).origin === 'https://checkout.stripe.com',
          'INVALID_HOST'
        );
        result.url = s.url;
        if (!s.payment_intent) result.state = 'OPEN';
      }
      return result;
    },
    async refund(r, a) {
      const p = a.checkout.payment;
      const paid = await capture(a, p.providerIntent);
      check(paid.state === 'CAPTURED' && paid.charge === p.providerCharge && p.captured === a.checkout.expected);
      let id = r.providerRefund;
      if (!id) {
        check(Date.now() - r.approvedAt.getTime() < 23 * 3600000, 'IDEMPOTENCY_WINDOW');
        const created = await client.refunds.create(
          {
            payment_intent: p.providerIntent,
            amount: Number(r.amount),
            metadata: { request: r.id, payment: r.paymentId },
          },
          { idempotencyKey: 'refund:' + r.id }
        );
        id = created.id;
      }
      check(objectId(id, 're_'), 'REFUND_MISMATCH');
      const o = await client.refunds.retrieve(id);
      check(
        o.id === id &&
          o.payment_intent === p.providerIntent &&
          o.charge === p.providerCharge &&
          o.metadata?.request === r.id &&
          o.metadata.payment === r.paymentId &&
          o.livemode !== true,
        'REFUND_MISMATCH'
      );
      sameMoney(o, { currency: p.currency, expected: r.amount }, 'amount');
      return {
        providerRefund: id,
        state:
          o.status === 'succeeded' ? 'SUCCEEDED' : ['failed', 'canceled'].includes(o.status) ? 'FAILED' : 'PENDING',
      };
    },
  };
}
