import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function readBody(req: { on: (event: string, cb: (chunk?: unknown) => void) => void }) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function wledShowApi(): Plugin {
  return {
    name: 'wled-show-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] || '';
        if (url !== '/api/wled-show') {
          next();
          return;
        }
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'POST only' }));
          return;
        }
        try {
          const raw = await readBody(req);
          const body = raw ? JSON.parse(raw) : {};
          const mod = await server.ssrLoadModule('/src/lib/ble/showWledFire.ts');
          const planned = await mod.fireShowOnWled({
            hex: body.hex,
            mode: body.mode === 'rules' ? 'rules' : 'direct',
            mapping: body.mapping || null,
            presets: body.presets || [],
            wledIp: body.wledIp,
            magicband: body.magicband || null,
            sendShowDuration: body.sendShowDuration,
          });
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            ok: true,
            mode: planned.mode,
            wrapped: planned.wrapped,
            match: planned.match,
            extracts: planned.extracts,
            payload: planned.payload,
          }));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
        }
      });
    },
  };
}

// GitHub Pages project site: https://robwrowe.github.io/illuma-buggy/
export default defineConfig({
  plugins: [react(), wledShowApi()],
  base: '/illuma-buggy/',
});
