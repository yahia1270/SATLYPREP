import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {resolveSiteUrl} from './src/lib/siteUrl.ts';

/**
 * Fills __SITE_URL__ in index.html (share image, canonical link) with SITE_URL, or the default
 * address when it isn't set. See src/lib/siteUrl.ts and docs/SEO.md.
 */
function siteUrlPlugin(): Plugin {
  const siteUrl = resolveSiteUrl(process.env.SITE_URL);
  return {
    name: 'satly-site-url',
    transformIndexHtml(html) {
      return html.replaceAll('__SITE_URL__', siteUrl);
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), siteUrlPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(process.cwd()),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Split big vendor libs so they download in parallel and stay cached across app deploys.
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (/node_modules\/(@firebase|firebase)\//.test(id)) return 'vendor-firebase';
            if (/node_modules\/katex\//.test(id)) return 'vendor-katex';
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
            return undefined;
          },
        },
      },
    },
    optimizeDeps: {
      entries: [
        'index.html',
        'src/main.tsx',
        'src/App.tsx',
        'src/pages/*.tsx',
        'src/components/*.tsx',
      ],
    },
    preview: {
      allowedHosts: ['satlyprep.ai.studio', '.ai.studio', 'localhost'],
    },
    server: {
      // Allow the custom domain (and other *.ai.studio hosts) to reach the dev server.
      allowedHosts: ['satlyprep.ai.studio', '.ai.studio', 'localhost'],
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
