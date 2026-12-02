import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // A self-contained server for the Docker image: .next/standalone carries only
  // the files the app traces, so the runtime stage needs no node_modules copy.
  output: 'standalone',
  // This is a workspace. Tracing from the repository root is what lets the
  // standalone output find hoisted dependencies in the root node_modules.
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  reactStrictMode: true,
  poweredByHeader: false,
  // The repository lints with its own flat config at the root.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
