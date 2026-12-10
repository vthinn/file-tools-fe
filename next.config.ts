import type { NextConfig } from 'next';

const devBackend = process.env.BACKEND_API_ORIGIN ?? process.env.BACKEND_DEV_ORIGIN;
const config: NextConfig = {
  async rewrites() {
    if (!devBackend) return [];
    return [{ source: '/api/:path*', destination: `${new URL(devBackend).origin}/api/:path*` }];
  },
};

export default config;
