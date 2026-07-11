import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import {defineConfig} from 'vite';

// Custom plugin to serve /component-library from the root in dev, and copy to dist on build
function serveComponentLibrary() {
  return {
    name: 'serve-component-library',
    configureServer(server: any) {
      server.middlewares.use((req: any, res: any, next: any) => {
        if (req.url && req.url.startsWith('/component-library/')) {
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', '*');

          if (req.method === 'OPTIONS') {
            res.statusCode = 200;
            res.end();
            return;
          }

          const cleanUrl = decodeURIComponent(req.url.split('?')[0]);
          const filePath = path.join(__dirname, cleanUrl);
          if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
            const ext = path.extname(filePath);
            let contentType = 'text/plain';
            if (ext === '.json') contentType = 'application/json';
            else if (ext === '.svg') contentType = 'image/svg+xml';
            else if (ext === '.js') contentType = 'application/javascript';
            else if (ext === '.md') contentType = 'text/markdown';
            
            res.setHeader('Content-Type', contentType);
            res.end(fs.readFileSync(filePath));
            return;
          }
        }
        next();
      });
    },
    async writeBundle() {
      const srcDir = path.join(__dirname, 'component-library');
      const destDir = path.join(__dirname, 'dist/component-library');
      
      const copyDir = (src: string, dest: string) => {
        if (!fs.existsSync(src)) return;
        fs.mkdirSync(dest, { recursive: true });
        const entries = fs.readdirSync(src, { withFileTypes: true });
        for (const entry of entries) {
          const srcPath = path.join(src, entry.name);
          const destPath = path.join(dest, entry.name);
          if (entry.isDirectory()) {
            copyDir(srcPath, destPath);
          } else {
            fs.copyFileSync(srcPath, destPath);
          }
        }
      };
      copyDir(srcDir, destDir);
    }
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), serveComponentLibrary()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      cors: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
