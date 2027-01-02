// src/utils/music.ts
function generateId(prefix = "id") {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`;
}

// src/utils/midi.ts
var TICKS_PER_BEAT = 480;
function writeVarLen(value) {
  let v = Math.max(0, Math.round(value));
  const buffer = [v & 127];
  while ((v >>= 7) > 0) {
    buffer.unshift(v & 127 | 128);
  }
  return buffer;
}
function writeUint32BE(v) {
  return [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255];
}
function writeUint16BE(v) {
  return [v >>> 8 & 255, v & 255];
}
function stringBytes(str) {
  return Array.from(new TextEncoder().encode(str));
}
function buildTrackChunk(events) {
  return [...stringBytes("MTrk"), ...writeUint32BE(events.length), ...events];
}
function exportProjectToMidi(project) {
  const tracks = [];
  const mpqn = Math.round(6e7 / Math.max(20, project.bpm));
  const [num, den] = project.timeSignature;
  const denPow = Math.max(0, Math.round(Math.log2(den)));
  const metaEvents = [
    ...writeVarLen(0),
    255,
    88,
    4,
    num,
    denPow,
    24,
    8,
    ...writeVarLen(0),
    255,
    81,
    3,
    mpqn >>> 16 & 255,
    mpqn >>> 8 & 255,
    mpqn & 255,
    ...writeVarLen(0),
    255,
    3,
    ...writeVarLen(project.name.length),
    ...stringBytes(project.name),
    ...writeVarLen(0),
    255,
    47,
    0
  ];
  tracks.push(buildTrackChunk(metaEvents));
  project.tracks.forEach((track, idx) => {
    if (track.kind === "audio") return;
    const channel = track.kind === "drums" ? 9 : idx % 15 >= 9 ? idx % 15 + 1 : idx % 15;
    const rawEvents = [];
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
            bytes: [255, 5, ...writeVarLen(ly.length), ...ly]
          });
        }
        rawEvents.push({ tick: startTick, order: 1, bytes: [144 | channel, pitch, vel] });
        rawEvents.push({ tick: endTick, order: 0, bytes: [128 | channel, pitch, 0] });
      }
    }
    rawEvents.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const nameBytes = stringBytes(track.name);
    const trackBytes = [
      ...writeVarLen(0),
      255,
      3,
      ...writeVarLen(nameBytes.length),
      ...nameBytes
    ];
    let lastTick = 0;
    for (const ev of rawEvents) {
      trackBytes.push(...writeVarLen(ev.tick - lastTick), ...ev.bytes);
      lastTick = ev.tick;
    }
    trackBytes.push(...writeVarLen(0), 255, 47, 0);
    tracks.push(buildTrackChunk(trackBytes));
  });
  const header = [
    ...stringBytes("MThd"),
    ...writeUint32BE(6),
    ...writeUint16BE(1),
    // SMF Type 1
    ...writeUint16BE(tracks.length),
    ...writeUint16BE(TICKS_PER_BEAT)
  ];
  const allBytes = [...header, ...tracks.flat()];
  return new Uint8Array(allBytes);
}
function parseMidiFile(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 14) throw new Error("Invalid MIDI file (too short).");
  const magic = String.fromCharCode(data[0], data[1], data[2], data[3]);
  if (magic !== "MThd") throw new Error("Invalid MIDI file header.");
  const headerLen = view.getUint32(4, false);
  const trackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false) || TICKS_PER_BEAT;
  let offset = 8 + headerLen;
  let bpm = 120;
  let trackName = "Imported MIDI";
  const notes = [];
  for (let t = 0; t < trackCount && offset + 8 <= data.length; t++) {
    const chunkId = String.fromCharCode(data[offset], data[offset + 1], data[offset + 2], data[offset + 3]);
    const chunkLen = view.getUint32(offset + 4, false);
    offset += 8;
    const end = Math.min(data.length, offset + chunkLen);
    if (chunkId !== "MTrk") {
      offset = end;
      continue;
    }
    let pos = offset;
    let tick = 0;
    let runningStatus = 0;
    const active = /* @__PURE__ */ new Map();
    let pendingLyric = "";
    const readVLQ = () => {
      let val = 0;
      while (pos < end) {
        const b = data[pos++];
        val = val << 7 | b & 127;
        if ((b & 128) === 0) break;
      }
      return val;
    };
    while (pos < end) {
      const delta = readVLQ();
      tick += delta;
      if (pos >= end) break;
      let status = data[pos];
      if (status < 128) {
        status = runningStatus;
      } else {
        pos++;
        if (status < 240) runningStatus = status;
      }
      if (status === 255) {
        const metaType = data[pos++];
        const len = readVLQ();
        const metaSlice = data.slice(pos, pos + len);
        pos += len;
        if (metaType === 81 && len === 3) {
          const mpqn = metaSlice[0] << 16 | metaSlice[1] << 8 | metaSlice[2];
          if (mpqn > 0) bpm = Math.round(6e7 / mpqn);
        } else if (metaType === 5 || metaType === 1) {
          pendingLyric = new TextDecoder().decode(metaSlice).trim();
        } else if (metaType === 3 && notes.length === 0) {
          const decoded = new TextDecoder().decode(metaSlice).trim();
          if (decoded) trackName = decoded;
        } else if (metaType === 47) {
          break;
        }
      } else if (status === 240 || status === 247) {
        const len = readVLQ();
        pos += len;
      } else {
        const type = status & 240;
        const p1 = data[pos++] ?? 0;
        const p2 = type === 192 || type === 208 ? 0 : data[pos++] ?? 0;
        if (type === 144 && p2 > 0) {
          active.set(p1, { startTick: tick, vel: p2 / 127, lyric: pendingLyric });
          pendingLyric = "";
        } else if (type === 128 || type === 144 && p2 === 0) {
          const onset = active.get(p1);
          if (onset) {
            notes.push({
              id: generateId("mn"),
              pitch: p1,
              startBeat: Math.round(onset.startTick / division * 100) / 100,
              durationBeats: Math.max(0.25, Math.round((tick - onset.startTick) / division * 100) / 100),
              lyric: onset.lyric || "la",
              velocity: Math.max(0.2, Math.min(1, onset.vel)),
              vibratoDepth: 0.18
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
export {
  exportProjectToMidi,
  parseMidiFile
};
