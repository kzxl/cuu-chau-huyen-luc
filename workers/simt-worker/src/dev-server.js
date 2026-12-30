// Zero-dependency local Node server wrapping the exact Cloudflare Worker entrypoint.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './worker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');
const port = Number(process.env.PORT || 5185);
const host = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon'
};

function createLocalAssets(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  return {
    async fetch(request) {
      const reqUrl = new URL(request.url);
      let relPath = decodeURIComponent(reqUrl.pathname);
      if (relPath === '/' || relPath === '') relPath = '/index.html';
      const normalized = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
      const fullPath = path.resolve(resolvedRoot, normalized.replace(/^[/\\]+/, ''));
      if (fullPath !== resolvedRoot && !fullPath.startsWith(resolvedRoot + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      try {
        const data = await fs.readFile(fullPath);
        const ext = path.extname(fullPath).toLowerCase();
        const cacheControl = ext === '.woff2'
          ? 'public, max-age=31536000, immutable'
          : 'no-cache';
        return new Response(data, {
          status: 200,
          headers: {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': cacheControl
          }
        });
      } catch {
        return new Response('Not Found', { status: 404 });
      }
    }
  };
}

const env = { ASSETS: createLocalAssets(publicDir) };

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = `http://${req.headers.host || `${host}:${port}`}${req.url || '/'}`;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length > 0 && req.method !== 'GET' && req.method !== 'HEAD'
      ? Buffer.concat(chunks)
      : undefined;

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else {
        headers.set(key, value);
      }
    }

    const webReq = new Request(reqUrl, { method: req.method, headers, body });
    const webRes = await worker.fetch(webReq, env, null);

    res.statusCode = webRes.status;
    webRes.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') {
        const existing = res.getHeader('Set-Cookie');
        if (!existing) res.setHeader('Set-Cookie', value);
        else if (Array.isArray(existing)) res.setHeader('Set-Cookie', [...existing, value]);
        else res.setHeader('Set-Cookie', [String(existing), value]);
      } else {
        res.setHeader(key, value);
      }
    });

    const buf = Buffer.from(await webRes.arrayBuffer());
    res.end(buf);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, code: 'dev_server_error', message: err?.message || 'Error' }));
  }
});

server.listen(port, host, () => {
  console.log(`SimT Worker JS listening on: http://${host}:${port}`);
  console.log(`Serving assets from: ${publicDir}`);
});
