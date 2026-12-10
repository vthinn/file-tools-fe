import type { NextConfig } from 'next';

const devBackend = process.env.BACKEND_API_ORIGIN ?? process.env.BACKEND_DEV_ORIGIN;
const config: NextConfig = {
  experimental: {
    // Match the backend's video upload limit and allow for merge multipart overhead.
    proxyClientMaxBodySize: 250_000_000 + 128 * 1024,
  },
  async rewrites() {
    if (!devBackend) return [];
    return [{ source: '/api/:path*', destination: `${new URL(devBackend).origin}/api/:path*` }];
  },
};

export default config;
