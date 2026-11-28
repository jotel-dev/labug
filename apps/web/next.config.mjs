import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

/** @param {string} phase @returns {import('next').NextConfig} */
const nextConfig = (phase) => ({
  typescript: {
    tsconfigPath:
      phase === PHASE_DEVELOPMENT_SERVER
        ? 'tsconfig.json'
        : 'tsconfig.check.json',
  },
  // Keep the reviewed repository engineering rules authoritative.
  agentRules: false,
  poweredByHeader: false,
  reactStrictMode: true,
  allowedDevOrigins: ['127.0.0.1'],
  outputFileTracingIncludes: {
    '/**': ['../../packages/shared/fixtures/artifacts/**/*'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
      },
    ];
  },
});
export default nextConfig;
