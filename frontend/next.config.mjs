const API = process.env.NEUROSTACK_API || 'http://127.0.0.1:5050';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The browser talks to Next.js; Next.js forwards /api/* to the local Node server.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API}/api/:path*` }];
  },
};
export default nextConfig;
