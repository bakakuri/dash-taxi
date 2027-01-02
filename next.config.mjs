// კონტენტის დაცვის წესი: გვერდს მხოლოდ საკუთარი სერვერიდან (და სარეზერვო რუკიდან) შეუძლია ჩატვირთვა.
// TILE_URL ან VECTOR_TILES_URL სხვა მისამართზე თუ გადაიყვან, ის აქაც ჩაწერე.
const MAPS = 'https://tile.openstreetmap.org https://tiles.openfreemap.org';
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${MAPS}`,
  "font-src 'self' data:",
  `connect-src 'self' ${MAPS}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** @type {import('next').NextConfig} */
export default {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: CSP },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=()' },
      ],
    }];
  },
};
