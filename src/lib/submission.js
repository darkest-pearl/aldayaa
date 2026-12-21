// Only opaque intent hashes and UUIDs survive a reload. Never store the order or the destination.
export async function submission(scope, signature) {
  const bytes = new TextEncoder().encode(JSON.stringify([location.pathname, scope, signature]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const slot = 'intent:' + Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
  const key = sessionStorage.getItem(slot) || crypto.randomUUID();
  sessionStorage.setItem(slot, key);
  return {
    key,
    done() {
      if (sessionStorage.getItem(slot) === key) sessionStorage.removeItem(slot);
    },
  };
}
