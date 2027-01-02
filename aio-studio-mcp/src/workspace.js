import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_FX, createDemoProject, createFlatParameters } from '../vendor/demo.js';
import { generateId } from '../vendor/music.js';
import { VOICE_PROFILES } from '../vendor/voices.js';

export function dataDir() {
  return process.env.AIO_STUDIO_MCP_DATA || path.resolve(process.cwd(), 'data');
}

function projectPath(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new Error('Invalid project id');
  }
  const baseDir = path.resolve(dataDir());
  const resolved = path.resolve(baseDir, `${id}.json`);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid project path');
  }
  return resolved;
}

export function listProjects() {
  const dir = dataDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      return { id: p.id, name: p.name, updatedAt: p.updatedAt, bpm: p.bpm };
    });
}

export function readProject(id) {
  const file = projectPath(id);
  if (!fs.existsSync(file)) throw new Error(`Project not found: ${id}`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeProject(project) {
  fs.mkdirSync(dataDir(), { recursive: true });
  project.updatedAt = new Date().toISOString();
  fs.writeFileSync(projectPath(project.id), JSON.stringify(project, null, 2));
  return project;
}

export function createProject(input = {}) {
  if (input.mode === 'demo') {
    const project = createDemoProject();
    project.id = generateId('prj');
    if (input.title) project.name = String(input.title).slice(0, 80);
    return writeProject(project);
  }
  const bars = Math.min(256, Math.max(4, input.bars ?? 16));
  return writeProject({
    id: generateId('prj'),
    name: String(input.title || 'Untitled').slice(0, 80),
    bpm: Math.min(240, Math.max(40, input.bpm ?? 104)),
    timeSignature: [4, 4],
    keySignature: input.keySignature || 'C minor',
    totalBars: bars,
    loopEnabled: false,
    loopStartBeat: 0,
    loopEndBeat: 16,
    masterVolume: 0.85,
    chords: [],
    tracks: [],
    updatedAt: new Date().toISOString(),
  });
}

export function addTrack(projectId, input) {
  const project = readProject(projectId);
  const voiceId = input.voiceId || VOICE_PROFILES[0]?.id || 'vocal-default';
  const track = {
    id: generateId('trk'),
    name: String(input.name).slice(0, 64),
    kind: input.kind || 'vocal',
    voiceId,
    voiceMix: { secondaryVoiceId: null, blend: 0 },
    language: 'English',
    color: input.color || '#1E6F4A',
    volume: 0.9,
    pan: 0,
    muted: false,
    solo: false,
    unison: false,
    breathOffset: 0,
    tensionOffset: 0,
    fx: { ...DEFAULT_FX },
    clips: [],
  };
  project.tracks.push(track);
  writeProject(project);
  return track;
}

const MUTABLE_TRACK_FIELDS = new Set([
  'name',
  'kind',
  'voiceId',
  'voiceMix',
  'language',
  'color',
  'volume',
  'pan',
  'muted',
  'solo',
  'unison',
  'breathOffset',
  'tensionOffset',
  'fx',
]);

export function updateTrack(projectId, trackId, patch) {
  const project = readProject(projectId);
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) throw new Error(`Track not found: ${trackId}`);
  if (patch && typeof patch === 'object') {
    for (const [key, value] of Object.entries(patch)) {
      if (MUTABLE_TRACK_FIELDS.has(key) && value !== undefined) {
        track[key] = value;
      }
    }
  }
  writeProject(project);
  return track;
}

export function removeTrack(projectId, trackId) {
  const project = readProject(projectId);
  const before = project.tracks.length;
  project.tracks = project.tracks.filter((t) => t.id !== trackId);
  if (project.tracks.length === before) throw new Error(`Track not found: ${trackId}`);
  writeProject(project);
}

export function addClip(projectId, input) {
  const project = readProject(projectId);
  const track = project.tracks.find((t) => t.id === input.trackId);
  if (!track) throw new Error(`Track not found: ${input.trackId}`);
  const durationBeats = input.durationBeats ?? 8;
  const clip = {
    id: generateId('clp'),
    trackId: track.id,
    name: String(input.name || 'Phrase').slice(0, 64),
    startBeat: input.startBeat ?? 0,
    durationBeats,
    color: track.color,
    notes: [],
    parameters: createFlatParameters(durationBeats),
    pitchCurve: [],
  };
  track.clips.push(clip);
  writeProject(project);
  return clip;
}

export function upsertNotes(projectId, clipId, notes) {
  const project = readProject(projectId);
  const clip = findClip(project, clipId);
  for (const note of notes || []) {
    const id = note.id || generateId('nte');
    const next = {
      id,
      pitch: Math.min(127, Math.max(0, Math.round(note.pitch))),
      startBeat: note.startBeat,
      durationBeats: Math.max(0.05, note.durationBeats),
      lyric: String(note.lyric ?? '').slice(0, 32),
      velocity: note.velocity ?? 0.8,
      vibratoDepth: note.vibratoDepth ?? 0.2,
      breathBefore: Boolean(note.breathBefore),
    };
    const idx = clip.notes.findIndex((n) => n.id === id);
    if (idx >= 0) clip.notes[idx] = next;
    else clip.notes.push(next);
  }
  clip.notes.sort((a, b) => a.startBeat - b.startBeat);
  writeProject(project);
  return clip;
}

export function removeNote(projectId, clipId, noteId) {
  const project = readProject(projectId);
  const clip = findClip(project, clipId);
  clip.notes = clip.notes.filter((n) => n.id !== noteId);
  writeProject(project);
  return clip;
}

export function findClip(project, clipId) {
  for (const track of project.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return clip;
  }
  throw new Error(`Clip not found: ${clipId}`);
}

export function summarize(project) {
  return {
    id: project.id,
    name: project.name,
    bpm: project.bpm,
    keySignature: project.keySignature,
    totalBars: project.totalBars,
    tracks: project.tracks.map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      voiceId: t.voiceId,
      muted: t.muted,
      solo: t.solo,
      clips: t.clips.map((c) => ({
        id: c.id,
        name: c.name,
        startBeat: c.startBeat,
        durationBeats: c.durationBeats,
        notes: c.notes.length,
      })),
    })),
    chords: project.chords,
  };
}
