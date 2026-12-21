'use client';
import {Copy,useLanguage} from '../../../../components/Language';
import {translate} from '../../../../lib/locale';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import AdminCard from '../../components/AdminCard';
import AdminPageHeader from '../../components/AdminPageHeader';

export default function AdminLogin() {
  const lang=useLanguage();
  const tr=text=>translate(lang,text);
  const router = useRouter();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(form),
      });
      const data = await res.json();

      if (data?.success) {
        router.replace(data.data.platform ? '/platform-admin' : '/admin/dashboard');
        return;
      }

      setError(data?.error || 'Invalid credentials');
    } catch (err) {
      setError('Unable to login. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <AdminPageHeader title={tr('Admin login')} description={tr("Enter your administrator credentials.")} />
        <AdminCard>
          <form method="post" className="space-y-4" onSubmit={submit}>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-neutral-800" htmlFor="email"><Copy>Email</Copy></label>
              <input
                id="email"
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                placeholder="admin@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-neutral-800" htmlFor="password"><Copy>Password</Copy></label>
              <input
                id="password"
                type="password"
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
            <label className="block text-sm font-semibold"><Copy>Authenticator or recovery code (if enrolled)</Copy>
              <input className="mt-2 w-full rounded-lg border p-3" autoComplete="one-time-code" type="password"
                onChange={e => setForm({...form,otp:e.target.value})} />
            </label>
            <a className="block text-sm underline" href="/recovery"><Copy>Recover access or set up MFA</Copy></a>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? tr('Signing in...') : tr('Sign in')}
            </button>
            {error && <p className="text-sm font-medium text-red-600">{lang==='ar'?tr('Invalid credentials'):error}</p>}
          </form>
        </AdminCard>
      </div>
    </div>
  );
}
