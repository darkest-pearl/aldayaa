import jwt from 'jsonwebtoken';
import Stripe from 'stripe';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function contract(t, env, db) {
  const sessions = new Map(),
    payments = new Map(),
    refunds = new Map(),
    keys = new Set();
  const control = { sessions, payments, refunds, keys, origin: env.APP_ORIGIN };
  control.olderSession = (cookie) => {
    const [name, token] = cookie.split('=');
    const claims = jwt.verify(token, env.ADMIN_JWT_SECRET);
    return name + '=' + jwt.sign({ ...claims, iat: claims.iat - 600, exp: claims.exp - 600 }, env.ADMIN_JWT_SECRET);
  };
  const server = createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    let body = '';
    for await (const chunk of req) body += chunk;
    const form = new URLSearchParams(body);
    const send = (data) => {
      if (!data) res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data || { error: { message: 'Unknown fixture' } }));
    };
    if (
      req.headers['stripe-version'] !== Stripe.API_VERSION ||
      req.headers.authorization !== 'Bearer ' + env.STRIPE_TEST_KEY
    )
      return send();
    if (path === '/v1/account')
      return send({ charges_enabled: true, id: control.account || env.STRIPE_TEST_ACCOUNT });
    const last = path.split('/').at(-1);
    const list = (data) => send({ object: 'list', data, has_more: false, url: path });
    const key = req.headers['idempotency-key'];
    if (path === '/v1/invoices') return list(control.invoiced ? [{ status: 'open' }] : []);
    if (path === '/v1/subscriptions') return list(control.competing ? [{ status: 'active' }] : []);
    if (path === '/v1/balance_transactions') return list(control.balances || []);
    if (path === '/v1/payouts') return list(control.payouts || []);
    if (path === '/v1/checkout/sessions' && form.get('mode') === 'setup') {
      const setup = form.get('metadata[setup]'),
        subscription = form.get('metadata[subscription]');
      if (
        !setup ||
        !subscription ||
        form.get('setup_intent_data[metadata][setup]') !== setup ||
        key !== 'setup:' + setup ||
        (!form.get('customer') && form.get('customer_creation') !== 'always')
      )
        return send();
      const id = 'cs_test_setup_' + setup;
      if (!sessions.has(id))
        sessions.set(id, {
          id,
          metadata: { setup, subscription },
          client_reference_id: setup,
          mode: 'setup',
          livemode: false,
          status: 'open',
          url: 'https://checkout.stripe.com/c/pay/' + id,
          customer: form.get('customer'),
        });
      return send(sessions.get(id));
    }
    if (control.gate && (control.gate.point==='prepare'?path==='/v1/payment_intents':last==='confirm')) {
      const gate=control.gate;
      control.gate=null;
      gate.arrived.resolve();
      await gate.release.promise;
    }
    if (path === '/v1/payment_intents') {
      const collection = form.get('metadata[collection]'),
        subscription = form.get('metadata[subscription]'),
        revision = form.get('metadata[revision]');
      if (
        !collection ||
        !subscription ||
        !revision ||
        key !== 'invoice:' + collection ||
        form.get('confirm') !== 'false'
      )
        return send();
      const id = 'pi_invoice_' + collection;
      if (!payments.has(id))
        payments.set(id, {
          id,
          metadata: { subscription, collection, revision },
          customer: form.get('customer'),
          currency: form.get('currency'),
          amount: Number(form.get('amount')),
          status: 'requires_payment_method',
          livemode: false,
        });
      return send(payments.get(id));
    }
    if (last === 'confirm') {
      const p = payments.get(path.split('/').at(-2));
      if (
        !p ||
        !key.startsWith('collect:' + p.metadata.collection + ':') ||
        form.get('off_session') !== 'true' ||
        payments.get(form.get('payment_method'))?.customer !== p.customer
      )
        return send();
      if (!keys.has(key)) {
        keys.add(key);
        if (!control.decline) {
          p.status = 'succeeded';
          p.amount_received = p.amount;
          p.latest_charge = {
            id: 'ch_' + p.id,
            payment_intent: p.id,
            customer: p.customer,
            status: 'succeeded',
            currency: p.currency,
            amount: p.amount,
            amount_captured: p.amount,
            amount_refunded: 0,
            disputed: false,
            paid: true,
            captured: true,
            livemode: false,
          };
        }
      }
      if (control.interrupt) {
        res.destroy();
        return;
      }
      return send(p);
    }
    if (req.method === 'GET') return send(sessions.get(last) || payments.get(last) || refunds.get(last));
    if (path === '/v1/checkout/sessions') {
      const attempt = form.get('metadata[attempt]'),
        checkout = form.get('metadata[checkout]');
      if (
        !attempt ||
        key !== 'checkout:' + attempt ||
        form.get('success_url') !== env.APP_ORIGIN + '/customer' ||
        form.get('cancel_url') !== form.get('success_url') ||
        form.get('payment_intent_data[metadata][attempt]') !== attempt
      )
        return send();
      keys.add(key);
      const id = 'cs_test_' + attempt;
      if (!sessions.has(id))
        sessions.set(id, {
          id,
          mode: 'payment',
          livemode: false,
          client_reference_id: attempt,
          metadata: { attempt, checkout },
          amount_total: Number(form.get('line_items[0][price_data][unit_amount]')),
          currency: form.get('line_items[0][price_data][currency]'),
          url: 'https://checkout.stripe.com/c/pay/' + id,
          status: 'open',
          payment_status: 'unpaid',
        });
      if (control.disconnect) {
        res.destroy();
        return;
      }
      return send(sessions.get(id));
    }
    if (path === '/v1/refunds') {
      const request = form.get('metadata[request]'),
        payment = form.get('metadata[payment]');
      const p = payments.get(form.get('payment_intent'));
      if (!p || key !== 'refund:' + request) return send();
      keys.add(key);
      const id = 're_' + request;
      if (!refunds.has(id))
        refunds.set(id, {
          id,
          amount: Number(form.get('amount')),
          currency: p.currency,
          status: 'pending',
          charge: p.latest_charge.id,
          payment_intent: p.id,
          metadata: { request, payment },
        });
      return send(refunds.get(id));
    }
    return send();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  env.PAYMENT_CONTRACT_PORT = String(server.address().port);
  await db.query('INSERT INTO "PaymentSandbox"(id,merchant,"databaseName") VALUES ($1,$2,current_database())', [
    env.PAYMENT_SANDBOX_ID,
    env.STRIPE_TEST_ACCOUNT,
  ]);
  control.finish = (url) => {
    const s = sessions.get(url.split('/').at(-1)),
      id = s.metadata.setup;
    s.customer ||= 'cus_' + id;
    s.status = 'complete';
    s.setup_intent = 'seti_' + id;
    payments.set(s.setup_intent, {
      id: s.setup_intent,
      customer: s.customer,
      metadata: s.metadata,
      usage: 'off_session',
      status: 'succeeded',
      payment_method: 'pm_' + id,
      livemode: false,
    });
    payments.set('pm_' + id, { id: 'pm_' + id, customer: s.customer, type: 'card', livemode: false });
    return s;
  };
  control.capture = (s) => {
    const id = 'pi_' + s.metadata.attempt;
    Object.assign(s, { status: 'complete', payment_status: 'paid', payment_intent: id });
    const amount = s.amount_total,
      currency = s.currency;
    const p = {
      id,
      amount,
      currency,
      status: 'succeeded',
      amount_received: amount,
      livemode: false,
      metadata: { ...s.metadata },
      latest_charge: {
        id: 'ch_' + s.metadata.attempt,
        amount,
        currency,
        livemode: false,
        amount_captured: amount,
        amount_refunded: 0,
        payment_intent: id,
        captured: true,
        paid: true,
        status: 'succeeded',
      },
    };
    payments.set(id, p);
    return p;
  };
  const stripe = new Stripe(env.STRIPE_TEST_KEY);
  control.emit = (id, opts = {}) => {
    const payload = JSON.stringify({
      object: 'event',
      id: opts.event || 'evt_' + randomUUID().replaceAll('-', ''),
      type: opts.type || 'payment_intent.succeeded',
      api_version: Stripe.API_VERSION,
      livemode: false,
      account: env.STRIPE_TEST_ACCOUNT,
      data: { object: { id } },
      ...opts.fields,
    });
    const header = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: opts.secret || env.STRIPE_TEST_WEBHOOK,
      timestamp: Math.floor(Date.now() / 1000) + (opts.age || 0),
    });
    return fetch(env.APP_ORIGIN + '/api/commercial/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': header, 'content-type': 'application/json' },
      body: payload + (opts.append || ''),
    });
  };
  control.run = async (overrides = {}, expected = 0) => {
    const worker = spawn(process.execPath, ['scripts/billing.js'], {
      env: { ...env, ...overrides },
      windowsHide: true,
      stdio: 'ignore',
      timeout: 45000,
    });
    const [code] = await once(worker, 'exit');
    assert.equal(code, expected, 'billing worker exit');
  };
  return control;
}
