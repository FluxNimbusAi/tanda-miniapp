import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const authUrl = process.env.AUTH_URL;
const allowedDevOrigins = authUrl ? [new URL(authUrl).host] : [];

const nextConfig: NextConfig = {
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
  images: {
    domains: ['static.usernames.app-backend.toolsforhumanity.com'],
  },
  allowedDevOrigins,
  reactStrictMode: false,
  // UX-TRUST P0 (owner brief 12-03) — the split-home fold at the EDGE: true
  // 308s BEFORE middleware/render, so deep links (World App entrypoints,
  // /guide crawlers, stale pushes) never receive a JS-only redirect. The
  // route-level redirects stay as the in-app (client nav) backstop.
  async redirects() {
    return [
      { source: '/home', destination: '/', permanent: true },
      { source: '/guide', destination: '/#how-it-works', permanent: true },
      { source: '/rewards', destination: 'https://fluxnimbusai.com/tandabill/rewards/', permanent: true },
    ];
  },
};

export default nextConfig;
