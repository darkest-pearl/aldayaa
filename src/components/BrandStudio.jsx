'use client';
import { useState, useEffect } from 'react';
import Image from 'next/image';
import { assets, fonts, brandImage, palette, mediaPath } from '../lib/branding';
const button = 'rounded-lg bg-emerald-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
export default function BrandStudio({ slug, profile: p, update, owner }) {
  const [info, set] = useState(null),
    [message, say] = useState(''),
    [busy, wait] = useState(false);
  const base = '/api/restaurant-admin/branding?restaurantSlug=' + encodeURIComponent(slug);
  useEffect(() => {
    let live = true;
    fetch(base, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (live) set(j.data);
      })
      .catch(() => say('Workspace unavailable'));
    return () => {
      live = false;
    };
  }, [base]);
  async function act(body, file) {
    wait(true);
    say('');
    try {
      const r = await fetch(base + (file ? '&' + new URLSearchParams(body) : ''), {
        method: 'POST',
        headers: { 'Content-Type': file ? file.type : 'application/json' },
        body: file || JSON.stringify(body),
      });
      const j = await r.json();
      if (!j.success) throw Error();
      if (file && body.purpose !== 'gallery') update(assets[body.purpose], j.data.url);
      if (body.action === 'delete')
        for (const key of Object.values(assets)) if (p[key] === j.data.url) update(key, '');
      set((await (await fetch(base, { cache: 'no-store' })).json()).data);
      say(
        file && !body.replace && body.purpose !== 'gallery'
          ? 'Added to preview. Publish your profile to apply.'
          : 'Saved.'
      );
    } catch {
      say('Check your permissions, image or domain and try again.');
    } finally {
      wait(false);
    }
  }
  const preview = (url) =>
    url.startsWith('/api/media/') ? base + '&preview=' + encodeURIComponent(url.split('/').at(-1)) : url;
  const cover = p.coverUrl && brandImage(p.coverUrl) ? p.coverUrl : null;
  return (
    <section className="space-y-4 rounded-2xl border bg-white p-5">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="text-xl font-semibold">Website studio</h2>
        <a className="underline" href={'/r/' + slug} target="_blank" rel="noopener">
          View published site
        </a>
      </div>
      <div
        className="relative isolate overflow-hidden rounded-xl p-6 text-white"
        style={{ backgroundColor: palette(p.secondaryColor, '#143a31'), fontFamily: fonts[p.typography] }}
      >
        {cover && (
          <Image unoptimized fill className="absolute -z-10 object-cover opacity-40" alt="" src={preview(cover)} />
        )}
        <p className="text-xs uppercase tracking-widest">Preview</p>
        <div className="mt-8 flex items-center gap-3">
          {p.logoUrl && brandImage(p.logoUrl) && (
            <Image unoptimized width={52} height={52} className="rounded-full" src={preview(p.logoUrl)} alt="" />
          )}
          <strong className="text-3xl">{p.restaurantName}</strong>
        </div>
        <p>{p.tagline}</p>
        <p className="mt-3 max-w-xl">{p.description}</p>
        <div className="mt-5 h-1 w-20" style={{ background: palette(p.primaryColor, '#fff') }} />
      </div>
      <label className="block">
        Typography
        <select value={p.typography || 'modern'} onChange={(e) => update('typography', e.target.value)}>
          {Object.keys(fonts).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label className="block">
        Introduction
        <textarea
          maxLength={1200}
          value={p.description || ''}
          onChange={(e) => update('description', e.target.value)}
        />
      </label>
      <details>
        <summary>Arabic content</summary>
        {['restaurantName', 'tagline', 'description', 'address', 'cuisineType'].map((k) => (
          <label className="block" key={k}>
            {k}
            <input
              dir="rtl"
              lang="ar"
              maxLength={1200}
              value={p.arabic?.[k] || ''}
              onChange={(e) => update('arabic', { ...p.arabic, [k]: e.target.value })}
            />
          </label>
        ))}
      </details>
      <form
        className="grid gap-3 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const replace = f.get('replace');
          if (replace && !window.confirm('Replace this image in the live library now?')) return;
          act({ purpose: f.get('purpose'), label: f.get('label'), ...(replace ? { replace } : {}) }, f.get('file'));
        }}
      >
        <label>
          Image purpose
          <select name="purpose">
            {['logo', 'cover', 'favicon', ...(info?.gallery ? ['gallery'] : [])].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Replace a matching image
          <select name="replace">
            <option value="">Add a new image</option>
            {info?.media.map((m) => (
              <option value={m.id} key={m.id}>
                {m.purpose} / {m.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Image description
          <input required maxLength={90} name="label" />
        </label>
        <label>
          JPEG, PNG or WebP up to 2 MB
          <input required name="file" type="file" accept="image/jpeg,image/png,image/webp" />
        </label>
        <button disabled={busy} className={button}>
          Upload image
        </button>
      </form>
      <p className="text-sm">
        Publish the profile below to use your selections. Publish gallery images individually. Replacing or deleting
        a published image takes effect immediately.
      </p>
      <div className="flex flex-wrap gap-3">
        {info?.media.map((m) => (
          <div className="w-36 space-y-2 rounded-xl border p-2" key={m.id}>
            <Image
              unoptimized
              alt={m.label}
              src={preview(mediaPath(slug, m.id))}
              width={128}
              height={80}
              className="h-20 rounded-lg object-cover"
            />
            <p className="break-words text-sm">
              {m.purpose} / {m.label}
            </p>
            <span>{m.published ? 'Published' : 'Draft'} </span>
            {m.purpose === 'gallery' && (
              <button
                className="me-3 underline"
                disabled={busy}
                onClick={() => act({ id: m.id, action: m.published ? 'unpublish' : 'publish' })}
              >
                {m.published ? 'Unpublish' : 'Publish'}
              </button>
            )}
            {m.purpose !== 'gallery' && (
              <button className="me-3 underline" onClick={() => update(assets[m.purpose], mediaPath(slug, m.id))}>
                Use
              </button>
            )}
            <button
              disabled={busy}
              className="text-red-800 underline"
              onClick={() => {
                if (window.confirm('Remove this image from the live site and library?'))
                  act({ action: 'delete', id: m.id });
              }}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
      {owner && (
        <details>
          <summary>Custom domains</summary>
          <form
            className="my-4 flex gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              act({ action: 'claim', host: new FormData(e.currentTarget).get('host') });
            }}
          >
            <input name="host" aria-label="Domain" placeholder="dining.example.org" required />
            <button className={button} disabled={busy}>
              Request verification
            </button>
          </form>
          {info?.domains.map((d) => (
            <div key={d.id} className="space-y-2 border-t py-3">
              <p>
                {d.host} / {d.state} {d.canonical ? ' / Canonical' : ''}
              </p>
              <p className="break-all text-sm">
                Verification record for review only. TXT _aldayaa.{d.host} = aldayaa={d.challenge}
              </p>
              {d.state === 'ACTIVE' && (
                <button className="me-4 underline" onClick={() => act({ action: 'canonical', id: d.id })}>
                  Set canonical
                </button>
              )}
              <button
                className="text-red-800 underline"
                onClick={() => {
                  if (window.confirm('Revoke this domain immediately?')) act({ action: 'revoke', id: d.id });
                }}
              >
                Revoke
              </button>
            </div>
          ))}
        </details>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
