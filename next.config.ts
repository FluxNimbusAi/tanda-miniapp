import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const authUrl = process.env.AUTH_URL;
const allowedDevOrigins = authUrl ? [new URL(authUrl).host] : [];

const isDev = process.env.NODE_ENV === 'development';
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://world-id-assets.com",
  "connect-src 'self' https://worldcoin.org https://world.org https://*.worldcoin.org https://*.world.org wss://*.worldcoin.org wss://*.world.org https://*.toolsforhumanity.com https://*.g.alchemy.com https://worldchain.drpc.org https://*.tenderly.co https://*.publicnode.com https://raw.githubusercontent.com https://*.worldscan.org https://fluxnimbusai.com",
  "frame-src 'self' https://worldcoin.org https://world.org https://*.worldcoin.org https://*.world.org",
  "frame-ancestors 'self' https://worldcoin.org https://world.org https://*.worldcoin.org https://*.world.org https://farcaster.xyz https://*.farcaster.xyz https://warpcast.com https://*.warpcast.com https://base.org https://*.base.org https://wallet.coinbase.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // ENGINE-81a (Flux ruling 2026-11-28): bridge Vercel's plain TARGET_CHAIN
  // into client bundles at build time (src/lib/wallet.ts defaults to Sepolia
  // 11155111 when unset).
  env: { TARGET_CHAIN: process.env.TARGET_CHAIN },
  // Hosting Plan B (ADR-0009): self-contained Node server output for the
  // production Dockerfile (hosting/Dockerfile). Adds .next/standalone to the
  // build; does not change `next dev` or existing `next start` behaviour.
  output: 'standalone',
  // Pin the trace root to this project. Without it Next 15 infers the git
  // repo root, which nests the standalone layout under
  // .next/standalone/.worktrees/<name>/ when building from a worktree.
  // Explicit is also what the Next docs recommend for Docker determinism.
  outputFileTracingRoot: path.dirname(fileURLToPath(import.meta.url)),
  outputFileTracingExcludes: { '*': ['./tanda-miniapp/**', './**/node_modules/.pnpm/**'] },
  images: {
    domains: ['static.usernames.app-backend.toolsforhumanity.com'],
  },
  allowedDevOrigins,
  reactStrictMode: false,
  // Wave V3 (VPGVD): RootLayout awaits sessionWithBudget(), triggering Next 15 streaming
  // metadata into <body> for browser UAs (failing Lighthouse SEO meta-description).
  // Metadata is 100% static, so emit synchronous <head> tags for all UAs.
  htmlLimitedBots: /.*/,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: CONTENT_SECURITY_POLICY,
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(self)',
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
        ],
      },
      {
        source: '/.well-known/:path*',
        headers: [
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
          {
            key: 'Content-Type',
            value: 'application/json; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=300',
          },
        ],
      },
      {
        source: '/tandahbs-poc-v1.json',
        headers: [
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
          {
            key: 'Content-Type',
            value: 'application/json; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=300',
          },
        ],
      },
      {
        source: '/learn',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/tandahbs-issuer-keys.json',
        headers: [
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
          {
            key: 'Content-Type',
            value: 'application/json; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=300',
          },
        ],
      },
    ];
  },
  webpack(config) {
    if (config.cache && typeof config.cache === 'object') {
      config.cache = {
        ...config.cache,
        version: `${config.cache.version ?? 'next'}-nl-v2-postcss-strip-2-vendor-layer-hbs-pass3-12b`,
      };
    }
    return config;
  },
  // UX-TRUST P0 (owner brief 12-03) — the split-home fold at the EDGE: true
  // 308s BEFORE middleware/render, so deep links (World App entrypoints,
  // /guide crawlers, stale pushes) never receive a JS-only redirect. The
  // route-level redirects stay as the in-app (client nav) backstop.
  async redirects() {
    return [
      { source: '/home', destination: '/', permanent: true },
      { source: '/guide', destination: '/#how-it-works', permanent: true },
      // U6-C (owner 12-14, card t_9d121030): Trust Studio eliminated, redirect to Home crown.
      // Trust Scan lives on Home at #wallet-trust-showcase. Config-level 308
      // fires at the edge before middleware/render; the trust page backstop
      // stays query-aware for client nav. /try has NO config entry on
      // purpose: its route.ts preserves door/who/lang/persona query params.
      { source: '/trust', destination: '/#wallet-trust-showcase', permanent: true },
      { source: '/circles', destination: '/create', permanent: true },
      { source: '/rewards', destination: 'https://tandabill.world/whitepaper/', permanent: false },
    ];
  },
};

export default nextConfig;
