import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';

const PORT = parseInt(process.argv.find(a => a.startsWith('--port='))?.split('=')[1] ?? '8080', 10);
const ROOT = resolve(import.meta.dirname, 'game');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon'
};

function safePath(reqPath: string): string | null {
  const normalized = reqPath.split('?')[0]?.split('#')[0] ?? '/';
  const requested = resolve(ROOT, normalized.slice(1));
  if (!requested.startsWith(ROOT)) return null;
  return requested;
}

const server = createServer((req, res) => {
  const filePath = safePath(req.url ?? '/');
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  let st;
  try {
    st = statSync(filePath);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }

  if (st.isDirectory()) {
    const indexPath = join(filePath, 'index.html');
    try {
      statSync(indexPath);
      serveFile(indexPath, res);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    }
    return;
  }

  serveFile(filePath, res);
});

function serveFile(path: string, res: import('node:http').ServerResponse): void {
  const ext = extname(path).toLowerCase();
  const type = MIME[ext] ?? 'application/octet-stream';
  try {
    const data = readFileSync(path);
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal error');
  }
}

server.listen(PORT, () => {
  console.log(`Serving ${ROOT} at http://localhost:${PORT}`);
});