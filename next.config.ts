import type { NextConfig } from 'next';

const config: NextConfig = {
    poweredByHeader: false,
    async headers() {
        return [
            { source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] },
            { source: '/service-worker.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] }
        ];
    }
};

export default config;
