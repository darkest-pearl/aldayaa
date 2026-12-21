const media = /^\/api\/media\/[a-z0-9-]+\/[a-f0-9-]{36}$/;
export const localImage = (url) =>
  typeof url === 'string' && /^\/images\/(?:[a-zA-Z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(url);
export const brandImage = (url) => !url || localImage(url) || media.test(url);
export function safeLink(value) {
  if (!value) return true;
  if (!/^https:\/\/[^\s\\<>"']+$/i.test(value) || value.length > 800) return false;
  try {
    const u = new URL(value);
    return (
      !u.username &&
      !u.password &&
      !u.port &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname) &&
      !u.hostname.endsWith('.local')
    );
  } catch {
    return false;
  }
}
export const assets = { logo: 'logoUrl', cover: 'coverUrl', favicon: 'faviconUrl' };
export const mediaPath = (slug, id) => '/api/media/' + slug + '/' + id;
export const palette = (s, fallback) => (/^#[0-9a-f]{6}$/i.test(s) ? s : fallback);
export const fonts = {
  modern: 'system-ui, sans-serif',
  classic: 'Georgia, serif',
  humanist: 'Trebuchet MS, Tahoma, sans-serif',
};
