import { execSync } from 'node:child_process';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function resolveCommitSha(): string {
  if (process.env.GITHUB_SHA && process.env.GITHUB_SHA.trim().length > 0) {
    return process.env.GITHUB_SHA.trim();
  }
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

function getSupabaseOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl || rawUrl.trim().length === 0) return null;
  try {
    return new URL(rawUrl.trim()).origin;
  } catch {
    return null;
  }
}

function buildCspMeta(mode: string, supabaseUrl: string | undefined): string {
  const supabaseOrigin = getSupabaseOrigin(supabaseUrl);
  const connectSources = ["'self'"];
  if (supabaseOrigin) {
    connectSources.push(supabaseOrigin);
  }

  if (mode === 'development') {
    connectSources.push('ws:', 'wss:', 'http://localhost:*', 'http://127.0.0.1:*');
    const policy = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      `connect-src ${connectSources.join(' ')}`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');
    return `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
  }

  // Strict production CSP: allows only self + configured Supabase origin (no CDNs, no analytics, no inline scripts).
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connectSources.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
}

function cspPlugin(mode: string, supabaseUrl: string | undefined): Plugin {
  return {
    name: 'inject-strict-csp',
    transformIndexHtml(html) {
      return html.replace('<!--__CSP_META__-->', buildCspMeta(mode, supabaseUrl));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const supabaseUrl = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
  const repoUrl = (
    process.env.VITE_REPO_URL ||
    env.VITE_REPO_URL ||
    'https://github.com/NoobNeonYT/New-Year-s-gift-exchange'
  ).replace(/\/+$/, '');
  const commitSha = resolveCommitSha();

  return {
    base: './',
    plugins: [react(), tailwindcss(), cspPlugin(mode, supabaseUrl)],
    define: {
      __COMMIT_SHA__: JSON.stringify(commitSha),
      __REPO_URL__: JSON.stringify(repoUrl),
    },
    build: {
      sourcemap: false,
      target: 'es2022',
    },
  };
});
