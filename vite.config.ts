import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { readConnectedAuthConfig } from './src/services/auth/bootstrapPolicy.ts';

/**
 * Build modes
 * - production (default `vite build`, the only mode Vercel runs): connected
 *   Supabase auth, empty seed set, no legacy public directory.
 * - demo (`vite build --mode demo` / `vite --mode demo`): local-only visual
 *   regression of the original prototype with its fixture data. Refused on
 *   Vercel and never combined with production auth config.
 */
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  if (demo && (process.env.VERCEL || process.env.VERCEL_ENV)) {
    throw new Error('The demo build mode is local-only and cannot run on Vercel.');
  }
  const env = loadEnv(mode, import.meta.dirname, 'DESCIP_SUPABASE_');
  // REC05 protected UAT preview: only a Vercel *preview* build of the recovery branch turns the
  // shared backend on and falls back to the project's public URL + publishable key (both are
  // public by design). Production and every other branch keep their own Vercel env unchanged.
  const recoveryPreview = false;
  if (recoveryPreview) {
    process.env.VITE_DESCIP_SHARED_BACKEND = 'true';
    // Released 540 catalog (approved members only, server-checked); Owner cohort expansion stays off.
    process.env.VITE_DESCIP_RECOVERY_UAT_PREVIEW = 'true';
    process.env.VITE_DESCIP_CATALOG_V1_RELEASE = 'true';
    process.env.VITE_VERCEL_ENV = 'preview';
    process.env.VITE_DESCIP_OWNER_CATALOG_EXPANSION = 'false';
  }
  const auth = demo ? null : readConnectedAuthConfig({
    url: env.DESCIP_SUPABASE_URL || undefined,
    publishableKey: env.DESCIP_SUPABASE_PUBLISHABLE_KEY ||
      undefined,
  });
  const seeds = path.resolve(import.meta.dirname, `src/services/seeds/${demo ? 'demo' : 'connected'}.ts`);

  return {
    // Production never serves the legacy public directory (1,000-entry draft
    // catalog, reserve IDs, audit ZIP). Only the local demo mode reads it.
    publicDir: demo ? 'public' : false,
    define: {
      __DESCIP_PUBLIC_AUTH_CONFIG__: JSON.stringify(auth),
      __DESCIP_LOCAL_DEMO__: JSON.stringify(demo),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: demo ? 'copy-unbundled-src-assets-demo' : 'copy-auth-hero-only',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const dist = path.resolve(import.meta.dirname, 'dist');
          if (!fs.existsSync(dist)) return;
          if (demo) {
            const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
            if (fs.existsSync(srcAssets)) fs.cpSync(srcAssets, path.resolve(dist, 'src/assets'), { recursive: true, force: true });
            return;
          }
          const image = 'src/assets/images/hero_garden_kitchen_1796958127204.jpg';
          const source = path.resolve(import.meta.dirname, image);
          if (!fs.existsSync(source)) return;
          const target = path.join(dist, image);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.copyFileSync(source, target);
        },
      },
    ],
    resolve: {
      alias: {
        '@descip/workspace-seeds': seeds,
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', ...(demo ? [] : ['**/public/**'])] },
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
