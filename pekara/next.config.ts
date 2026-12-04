import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';

import { securityHeaders } from './src/config/security-headers.ts';

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Browser tests must not contend with an open IDE development server's lock.
  distDir:
    process.env.NODE_ENV === 'development' &&
    process.env.E2E_ISOLATED_DEV === 'true'
      ? '.next-e2e'
      : '.next',
  poweredByHeader: false,
  // A literal public flag lets the production bundler remove disabled client
  // telemetry, including error-boundary imports, without changing enabled SDKs.
  env: {
    NEXT_PUBLIC_SENTRY_ENABLED:
      process.env.NEXT_PUBLIC_SENTRY_ENABLED === 'true' ? 'true' : 'false',
  },
  experimental: {
    serverActions: {
      // A 3 MiB image leaves room for multipart framing and bounded product fields.
      bodySizeLimit: '4mb',
    },
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.public.blob.vercel-storage.com',
        pathname: '/products/**',
      },
    ],
  },
};

export default withSentryConfig(nextConfig, {
  authToken: process.env.SENTRY_AUTH_TOKEN,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  release: process.env.SENTRY_RELEASE
    ? { name: process.env.SENTRY_RELEASE }
    : undefined,
  silent: true,
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN,
    deleteSourcemapsAfterUpload: true,
  },
});
