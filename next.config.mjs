/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  experimental: {
    // Loads src/instrumentation.ts at server start (weekly supply list email)
    instrumentationHook: true,
    serverComponentsExternalPackages: ['square'],
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'graph.facebook.com' },
      { protocol: 'https', hostname: 'platform-lookaside.fbsbx.com' },
      // Product photos synced from the Square catalog
      { protocol: 'https', hostname: 'items-images-production.s3.us-west-2.amazonaws.com' },
    ],
  },
  // Preserve inbound links from the retired Squarespace site
  async redirects() {
    return [
      { source: '/private-tastings-comfort-tx', destination: '/saturdays-in-comfort', permanent: true },
      { source: '/join-the-club', destination: '/club', permanent: true },
      { source: '/faqs', destination: '/apple-trees', permanent: true },
    ]
  },
}

export default nextConfig
