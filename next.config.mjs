const nextConfig = {
  images: {
    remotePatterns: [],
    localPatterns:[{pathname:'/images/**'}]
  },
  // Proxy discards client routing headers, then supplies an approved slug.
  // Relative destinations keep the request internal even behind loopback TLS termination.
  async rewrites() {
    return {
      beforeFiles: ['', '/menu', '/gallery', '/order', '/reservations', '/table/:table'].map(path=>({
        source:path||'/',
        has:[{type:'header',key:'x-tenant-slug',value:'(?<tenant>[a-z0-9-]+)'}],
        destination:'/r/:tenant'+path,
      })),
    };
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
        ],
      },
      ...['/recovery', '/api/security', '/api/platform/operations', '/customer', '/api/customer', '/api/platform/quotations'].map(source => ({
        source, headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" },
        ],
      })),
    ];
  }
};

export default nextConfig;
