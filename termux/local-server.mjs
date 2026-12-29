#!/usr/bin/env node
/**
 * AIO Studio — Zero-Dependency Local Mobile Server (Termux / proot-distro)
 *
 * Uses only Node.js built-ins so it runs smoothly on low-RAM ARM64 Android
 * devices without needing `node_modules` or native addons.
 *
 * Binds to 127.0.0.1 by default (a browser Secure Context for PWA install,
 * IndexedDB, Service Workers, Web Audio, MediaRecorder, and Web Crypto).
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PORT = 3000;
const DEFAULT_HOST = '127.0.0.1';
const MIN_PORT = 1;
const MAX_PORT = 65535;
const MAX_URL_LENGTH = 2048;

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mid': 'audio/midi',
  '.midi': 'audio/midi',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
});

const NO_CACHE_FILES = new Set(['index.html', 'sw.js', 'registerSW.js', 'manifest.webmanifest']);

export function parsePort(rawValue, fallback = DEFAULT_PORT) {
  const num = Number(rawValue);
  if (!Number.isInteger(num) || num < MIN_PORT || num > MAX_PORT) {
    return fallback;
  }
  return num;
}

export function resolveDistDir(startDir = __dirname) {
  const beside = path.resolve(startDir, 'dist');
  if (fs.existsSync(path.join(beside, 'index.html'))) {
    return beside;
  }
  const parent = path.resolve(startDir, '..', 'dist');
  if (fs.existsSync(path.join(parent, 'index.html'))) {
    return parent;
  }
  return parent;
}

/**
 * Resolve a request URL pathname strictly inside `baseDir`.
 * Returns `null` when the request tries to traverse outside `baseDir`
 * or contains invalid encoding/null bytes.
 */
export function resolveStaticFile(baseDir, rawPathname) {
  if (typeof rawPathname !== 'string' || rawPathname.length > MAX_URL_LENGTH) {
    return null;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    return null;
  }

  const resolvedBase = path.resolve(baseDir);
  const relative = decoded.replace(/^\/+/, '');
  const candidate = path.resolve(resolvedBase, relative || 'index.html');

  // Strict directory confinement check with trailing path separator.
  if (candidate !== resolvedBase && !candidate.startsWith(resolvedBase + path.sep)) {
    return null;
  }

  return candidate;
}

function getCacheControl(filePath, baseDir) {
  const rel = path.relative(path.resolve(baseDir), filePath);
  const baseName = path.basename(filePath);
  if (NO_CACHE_FILES.has(baseName)) {
    return 'no-cache';
  }
  if (rel.startsWith(`assets${path.sep}`) && /-[a-zA-Z0-9_-]{6,}\./.test(baseName)) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=3600';
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  setSecurityHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendFile(req, res, filePath, baseDir) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) {
    return false;
  }

  setSecurityHeaders(res);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': getCacheControl(filePath, baseDir),
  });

  if (req.method === 'HEAD') {
    res.end();
    return true;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal server error');
  });
  stream.pipe(res);
  return true;
}

export function createTermuxServer(options = {}) {
  const distDir = path.resolve(options.distDir || resolveDistDir());

  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    let pathname = '/';
    try {
      const parsed = new URL(req.url || '/', 'http://127.0.0.1');
      pathname = parsed.pathname;
    } catch {
      sendJson(res, 400, { error: 'Malformed request URL' });
      return;
    }

    if (pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        aiConfigured: false,
        mode: 'termux-static',
        runtime: 'node-http-static',
      });
      return;
    }

    // Do not fall back to index.html for unknown /api routes.
    if (pathname.startsWith('/api/')) {
      sendJson(res, 501, {
        error: 'Server API routes are disabled in lite mode. Run with --full to enable Express /api/* routes.',
      });
      return;
    }

    const candidate = resolveStaticFile(distDir, pathname);
    if (!candidate) {
      sendJson(res, 400, { error: 'Invalid request path' });
      return;
    }

    if (sendFile(req, res, candidate, distDir)) {
      return;
    }

    // Missing explicit asset paths return 404 rather than HTML.
    const hasExtension = path.extname(pathname).length > 0;
    if (hasExtension || pathname.startsWith('/assets/')) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    // SPA fallback to index.html for client-side routes.
    const indexPath = path.join(distDir, 'index.html');
    if (!sendFile(req, res, indexPath, distDir)) {
      sendJson(res, 503, {
        error: 'Built app not found in dist/. Run `npm run build:termux` first.',
      });
    }
  });
}

export function parseCliArgs(argv) {
  let port = parsePort(process.env.PORT, DEFAULT_PORT);
  let host = process.env.HOST || DEFAULT_HOST;
  let distDir = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : resolveDistDir();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--lan') {
      host = '0.0.0.0';
    } else if (arg === '--port' && argv[i + 1]) {
      port = parsePort(argv[i + 1], DEFAULT_PORT);
      i += 1;
    } else if (arg === '--host' && argv[i + 1]) {
      host = argv[i + 1];
      i += 1;
    } else if (arg === '--dist' && argv[i + 1]) {
      distDir = path.resolve(argv[i + 1]);
      i += 1;
    }
  }

  return { port, host, distDir };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  return path.resolve(process.argv[1]) === __filename;
}

if (isMainModule()) {
  const { port, host, distDir } = parseCliArgs(process.argv.slice(2));
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    console.error(`[AIO Studio] Missing ${path.join(distDir, 'index.html')}.`);
    console.error('[AIO Studio] Build the app first with: npm run build:termux');
    process.exit(1);
  }

  const server = createTermuxServer({ distDir });

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error(`[AIO Studio] Port ${port} is already in use. Try: --port ${port + 1}`);
    } else {
      console.error('[AIO Studio] Server error:', err?.message || err);
    }
    process.exit(1);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(port, host, () => {
    const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host;
    console.log(`[AIO Studio] Termux lite server running at http://${displayHost}:${port}`);
    console.log(`[AIO Studio] Serving static bundle from: ${distDir}`);
    if (host === '0.0.0.0') {
      console.log(
        '[AIO Studio] Warning: LAN mode (--lan) is active. PWA install, Service Worker, and Secret Store require http://127.0.0.1 or HTTPS.'
      );
    }
  });
}
