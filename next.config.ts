import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  compress: true,
  poweredByHeader: false,
  reactStrictMode: true,
  output: "standalone",
  // Prevent Prisma from being bundled into the Lambda JS chunk.
  // Prisma uses native binaries that must stay as external node_modules.
  // Bundling them inflates the cold-start bundle and can cause runtime errors.
  serverExternalPackages: ['@prisma/client', '.prisma/client'],
  outputFileTracingIncludes: {
    '/*': [
      './node_modules/@prisma/client/package.json',
      './node_modules/@prisma/client/index.js',
      './node_modules/@prisma/client/default.js',
      './node_modules/@prisma/client/runtime/library.js',
      './node_modules/@prisma/client/runtime/library.mjs',
      './node_modules/@prisma/client/runtime/binary.js',
      './node_modules/@prisma/client/runtime/binary.mjs',
      './node_modules/.prisma/client/package.json',
      './node_modules/.prisma/client/index.js',
      './node_modules/.prisma/client/default.js',
      './node_modules/.prisma/client/client.js',
      './node_modules/.prisma/client/schema.prisma',
      './node_modules/.prisma/client/libquery_engine-*',
      './prisma/schema.prisma',
    ],
  },
  outputFileTracingExcludes: {
    '*': [
      './node_modules/typescript/**',
      './node_modules/@prisma/client/runtime/*.map',
      './node_modules/@prisma/client/runtime/*.d.ts',
      './node_modules/@prisma/client/runtime/*.d.mts',
      './node_modules/@prisma/client/runtime/react-native*',
      './node_modules/@prisma/client/runtime/edge*',
      './node_modules/@prisma/client/runtime/wasm*',
      './node_modules/@prisma/client/runtime/query_compiler*',
      './node_modules/@prisma/client/runtime/query_engine*',
      './node_modules/.prisma/client/query_engine_bg.*',
      './node_modules/.prisma/client/wasm*',
      './node_modules/.prisma/client/edge*',
      './node_modules/.prisma/client/*.d.ts',
    ],
  },
  experimental: {
    staticGenerationMaxConcurrency: 1,
    optimizePackageImports: ['lucide-react'],
    serverActions: {
      bodySizeLimit: '2mb',
    },
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 86400,
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    localPatterns: [
      { pathname: '/**' },
    ],
    qualities: [60, 75, 85],
    remotePatterns: [
      { hostname: "images.unsplash.com" },
      { hostname: "placehold.co" },
      { hostname: "res.cloudinary.com" },
    ],
  },
  headers: async () => [
    // ─── Security headers: applied to every route ─────────────────────────────
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-XSS-Protection', value: '1; mode=block' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=31536000; includeSubDomains',
        },
        {
          key: 'Content-Security-Policy',
          value: [
            "default-src 'self'",
            "base-uri 'self'",
            "frame-ancestors 'none'",
            "object-src 'none'",
            "form-action 'self'",
            `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV !== 'production' ? " 'unsafe-eval'" : ''}`,
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
            "font-src 'self' data: https://fonts.gstatic.com",
            "img-src 'self' data: blob: https://res.cloudinary.com https://images.unsplash.com https://placehold.co",
            "media-src 'self' blob: https://res.cloudinary.com",
            "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
            "connect-src 'self' https://api.cloudinary.com https://res.cloudinary.com https://nominatim.openstreetmap.org https://wa.me",
          ].join('; '),
        },
        {
          key: 'Permissions-Policy',
          value: 'camera=(), microphone=(), geolocation=()',
        },
      ],
    },
    // ─── CDN Cache-Control for public storefront pages ─────────────────────────
    // s-maxage=60       → CloudFront caches the rendered HTML for 60 s
    // stale-while-revalidate=300 → serves stale while origin re-renders (ISR)
    // This is the key fix for the 10–20 s load time: once CloudFront has a copy
    // it serves it in <100 ms instead of hitting Lambda + Supabase every time.
    {
      source: '/',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=60, stale-while-revalidate=300' }],
    },
    {
      source: '/shop',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=60, stale-while-revalidate=300' }],
    },
    {
      source: '/about',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=600' }],
    },
    {
      source: '/contact',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=600' }],
    },
    {
      source: '/category/:slug*',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=60, stale-while-revalidate=300' }],
    },
    {
      source: '/products/:slug*',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=60, stale-while-revalidate=300' }],
    },
    {
      source: '/(delivery-policy|privacy|terms|refund-policy)',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=3600, stale-while-revalidate=7200' }],
    },
    // ─── Never cache private/dynamic routes at CDN ────────────────────────────
    {
      source: '/api/:path*',
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
    },
    {
      source: '/api/settings',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=30, stale-while-revalidate=120' }],
    },
    {
      source: '/admin/:path*',
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
    },
    {
      source: '/account/:path*',
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
    },
    {
      source: '/checkout/:path*',
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
    },
    {
      source: '/order-confirmation/:path*',
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
    },
    // ─── Sitemap & robots: publicly cacheable, refresh hourly ─────────────────
    {
      source: '/sitemap.xml',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=3600, stale-while-revalidate=7200' }],
    },
    {
      source: '/robots.txt',
      headers: [{ key: 'Cache-Control', value: 'public, s-maxage=86400, stale-while-revalidate=604800' }],
    },

  ],
};

export default nextConfig;
