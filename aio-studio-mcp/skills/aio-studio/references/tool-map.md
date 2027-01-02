# Tool map

| Tool | Required |
|---|---|
| studio_capabilities | — |
| project_list | — |
| project_create | mode blank or demo |
| project_get / project_json | id |
| project_import | project with id |
| track_add | projectId, name |
| track_update | projectId, trackId |
| track_remove | projectId, trackId |
| clip_add | projectId, trackId |
| notes_upsert | projectId, clipId, notes[{pitch,startBeat,durationBeats,lyric}] |
| note_remove | projectId, clipId, noteId |
| lyrics_map | projectId, clipId, text |
| lyrics_analyze | text |
| lyrics_rhyme / lyrics_wordplay | query |
| theory | op: keys, note+midi, hz, chord+symbol, snap+beat+division, time+beats+bpm, syllables+text, phoneme+text |
| voices_list | — |
| midi_export | projectId |
| midi_import_notes | file |
| studio_api | method, path |

Track kinds: vocal, choir, instrument, drums, audio.
Vendor sources: `src/utils/music.ts`, `lyricToolkit.ts`, `midi.ts`, `src/data/demoProject.ts`, `src/data/voices.ts`.
