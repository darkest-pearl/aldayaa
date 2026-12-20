'use client';
import { useState } from 'react';
import { PASSWORD_GUIDANCE } from '../../lib/password-policy';

const input = 'mt-1 block w-full rounded-lg border border-stone-300 bg-white p-3 text-base';
const button = 'rounded-lg bg-emerald-950 px-4 py-3 font-semibold text-white disabled:opacity-50';
export default function Recovery() {
  const [purpose, set] = useState('STAFF');
  const [code, enter] = useState('');
  const [message, notify] = useState('');
  const [result, show] = useState({});
  const [busy, wait] = useState(false);
  const replacing = ['ENROLL', 'STAFF_ENROLL'].includes(purpose);
  const enrollment = replacing || purpose === 'OPERATOR';
  async function submit(e) {
    e.preventDefault();
    const body = {
      ...Object.fromEntries(new FormData(e.currentTarget)),
      action: e.nativeEvent.submitter.value,
      purpose,
    };
    wait(true);
    notify('');
    try {
      const response = await fetch('/api/security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (!json.success) return notify(json.error);
      show(json.data);
      if (json.data.received) notify('If eligible, instructions will be sent to the registered address.');
      if (json.data.updated) {
        enter('');
        notify('Complete. Sign in again using a fresh code if enrolled.');
      }
    } catch {
      notify('Service unavailable');
    } finally {
      wait(false);
    }
  }
  return (
    <main className="mx-auto max-w-xl space-y-5 px-5 py-12 text-emerald-950">
      <h1 className="text-3xl font-semibold">Account access</h1>
      <label className="block">
        Choose a task
        <select
          className={input}
          value={purpose}
          onChange={(e) => {
            set(e.target.value);
            show({});
            enter('');
            notify('');
          }}
        >
          <option value="STAFF">Restaurant staff or owner password</option>
          <option value="STAFF_ENROLL">Enroll or replace a restaurant staff authenticator</option>
          <option value="QUOTE">Customer quotation access</option>
          <option value="ADMIN">Administrator password</option>
          <option value="ENROLL">Enroll or replace an administrator authenticator</option>
          <option value="OPERATOR">Accept an operator invitation</option>
        </select>
      </label>
      {purpose !== 'OPERATOR' && !result.seed && !result.updated && (
        <form method="post" onSubmit={submit} className="space-y-4 rounded-xl bg-stone-100 p-5">
          <label className="block">
            Registered email
            <input className={input} name="email" type="email" required />
          </label>
          {['STAFF', 'STAFF_ENROLL', 'QUOTE'].includes(purpose) && (
            <label className="block">
              {purpose.startsWith('STAFF') ? 'Restaurant URL slug' : 'Quotation reference'}
              <input className={input} name="reference" required />
            </label>
          )}
          <button className={button} value="request" disabled={busy}>
            Request a code
          </button>
        </form>
      )}
      <p role="status">{message}</p>
      {purpose === 'QUOTE' ? (
        <a className="underline" href="/customer">
          Enter your customer code
        </a>
      ) : result.updated ? (
        <div className="space-y-3">
          {result.codes && (
            <>
              <strong>Save these single-use recovery codes privately now. They appear once.</strong>
              {result.codes.map((c) => (
                <code className="block break-all" key={c}>
                  {c}
                </code>
              ))}
            </>
          )}
          {purpose.startsWith('STAFF') ? (
            <p>Return to your restaurant sign-in page.</p>
          ) : (
            <a href="/admin/login" className="underline">
              Administrator login
            </a>
          )}
        </div>
      ) : (
        <form method="post" onSubmit={submit} className="space-y-4 rounded-xl border p-5" key={purpose}>
          <label className="block">
            Code from email
            <input
              className={input}
              type="password"
              name="code"
              autoComplete="off"
              required
              readOnly={!!result.seed}
              value={code}
              onChange={(e) => enter(e.target.value)}
            />
          </label>
          {enrollment && !result.seed ? (
            <button value="begin" className={button} disabled={busy}>
              Set up authenticator
            </button>
          ) : (
            <>
              {result.seed && (
                <>
                  <p>
                    Enter this key privately in your authenticator. Use time-based codes with six digits every 30
                    seconds.
                  </p>
                  <code className="block break-all">{result.seed}</code>
                  <label className="block">
                    New authenticator code
                    <input required name="confirm" className={input} autoComplete="one-time-code" />
                  </label>
                </>
              )}
              {!replacing && <p>{PASSWORD_GUIDANCE}</p>}
              <label className="block">
                {replacing ? 'Current' : 'New'} password
                <input
                  className={input}
                  name="password"
                  type="password"
                  required
                  autoComplete={replacing ? 'current-password' : 'new-password'}
                />
              </label>
              {purpose !== 'OPERATOR' && (
                <label className="block">
                  Existing authenticator or recovery code if enrolled
                  <input className={input} name="otp" type="password" autoComplete="off" />
                </label>
              )}
              <button value="finish" className={button} disabled={busy}>
                Confirm and save
              </button>
            </>
          )}
        </form>
      )}
    </main>
  );
}
