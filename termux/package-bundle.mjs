#!/usr/bin/env node
/**
 * Assembles a lightweight, standalone Termux/proot bundle in `dist-termux/`
 * containing the built web app (`dist/`), zero-dependency launcher scripts
 * (`termux/`), and setup guide (`TERMUX.md`) — with zero `node_modules/`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST_SRC = path.join(ROOT, 'dist');
const OUT_DIR = path.join(ROOT, 'dist-termux');
const TERMUX_FILES = [
  'local-server.mjs',
  'setup-termux.sh',
  'start-termux.sh',
  'stop-termux.sh',
  'install-widget.sh',
];

if (!fs.existsSync(path.join(DIST_SRC, 'index.html'))) {
  console.error('[build:termux] Missing dist/index.html. Run `vite build` first.');
  process.exit(1);
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT_DIR, 'termux'), { recursive: true });
fs.cpSync(DIST_SRC, path.join(OUT_DIR, 'dist'), { recursive: true, force: true });

for (const file of TERMUX_FILES) {
  const src = path.join(ROOT, 'termux', file);
  const dest = path.join(OUT_DIR, 'termux', file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    if (file.endsWith('.sh') || file.endsWith('.mjs')) {
      fs.chmodSync(dest, 0o755);
    }
  }
}

const guideSrc = path.join(ROOT, 'TERMUX.md');
if (fs.existsSync(guideSrc)) {
  fs.copyFileSync(guideSrc, path.join(OUT_DIR, 'TERMUX.md'));
}

const serverJsSrc = path.join(ROOT, 'server.js');
if (fs.existsSync(serverJsSrc)) {
  fs.copyFileSync(serverJsSrc, path.join(OUT_DIR, 'server.js'));
}

const readmeContent = [
  'AIO Studio — Portable Termux / proot Bundle',
  '============================================',
  '',
  'Quick start (zero npm install required):',
  '  bash termux/start-termux.sh',
  '',
  'Stop background server:',
  '  bash termux/stop-termux.sh',
  '',
  'Install Android home-screen shortcut (Termux:Widget):',
  '  bash termux/install-widget.sh',
  '',
  'Full instructions: see TERMUX.md',
  '',
].join('\n');
fs.writeFileSync(path.join(OUT_DIR, 'START_HERE.txt'), readmeContent, 'utf8');

console.log(`[build:termux] Portable Termux bundle created at: ${OUT_DIR}`);
console.log('[build:termux] Copy dist-termux/ to Android Termux and run: bash termux/start-termux.sh');
