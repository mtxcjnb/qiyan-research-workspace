import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicFiles = new Map([
  ['/', 'public/runner/frame.html'], ['/frame.js', 'public/runner/frame.js'], ['/worker.js', 'public/runner/worker.js'],
  ...['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'].map(f => [`/runtime/${f}`, `node_modules/pyodide/${f}`])
]);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.zip': 'application/zip', '.json': 'application/json' };

export function createRunnerHandler({ getOrigins, frameAncestors }) {
  return async function handleRunnerRequest(req, res, pathname) {
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; frame-ancestors ${frameAncestors}; base-uri 'none'; form-action 'none'`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (pathname === '/config.json') {
      const payload = JSON.stringify({ origins: getOrigins(req) });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : payload);
    }
    const file = publicFiles.get(pathname);
    if (!file) { res.writeHead(404); return res.end('Not found'); }
    try {
      const body = await readFile(resolve(root, file));
      res.writeHead(200, { 'Content-Type': types[extname(file)], 'Cache-Control': pathname.startsWith('/runtime/') ? 'public, max-age=86400' : 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch { res.writeHead(503); res.end('Runtime dependency missing. Run npm install.'); }
  };
}

export function startRunner(port, parentPort) {
  const origins = [`http://127.0.0.1:${parentPort}`, `http://localhost:${parentPort}`];
  const handleRunnerRequest = createRunnerHandler({ getOrigins: () => origins, frameAncestors: origins.join(' ') });
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    return handleRunnerRequest(req, res, pathname);
  });
  server.on('error', error => { console.error(`Python 演示运行端口 ${port} 启动失败：${error.message}`); process.exit(1); });
  server.listen(port, '127.0.0.1', () => console.log(`Python 受限运行环境：http://127.0.0.1:${port}`));
  return server;
}
