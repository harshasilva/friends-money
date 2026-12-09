/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: { root: process.cwd() },
  async rewrites() {
    return [
      { source: '/api/:path*', destination: 'http://localhost:3001/api/:path*' },
      { source: '/app.js', destination: 'http://localhost:3001/app.js' },
      { source: '/sw.js', destination: 'http://localhost:3001/sw.js' },
      { source: '/manifest.json', destination: 'http://localhost:3001/manifest.json' },
      { source: '/logo.svg', destination: 'http://localhost:3001/logo.svg' }
    ];
  }
};

export default nextConfig;
