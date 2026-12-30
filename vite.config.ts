import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

/**
 * Injects a Content-Security-Policy meta tag into the PRODUCTION build only.
 * Dev is left untouched (Vite HMR needs inline scripts/styles).
 *
 * The theme script lives in `public/theme.js` (external), so `script-src 'self'`
 * works without 'unsafe-inline'. `style-src 'unsafe-inline'` is required by
 * React inline styles / Radix; `connect-src https:` covers the API, Supabase,
 * SSE and map/geocoding hosts.
 *
 * Browsers ignore `frame-ancestors` in a meta tag and log an error on every page, so it is not
 * here: only a response header from the host can stop other sites from framing the portal.
 */
function cspPlugin(): Plugin {
  const CSP = [
    "default-src 'self'",
    // Spark and Draco compile WASM and run isolated decoding workers. Keep
    // regular scripts self-hosted without inline or JavaScript eval permissions.
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob: data:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    // Three fetches embedded GLB buffers and images through data URLs.
    "connect-src 'self' https: wss: blob: data:",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')

  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      )
    },
  }
}

const VENDOR_GROUPS: Record<string, string[]> = {
  'vendor-react': ['react', 'react-dom', 'react-router', 'react-router-dom'],
  'vendor-redux': ['@reduxjs/toolkit', 'react-redux'],
  'vendor-supabase': ['@supabase/supabase-js', '@supabase/auth-js', '@supabase/functions-js', '@supabase/postgrest-js', '@supabase/realtime-js', '@supabase/storage-js', '@supabase/phoenix'],
}
const VENDOR_CHUNKS: Record<string, string> = Object.fromEntries(
  Object.entries(VENDOR_GROUPS).flatMap(([chunk, pkgs]) => pkgs.map((pkg) => [pkg, chunk])),
)

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Dev-only proxy target: where the dev server forwards API calls. Read via
  // loadEnv so it stays server-side only (never bundled into the client).
  // Point this at a local backend when developing against one.
  const proxyTarget = loadEnv(mode, process.cwd(), '')['DEV_API_PROXY_TARGET'] ?? 'https://api.360ghar.com'

  return {
    plugins: [react(), cspPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    server: {
      port: 5173,
      proxy: {
        // Dev-only: forward API traffic to the backend so the browser only
        // ever talks to the dev origin — no CORS, and immune to dev-port
        // drift (5173/5174/...). Production builds use the absolute
        // VITE_API_BASE_URL instead. `/health` and `/config` live at the API
        // root (coreApi strips `/api/v1` from the base URL).
        '^/(api|health|config)(/|$)': {
          target: proxyTarget,
          changeOrigin: true,
        },
      },
    },
    build: {
      // The lazy Beams chunk (three.js, auth screens only) is about 920 kB. Other chunks are below 500 kB.
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          // Only libraries that every page needs get a named chunk, so browsers keep them between deploys.
          // A named chunk also takes in what its library imports: with recharts or react-markdown here,
          // every page downloaded them for a small helper that other code shares.
          // Vite 8 (Rolldown) accepts only the function form of manualChunks.
          manualChunks: (id: string) => {
            const match = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id)
            return match ? VENDOR_CHUNKS[match[1]] : undefined
          },
        },
      },
    },
  }
})

