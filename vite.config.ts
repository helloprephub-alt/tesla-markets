import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const previewNoindex = {
  name: 'tesla-markets-preview-noindex',
  transformIndexHtml(html: string) {
    if (process.env.VERCEL_ENV !== 'preview') return html;
    return html.replace(
      /<meta name="robots"[^>]*>/i,
      '<meta name="robots" content="noindex, nofollow, noarchive" />'
    );
  },
};

export default defineConfig({
  plugins: [react(), previewNoindex],
  base: '/',
  build: {
    outDir: process.env.APPDEPLOY_VITE_OUT_DIR || 'dist',
    sourcemap:
      process.env.APPDEPLOY_VITE_SOURCEMAP === 'hidden' ? 'hidden' : false,
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), 'index.html'),
        admin: resolve(process.cwd(), 'admin.html'),
      },
      output: {
        manualChunks(id: string) {
          if (id.includes('/node_modules/@supabase/')) return 'supabase-vendor';
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/')
          ) return 'react-vendor';
          if (id.includes('/node_modules/lucide-react/')) return 'icons-vendor';
        },
      },
      maxParallelFileOps: 128,
    },
  },
});
