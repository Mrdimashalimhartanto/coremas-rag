import { createReadStream, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import pkg from './package.json';

const versionDefine = {
  __WIDGET_VERSION__: JSON.stringify(pkg.version),
};

const DEMO_BUNDLE_FILES = [
  '/dist/core-emas-widget.iife.js',
  '/dist/core-emas-widget.iife.js.map',
];

/**
 * Dev server Vite meng-cache transformasi file JS di dalam root (termasuk `dist/`, yang
 * diabaikan file watcher), sehingga hasil `npm run build` terbaru tidak pernah terbaca
 * oleh halaman /demo/. Middleware ini menyajikan bundle IIFE langsung dari disk tanpa cache.
 */
function serveBuiltDemoBundle(): Plugin {
  return {
    name: 'serve-built-demo-bundle',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (!url || !DEMO_BUNDLE_FILES.includes(url)) return next();
        const filePath = resolve(__dirname, url.slice(1));
        if (!existsSync(filePath)) return next();
        res.setHeader(
          'Content-Type',
          url.endsWith('.map')
            ? 'application/json; charset=utf-8'
            : 'text/javascript; charset=utf-8',
        );
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Length', statSync(filePath).size);
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const plugins = [react(), tailwindcss(), serveBuiltDemoBundle()];
  const resolveConfig = {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  };

  // Build khusus untuk embed via <script> (Intercom/Crisp style).
  // Menghasilkan dist/core-emas-widget.iife.js dan global `CoreEmasWidget`.
  if (mode === 'iife') {
    return {
      plugins,
      resolve: resolveConfig,
      define: versionDefine,
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        sourcemap: true,
        target: 'es2019',
        minify: 'esbuild',
        lib: {
          entry: resolve(__dirname, 'src/script.ts'),
          name: 'CoreEmasWidget',
          formats: ['iife'],
          fileName: () => 'core-emas-widget.iife.js',
        },
      },
    };
  }

  // Build default: ESM + CJS untuk konsumsi npm (import / require),
  // dengan entry terpisah untuk subpath `@core-emas/rag-widget/react`
  // dan `@core-emas/rag-widget/shadcn`.
  return {
    plugins,
    resolve: resolveConfig,
    define: versionDefine,
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: true,
      target: 'es2019',
      minify: false,
      lib: {
        entry: {
          index: resolve(__dirname, 'src/index.ts'),
          react: resolve(__dirname, 'src/react.tsx'),
          shadcn: resolve(__dirname, 'src/shadcn.tsx'),
        },
        formats: ['es', 'cjs'],
        fileName: (format, entryName) =>
          `${entryName}.${format === 'es' ? 'js' : 'cjs'}`,
        cssFileName: 'shadcn',
      },
      rollupOptions: {
        external: ['react', 'react/jsx-runtime', 'react-dom'],
        output: {
          globals: {
            react: 'React',
            'react/jsx-runtime': 'ReactJSXRuntime',
            'react-dom': 'ReactDOM',
          },
        },
      },
    },
  };
});
