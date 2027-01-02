import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { dispatch } from '../src/handlers.js';
import { assertAllowed } from '../src/httpBridge.js';

process.env.AIO_STUDIO_MCP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-mcp-'));

test('allowlist rejects unknown routes', () => {
  assert.throws(() => assertAllowed('POST', '/api/admin/wipe'));
  assert.throws(() => assertAllowed('GET', '/api/acemusic/status'));
  assert.doesNotThrow(() => assertAllowed('GET', '/api/ai-router/status'));
  assert.doesNotThrow(() => assertAllowed('POST', '/api/compose'));
});

test('blank project through midi export', async () => {
  const created = JSON.parse((await dispatch('project_create', { title: 'Night Bus', bpm: 96, keySignature: 'A minor' })).text);
  const projectId = created.id;
  const track = JSON.parse((await dispatch('track_add', { projectId, name: 'Lead', kind: 'vocal' })).text);
  const clip = JSON.parse((await dispatch('clip_add', { projectId, trackId: track.id, name: 'Hook', durationBeats: 4 })).text);
  const withNotes = JSON.parse((await dispatch('notes_upsert', {
    projectId,
    clipId: clip.id,
    notes: [
      { pitch: 69, startBeat: 0, durationBeats: 1, lyric: '' },
      { pitch: 72, startBeat: 1, durationBeats: 1, lyric: '' },
      { pitch: 76, startBeat: 2, durationBeats: 1, lyric: '' },
    ],
  })).text);
  assert.equal(withNotes.notes.length, 3);
  const mapped = JSON.parse((await dispatch('lyrics_map', { projectId, clipId: clip.id, text: 'night bus glow' })).text);
  assert.ok(mapped.notes.every((n) => n.lyric.length > 0));
  const midi = JSON.parse((await dispatch('midi_export', { projectId })).text);
  assert.ok(fs.existsSync(midi.path));
  assert.ok(midi.bytes > 32);
  const imported = JSON.parse((await dispatch('midi_import_notes', { file: midi.path })).text);
  assert.ok(imported.notes >= 1);
  const voices = JSON.parse((await dispatch('voices_list', {})).text);
  assert.ok(voices.length > 3);
  const analysis = JSON.parse((await dispatch('lyrics_analyze', { text: 'night bus glow\nwe dont look back', bpm: 96 })).text);
  assert.ok(analysis.lines || analysis.sections || analysis);
  const caps = JSON.parse((await dispatch('studio_capabilities', {})).text);
  assert.ok(caps.browserOnly.length >= 3);
  const note = JSON.parse((await dispatch('theory', { op: 'note', midi: 69 })).text);
  assert.equal(note.name, 'A4');
});

test('MCP rejects traversal, control chars, non-MIDI imports, and preserves immutable track fields', async () => {
  assert.throws(() => assertAllowed('GET', '/api/health\r\nX-Injected: 1'));
  assert.throws(() => assertAllowed('GET', '/api/health/../secret'));
  const badId = await dispatch('project_get', { id: '../escape' });
  assert.equal(badId.isError, true);
  const badMidi = await dispatch('midi_import_notes', { file: '/etc/passwd' });
  assert.equal(badMidi.isError, true);

  const created = JSON.parse((await dispatch('project_create', { title: 'Safe Track' })).text);
  const track = JSON.parse((await dispatch('track_add', { projectId: created.id, name: 'Vox' })).text);
  const updated = JSON.parse((await dispatch('track_update', {
    projectId: created.id,
    trackId: track.id,
    id: 'tampered',
    name: 'Lead Vox',
  })).text);
  assert.equal(updated.id, track.id);
  assert.equal(updated.name, 'Lead Vox');
});

test('package is configured as publishable @alsania-io/aio-studio-mcp CLI package', () => {
  const pkgPath = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  assert.equal(pkg.name, '@alsania-io/aio-studio-mcp');
  assert.notEqual(pkg.private, true);
  assert.equal(pkg.publishConfig?.access, 'public');
  assert.equal(pkg.bin?.['aio-studio-mcp'], './src/server.js');
  assert.ok(Array.isArray(pkg.files) && pkg.files.includes('src/') && pkg.files.includes('vendor/') && pkg.files.includes('skills/'));

  const serverSrc = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.ok(serverSrc.startsWith('#!/usr/bin/env node\n'));
  assert.ok(serverSrc.includes('realpathSync'));
});

