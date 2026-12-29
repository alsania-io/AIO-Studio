import { MidiNote, StudioProject } from '../types/studio';
import { generateId } from './music';

const TICKS_PER_BEAT = 480;

function writeVarLen(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const buffer = [v & 0x7f];
  while ((v >>= 7) > 0) {
    buffer.unshift((v & 0x7f) | 0x80);
  }
  return buffer;
}

function writeUint32BE(v: number): number[] {
  return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
}

function writeUint16BE(v: number): number[] {
  return [(v >>> 8) & 0xff, v & 0xff];
}

function stringBytes(str: string): number[] {
  return Array.from(new TextEncoder().encode(str));
}

function buildTrackChunk(events: number[]): number[] {
  return [...stringBytes('MTrk'), ...writeUint32BE(events.length), ...events];
}

export function exportProjectToMidi(project: StudioProject): Uint8Array {
  const tracks: number[][] = [];

  // Track 0: Tempo & Time Signature meta track
  const mpqn = Math.round(60_000_000 / Math.max(20, project.bpm));
  const [num, den] = project.timeSignature;
  const denPow = Math.max(0, Math.round(Math.log2(den)));
  const metaEvents: number[] = [
    ...writeVarLen(0), 0xff, 0x58, 0x04, num, denPow, 24, 8,
    ...writeVarLen(0), 0xff, 0x51, 0x03, (mpqn >>> 16) & 0xff, (mpqn >>> 8) & 0xff, mpqn & 0xff,
    ...writeVarLen(0), 0xff, 0x03, ...writeVarLen(project.name.length), ...stringBytes(project.name),
    ...writeVarLen(0), 0xff, 0x2f, 0x00,
  ];
  tracks.push(buildTrackChunk(metaEvents));

  project.tracks.forEach((track, idx) => {
    if (track.kind === 'audio') return;
    const channel = track.kind === 'drums' ? 9 : idx % 15 >= 9 ? (idx % 15) + 1 : idx % 15;
    interface Ev {
      tick: number;
      order: number;
      bytes: number[];
    }
    const rawEvents: Ev[] = [];

    for (const clip of track.clips) {
      for (const note of clip.notes) {
        const startTick = Math.max(0, Math.round((clip.startBeat + note.startBeat) * TICKS_PER_BEAT));
        const endTick = Math.max(startTick + 1, Math.round((clip.startBeat + note.startBeat + note.durationBeats) * TICKS_PER_BEAT));
        const pitch = Math.min(127, Math.max(0, Math.round(note.pitch)));
        const vel = Math.min(127, Math.max(1, Math.round(note.velocity * 127)));

        if (note.lyric) {
          const ly = stringBytes(note.lyric);
          rawEvents.push({
            tick: startTick,
            order: 0,
            bytes: [0xff, 0x05, ...writeVarLen(ly.length), ...ly],
          });
        }
        rawEvents.push({ tick: startTick, order: 1, bytes: [0x90 | channel, pitch, vel] });
        rawEvents.push({ tick: endTick, order: 0, bytes: [0x80 | channel, pitch, 0] });
      }
    }

    rawEvents.sort((a, b) => a.tick - b.tick || a.order - b.order);

    const nameBytes = stringBytes(track.name);
    const trackBytes: number[] = [
      ...writeVarLen(0), 0xff, 0x03, ...writeVarLen(nameBytes.length), ...nameBytes,
    ];
    let lastTick = 0;
    for (const ev of rawEvents) {
      trackBytes.push(...writeVarLen(ev.tick - lastTick), ...ev.bytes);
      lastTick = ev.tick;
    }
    trackBytes.push(...writeVarLen(0), 0xff, 0x2f, 0x00);
    tracks.push(buildTrackChunk(trackBytes));
  });

  const header = [
    ...stringBytes('MThd'),
    ...writeUint32BE(6),
    ...writeUint16BE(1), // SMF Type 1
    ...writeUint16BE(tracks.length),
    ...writeUint16BE(TICKS_PER_BEAT),
  ];

  const allBytes = [...header, ...tracks.flat()];
  return new Uint8Array(allBytes);
}

export interface ParsedMidiResult {
  bpm: number;
  notes: MidiNote[];
  trackName: string;
}

export function parseMidiFile(data: Uint8Array): ParsedMidiResult {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 14) throw new Error('Invalid MIDI file (too short).');

  const magic = String.fromCharCode(data[0], data[1], data[2], data[3]);
  if (magic !== 'MThd') throw new Error('Invalid MIDI file header.');

  const headerLen = view.getUint32(4, false);
  const trackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false) || TICKS_PER_BEAT;

  let offset = 8 + headerLen;
  let bpm = 120;
  let trackName = 'Imported MIDI';
  const notes: MidiNote[] = [];

  for (let t = 0; t < trackCount && offset + 8 <= data.length; t++) {
    const chunkId = String.fromCharCode(data[offset], data[offset + 1], data[offset + 2], data[offset + 3]);
    const chunkLen = view.getUint32(offset + 4, false);
    offset += 8;
    const end = Math.min(data.length, offset + chunkLen);
    if (chunkId !== 'MTrk') {
      offset = end;
      continue;
    }

    let pos = offset;
    let tick = 0;
    let runningStatus = 0;
    const active = new Map<number, { startTick: number; vel: number; lyric: string }>();
    let pendingLyric = '';

    const readVLQ = () => {
      let val = 0;
      while (pos < end) {
        const b = data[pos++];
        val = (val << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      return val;
    };

    while (pos < end) {
      const delta = readVLQ();
      tick += delta;
      if (pos >= end) break;
      let status = data[pos];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        const metaType = data[pos++];
        const len = readVLQ();
        const metaSlice = data.slice(pos, pos + len);
        pos += len;
        if (metaType === 0x51 && len === 3) {
          const mpqn = (metaSlice[0] << 16) | (metaSlice[1] << 8) | metaSlice[2];
          if (mpqn > 0) bpm = Math.round(60_000_000 / mpqn);
        } else if (metaType === 0x05 || metaType === 0x01) {
          pendingLyric = new TextDecoder().decode(metaSlice).trim();
        } else if (metaType === 0x03 && notes.length === 0) {
          const decoded = new TextDecoder().decode(metaSlice).trim();
          if (decoded) trackName = decoded;
        } else if (metaType === 0x2f) {
          break;
        }
      } else if (status === 0xf0 || status === 0xf7) {
        const len = readVLQ();
        pos += len;
      } else {
        const type = status & 0xf0;
        const p1 = data[pos++] ?? 0;
        const p2 = type === 0xc0 || type === 0xd0 ? 0 : (data[pos++] ?? 0);

        if (type === 0x90 && p2 > 0) {
          active.set(p1, { startTick: tick, vel: p2 / 127, lyric: pendingLyric });
          pendingLyric = '';
        } else if (type === 0x80 || (type === 0x90 && p2 === 0)) {
          const onset = active.get(p1);
          if (onset) {
            notes.push({
              id: generateId('mn'),
              pitch: p1,
              startBeat: Math.round((onset.startTick / division) * 100) / 100,
              durationBeats: Math.max(0.25, Math.round(((tick - onset.startTick) / division) * 100) / 100),
              lyric: onset.lyric || 'la',
              velocity: Math.max(0.2, Math.min(1, onset.vel)),
              vibratoDepth: 0.18,
            });
            active.delete(p1);
          }
        }
      }
    }

    offset = end;
  }

  notes.sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
  return { bpm, notes, trackName };
}
