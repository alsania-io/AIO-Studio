import fs from 'node:fs';
import path from 'node:path';
import { callStudio, studioBaseUrl } from './httpBridge.js';
import {
  addClip,
  addTrack,
  createProject,
  dataDir,
  listProjects,
  readProject,
  removeNote,
  removeTrack,
  summarize,
  updateTrack,
  upsertNotes,
  writeProject,
} from './workspace.js';
import { analyzeLyrics, exploreWordplayOffline, findRhymes } from '../vendor/lyric.js';
import { exportProjectToMidi, parseMidiFile } from '../vendor/midi.js';
import {
  KEY_SIGNATURES,
  beatsToSeconds,
  chordSymbolToMidi,
  frequencyToMidi,
  mapLyricsOntoNotes,
  midiToFrequency,
  midiToNoteName,
  parseSyllableToPhoneme,
  snapBeat,
  splitLyricsToSyllables,
} from '../vendor/music.js';
import { VOICE_PROFILES } from '../vendor/voices.js';

export const TOOL_DEFS = [
  ['studio_capabilities', 'What this MCP can and cannot do. Call first.', {}],
  ['project_list', 'List file-backed Studio projects.', {}],
  ['project_create', 'Create blank or demo project.', { mode: 'blank|demo', title: 'string?', bpm: 'number?', keySignature: 'string?', bars: 'number?' }],
  ['project_get', 'Compact project summary.', { id: 'string' }],
  ['project_json', 'Full StudioProject JSON.', { id: 'string' }],
  ['project_import', 'Write a StudioProject JSON into the workspace.', { project: 'object' }],
  ['track_add', 'Add a track.', { projectId: 'string', name: 'string', kind: 'string?', voiceId: 'string?', color: 'string?' }],
  ['track_update', 'Patch mute/solo/unison/volume/pan/voice/name.', { projectId: 'string', trackId: 'string' }],
  ['track_remove', 'Remove a track.', { projectId: 'string', trackId: 'string' }],
  ['clip_add', 'Add an empty clip.', { projectId: 'string', trackId: 'string', name: 'string?', startBeat: 'number?', durationBeats: 'number?' }],
  ['notes_upsert', 'Insert or replace notes. Omit id to create.', { projectId: 'string', clipId: 'string', notes: 'array' }],
  ['note_remove', 'Delete one note.', { projectId: 'string', clipId: 'string', noteId: 'string' }],
  ['lyrics_map', 'Map lyric text onto existing notes via mapLyricsOntoNotes.', { projectId: 'string', clipId: 'string', text: 'string' }],
  ['lyrics_analyze', 'Offline lyric analysis.', { text: 'string', bpm: 'number?' }],
  ['lyrics_rhyme', 'Offline rhyme search.', { query: 'string' }],
  ['lyrics_wordplay', 'Offline wordplay.', { query: 'string' }],
  ['theory', 'op: keys|note|hz|chord|snap|time|syllables|phoneme', { op: 'string' }],
  ['voices_list', 'Voice profiles shipped with AIO Studio.', {}],
  ['midi_export', 'Write a .mid next to the project JSON.', { projectId: 'string' }],
  ['midi_import_notes', 'Parse a .mid file. Does not write the project.', { file: 'string' }],
  ['studio_api', 'Proxy an allowlisted AIO Studio HTTP route. Never invent keys.', { method: 'GET|POST', path: 'string', body: 'object?', bearer: 'string?' }],
];

function ok(value) {
  return { text: JSON.stringify(value, null, 2) };
}
function fail(err) {
  return { text: err instanceof Error ? err.message : String(err), isError: true };
}
function reqStr(args, key) {
  const v = args[key];
  if (typeof v !== 'string' || !v) throw new Error(`${key} is required`);
  return v;
}
function reqNum(args, key) {
  const v = args[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${key} is required`);
  return v;
}

export async function dispatch(name, args = {}) {
  try {
    switch (name) {
      case 'studio_capabilities':
        return ok({
          mcpData: dataDir(),
          studioUrl: studioBaseUrl(),
          engine: 'bundled from AIO-Studio pure modules (vendor/*.js)',
          headless: [
            'project JSON workspace (not browser IndexedDB aio-studio-db)',
            'tracks, clips, notes, lyric mapping',
            'offline lyric analysis, rhyme, wordplay',
            'theory helpers, voices, MIDI import/export',
            'allowlisted HTTP proxy to a running AIO Studio server',
          ],
          browserOnly: [
            'IndexedDB stores projects, audioBlobs, trash, meta, secrets',
            'Web Audio formant engine and WAV bounce',
            'stem separation of AudioBuffers',
            'canvas, piano roll, Web MIDI, Google Drive, folder sync',
          ],
          roundTrip: 'project_json out, project_import in. Audio blobs are not in this workspace.',
        });
      case 'project_list':
        return ok(listProjects());
      case 'project_create':
        return ok(summarize(createProject({
          mode: args.mode === 'demo' ? 'demo' : 'blank',
          title: args.title,
          bpm: args.bpm,
          keySignature: args.keySignature,
          bars: args.bars,
        })));
      case 'project_get':
        return ok(summarize(readProject(reqStr(args, 'id'))));
      case 'project_json':
        return ok(readProject(reqStr(args, 'id')));
      case 'project_import': {
        const project = args.project;
        if (!project || typeof project !== 'object' || !project.id) throw new Error('project.id required');
        return ok(summarize(writeProject(project)));
      }
      case 'track_add':
        return ok(addTrack(reqStr(args, 'projectId'), {
          name: reqStr(args, 'name'),
          kind: args.kind,
          voiceId: args.voiceId,
          color: args.color,
        }));
      case 'track_update':
        return ok(updateTrack(reqStr(args, 'projectId'), reqStr(args, 'trackId'), {
          name: args.name,
          muted: args.muted,
          solo: args.solo,
          unison: args.unison,
          volume: args.volume,
          pan: args.pan,
          voiceId: args.voiceId,
          kind: args.kind,
        }));
      case 'track_remove':
        removeTrack(reqStr(args, 'projectId'), reqStr(args, 'trackId'));
        return ok({ removed: args.trackId });
      case 'clip_add':
        return ok(addClip(reqStr(args, 'projectId'), {
          trackId: reqStr(args, 'trackId'),
          name: args.name,
          startBeat: args.startBeat,
          durationBeats: args.durationBeats,
        }));
      case 'notes_upsert':
        return ok(upsertNotes(reqStr(args, 'projectId'), reqStr(args, 'clipId'), args.notes || []));
      case 'note_remove':
        return ok(removeNote(reqStr(args, 'projectId'), reqStr(args, 'clipId'), reqStr(args, 'noteId')));
      case 'lyrics_map': {
        const project = readProject(reqStr(args, 'projectId'));
        const clipId = reqStr(args, 'clipId');
        let found = null;
        for (const track of project.tracks) {
          const clip = track.clips.find((c) => c.id === clipId);
          if (clip) found = clip;
        }
        if (!found) throw new Error(`Clip not found: ${clipId}`);
        found.notes = mapLyricsOntoNotes(found.notes, reqStr(args, 'text'));
        writeProject(project);
        return ok(found);
      }
      case 'lyrics_analyze':
        return ok(analyzeLyrics(reqStr(args, 'text'), typeof args.bpm === 'number' ? args.bpm : 104));
      case 'lyrics_rhyme':
        return ok(findRhymes(reqStr(args, 'query')));
      case 'lyrics_wordplay':
        return ok(exploreWordplayOffline(reqStr(args, 'query')));
      case 'theory': {
        const op = reqStr(args, 'op');
        if (op === 'keys') return ok(KEY_SIGNATURES);
        if (op === 'note') return ok({ name: midiToNoteName(reqNum(args, 'midi')), hz: midiToFrequency(reqNum(args, 'midi')) });
        if (op === 'hz') return ok({ midi: frequencyToMidi(reqNum(args, 'hz')) });
        if (op === 'chord') return ok(chordSymbolToMidi(reqStr(args, 'symbol'), args.octave ?? 3));
        if (op === 'snap') return ok(snapBeat(reqNum(args, 'beat'), reqNum(args, 'division')));
        if (op === 'time') return ok({ seconds: beatsToSeconds(reqNum(args, 'beats'), reqNum(args, 'bpm')) });
        if (op === 'syllables') return ok(splitLyricsToSyllables(reqStr(args, 'text')));
        if (op === 'phoneme') return ok(parseSyllableToPhoneme(reqStr(args, 'text')));
        throw new Error('Unknown theory op');
      }
      case 'voices_list':
        return ok(VOICE_PROFILES.map((v) => ({ id: v.id, name: v.name, engine: v.engine, range: v.range, category: v.category })));
      case 'midi_export': {
        const project = readProject(reqStr(args, 'projectId'));
        const bytes = exportProjectToMidi(project);
        const baseDir = path.resolve(dataDir());
        fs.mkdirSync(baseDir, { recursive: true });
        const out = path.resolve(baseDir, `${project.id}.mid`);
        if (!out.startsWith(baseDir + path.sep)) throw new Error('Invalid output path');
        fs.writeFileSync(out, bytes);
        return ok({ path: out, bytes: bytes.byteLength });
      }
      case 'midi_import_notes': {
        const rawFile = reqStr(args, 'file');
        if (rawFile.includes('\0')) throw new Error('Invalid file path');
        const resolved = path.resolve(rawFile);
        const ext = path.extname(resolved).toLowerCase();
        if (ext !== '.mid' && ext !== '.midi') {
          throw new Error('Only .mid or .midi files can be imported');
        }
        const stat = fs.statSync(resolved);
        if (!stat.isFile() || stat.size > 5 * 1024 * 1024) {
          throw new Error('MIDI file must be a regular file under 5 MB');
        }
        const parsed = parseMidiFile(new Uint8Array(fs.readFileSync(resolved)));
        return ok({ bpm: parsed.bpm, trackName: parsed.trackName, notes: parsed.notes.length, preview: parsed.notes.slice(0, 16) });
      }
      case 'studio_api':
        return ok(await callStudio({
          method: reqStr(args, 'method'),
          path: reqStr(args, 'path'),
          body: args.body,
          bearer: args.bearer,
        }));
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (err) {
    return fail(err);
  }
}
