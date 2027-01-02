import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  chordSymbolToMidi,
  formatBarBeat,
  frequencyToMidi,
  mapLyricsOntoNotes,
  midiToFrequency,
  midiToNoteName,
  parseSyllableToPhoneme,
  sampleAutomation,
  samplePitchCurve,
  splitLyricsToSyllables,
} from '../src/utils/music.ts';
import { exportProjectToMidi, parseMidiFile } from '../src/utils/midi.ts';
import { createDemoProject } from '../src/data/demoProject.ts';
import { blendVoiceProfiles, getVoiceById } from '../src/data/voices.ts';
import { classifyDriveFileName, getPickerMimeTypes } from '../src/lib/googlePicker.ts';
import {
  DEFAULT_LIBRARY_META,
  TRASH_RETENTION_DAYS,
  canDeleteLegacyKey,
  compareSyncManifests,
  computeProjectChecksum,
  computeProjectPreview,
  computeVirtualWindow,
  daysUntilPurge,
  filterAndSortEnvelopes,
  getMissingAudioClips,
  isPurgeDue,
  restoreEnvelopeFromTrash,
  trashEnvelope,
  wrapProjectEnvelope,
} from '../src/types/library.ts';
import {
  GUIDE_TOPICS,
  KEYBOARD_SHORTCUTS,
  TUTORIAL_STEPS,
  searchGuideTopics,
} from '../src/data/projectGuide.ts';
import { createSongProject } from '../src/utils/projectFactory.ts';
import {
  MIN_PBKDF2_ITERATIONS,
  changeVaultPassphrase,
  createEncryptedVault,
  encryptVaultPayload,
  maskSecretValue,
  toSecretMetaList,
  unlockEncryptedVault,
  upsertSecretEntry,
  validateEncryptedVaultEnvelope,
} from '../src/types/secretStore.ts';
import {
  buildUserSettingsBackup,
  computeSettingsBackupChecksum,
  getSettingsBackupFilename,
  parseAndVerifySettingsBackup,
} from '../src/types/settingsBackup.ts';
import { DEFAULT_STUDIO_PREFERENCES } from '../src/types/library.ts';
import {
  DEFAULT_STUDIO_SYNC_STATE,
  getModelsForRole,
  rankMusicAutoCandidates,
  type SyncModelEntry,
} from '../src/types/studioSync.ts';
import {
  DEFAULT_MUSIC_SKILL_CONFIG,
  DEFAULT_ROLE_PROMPTS,
  MAX_MUSIC_GUIDANCE_CHARS,
  MAX_ROLE_SKILL_CHARS,
  TOOLKIT_SKILL_ORDER,
  buildMusicConditioning,
  getRoleSkillBasePrompt,
  hasAnyLyricSkillCustomization,
  isRoleSkillCustomized,
  resolveRoleSystemPrompt,
  sanitizeRoleSkills,
} from '../src/utils/roleSkills.ts';
import {
  getCompatibleRoles,
  isModelCompatibleWithRole,
} from '../src/utils/modelModalities.ts';
import {
  AUTO_ROUTER_SELECTION,
  SERVER_GEMINI_SELECTION,
  getAvailableModelSelections,
} from '../src/types/byok.ts';
import {
  BaseProvider,
  ProviderError,
  type ProviderModel,
  type UnifiedRequest,
  type UnifiedResponse,
} from '@alsania-io/ai-router';
import {
  StudioAiRouterEngine,
  capabilitiesForMusicTask,
  capabilitiesForTask,
  inferRouterCapabilities,
} from '../server/aiRouter.ts';

test('MIDI pitch and frequency conversion round-trips accurately', () => {
  assert.equal(Math.round(midiToFrequency(69)), 440);
  assert.equal(Math.round(frequencyToMidi(440)), 69);
  assert.equal(midiToNoteName(60), 'C4');
  assert.equal(midiToNoteName(69), 'A4');
});

test('Bar:Beat timecode formatter uses 1-based bars and beats', () => {
  assert.equal(formatBarBeat(0, 4), '01:01.00');
  assert.equal(formatBarBeat(5.5, 4), '02:02.50');
});

test('Lyric syllable splitter handles hyphens and melisma markers', () => {
  const syllables = splitLyricsToSyllables('Sil-ver lights - a-cross the sky');
  assert.deepEqual(syllables, ['Sil', 'ver', 'lights', '-', 'a', 'cross', 'the', 'sky']);

  const demo = createDemoProject();
  const lead = demo.tracks[0].clips[0];
  const updated = mapLyricsOntoNotes(lead.notes.slice(0, 4), 'Hel-lo world -');
  assert.equal(updated[0].lyric, 'Hel');
  assert.equal(updated[3].lyric, '-');
});

test('Phoneme parser classifies vowels, fricatives, and melisma', () => {
  const sky = parseSyllableToPhoneme('sky', 1.0);
  assert.equal(sky.hasFricativeOnset, true);
  assert.equal(sky.isMelisma, false);

  const mel = parseSyllableToPhoneme('-', 1.15);
  assert.equal(mel.isMelisma, true);
  assert.ok(mel.vowel.f1 > 750);
});

test('Automation and pitch curve samplers interpolate cleanly', () => {
  const auto = sampleAutomation([{ beat: 0, value: 0.2 }, { beat: 4, value: 0.8 }], 2, 0.5);
  assert.ok(Math.abs(auto - 0.5) < 0.001);

  const curve = samplePitchCurve([{ beat: 1, offsetSemitones: -1 }, { beat: 1.5, offsetSemitones: 1 }], 1.25);
  assert.ok(Math.abs(curve - 0) < 0.001);
});

test('Chord symbol parser resolves triads and seventh chords', () => {
  assert.deepEqual(chordSymbolToMidi('C', 3), [48, 52, 55]);
  assert.deepEqual(chordSymbolToMidi('Am7', 3), [57, 60, 64, 67]);
});

test('VoiceMix blends formant shift and breathiness between seeds', () => {
  const elena = getVoiceById('elena-soprano');
  const marcus = getVoiceById('marcus-baritone');
  const mixed = blendVoiceProfiles(elena, marcus.id, 0.5);
  assert.ok(mixed.formantShift < elena.formantShift && mixed.formantShift > marcus.formantShift);
  assert.ok(mixed.name.includes('Elena') && mixed.name.includes('Marcus'));
});

test('SMF Type 1 MIDI export and import round-trip preserves notes and BPM', () => {
  const demo = createDemoProject();
  const midiBytes = exportProjectToMidi(demo);
  assert.equal(String.fromCharCode(midiBytes[0], midiBytes[1], midiBytes[2], midiBytes[3]), 'MThd');

  const parsed = parseMidiFile(midiBytes);
  assert.equal(parsed.bpm, demo.bpm);
  assert.ok(parsed.notes.length >= demo.tracks[0].clips[0].notes.length);
  assert.ok(parsed.notes.some((n) => n.lyric === 'Sil'));
});

import {
  extractPeaksFromChannels,
  measureStereoWidth,
  separateStemArrays,
} from '../src/utils/stemSeparator.ts';

test('stem separator detects stereo width accurately', () => {
  const sr = 16000;
  const len = 4096;
  const mono = new Float32Array(len);
  const sideL = new Float32Array(len);
  const sideR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    mono[i] = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.4;
    const s = Math.sin((2 * Math.PI * 660 * i) / sr) * 0.4;
    sideL[i] = mono[i] + s;
    sideR[i] = mono[i] - s;
  }
  assert.ok(measureStereoWidth([mono, mono]) < 0.001);
  assert.ok(measureStereoWidth([sideL, sideR]) > 0.5);
});

test('stem separator isolates center vocals from wide stereo accompaniment and conserves sum', () => {
  const sr = 16000;
  const len = sr; // 1 second
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const vocal = 0.45 * Math.sin((2 * Math.PI * 440 * i) / sr);
    const wideInst = 0.35 * Math.sin((2 * Math.PI * 990 * i) / sr);
    left[i] = vocal + wideInst;
    right[i] = vocal - wideInst;
  }

  const res = separateStemArrays([left, right], sr, {
    mode: 'auto',
    isolationStrength: 0.85,
    lowCutHz: 140,
    highCutHz: 7000,
    stereoPreservation: 0,
  });

  assert.equal(res.resolvedMode, 'stereo-mid-side');
  assert.ok(res.vocalMetrics.rms > 0.15, 'vocal stem should retain center vocal energy');
  assert.ok(res.accompanimentMetrics.rms > 0.15, 'accompaniment stem should retain side energy');

  // Verify null-sum reconstruction (vocals + accompaniment === original)
  let maxErr = 0;
  for (let i = 2048; i < len - 2048; i++) {
    const errL = Math.abs(res.vocals[0][i] + res.accompaniment[0][i] - left[i]);
    const errR = Math.abs(res.vocals[1][i] + res.accompaniment[1][i] - right[i]);
    if (errL > maxErr) maxErr = errL;
    if (errR > maxErr) maxErr = errR;
  }
  assert.ok(maxErr < 1e-5, `expected near-zero reconstruction error, got ${maxErr}`);

  // Confirm vocal stem strongly attenuates the side (L-R) component relative to mid (L+R)
  let vocSideSq = 0;
  let vocMidSq = 0;
  for (let i = 2048; i < len - 2048; i++) {
    const m = 0.5 * (res.vocals[0][i] + res.vocals[1][i]);
    const s = 0.5 * (res.vocals[0][i] - res.vocals[1][i]);
    vocMidSq += m * m;
    vocSideSq += s * s;
  }
  assert.ok(vocMidSq > vocSideSq * 20, 'vocal stem should strongly suppress wide stereo component');
});

test('stem separator mono spectral mode isolates vocal band from sub-bass', () => {
  const sr = 16000;
  const len = sr;
  const mono = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const subBass = 0.4 * Math.sin((2 * Math.PI * 65 * i) / sr);
    const vocal = 0.4 * Math.sin((2 * Math.PI * 520 * i) / sr);
    mono[i] = subBass + vocal;
  }

  const res = separateStemArrays([mono], sr, {
    mode: 'auto',
    isolationStrength: 0.78,
    lowCutHz: 180,
    highCutHz: 6000,
  });

  assert.equal(res.resolvedMode, 'spectral-band');
  assert.equal(res.vocals.length, 1);
  assert.ok(res.vocalMetrics.rms > 0.12);
  assert.ok(res.accompanimentMetrics.rms > 0.12);

  // Measure sub-bass (65 Hz) vs vocal (520 Hz) DFT correlation on vocal stem
  const start = 4096;
  const n = 4096;
  const toneMag = (buf: Float32Array, hz: number) => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const ang = (2 * Math.PI * hz * (start + i)) / sr;
      re += buf[start + i] * Math.cos(ang);
      im -= buf[start + i] * Math.sin(ang);
    }
    return Math.hypot(re, im) / n;
  };
  const vocBass = toneMag(res.vocals[0], 65);
  const vocTone = toneMag(res.vocals[0], 520);
  const accBass = toneMag(res.accompaniment[0], 65);
  assert.ok(vocTone > vocBass * 5, 'vocal stem should suppress sub-bass energy');
  assert.ok(accBass > vocBass * 5, 'accompaniment stem should retain sub-bass energy');

  const peaks = extractPeaksFromChannels(res.vocals, 40);
  assert.equal(peaks.length, 40);
  assert.ok(peaks.every((p) => p >= 0 && p <= 1));
});

import {
  BYOK_PROVIDER_LIST,
  deleteByokKeyEntry,
  extractJsonFromText,
  getByokKeyEntry,
  isByokProviderId,
  maskApiKey,
  normalizeByokModels,
  serializeVaultStatus,
  setByokKeyEntry,
} from '../server/byok.ts';

test('BYOK provider allowlist and API key masking enforce safe boundaries', () => {
  assert.equal(BYOK_PROVIDER_LIST.length, 25);
  for (const provider of BYOK_PROVIDER_LIST) {
    assert.equal(isByokProviderId(provider.id), true, `Expected ${provider.id} to be allowlisted`);
    const base = new URL(provider.baseUrl);
    const docs = new URL(provider.docsUrl);
    assert.equal(base.protocol, 'https:', `${provider.id} baseUrl must use HTTPS`);
    assert.equal(docs.protocol, 'https:', `${provider.id} docsUrl must use HTTPS`);
    assert.ok(!provider.baseUrl.endsWith('/'), `${provider.id} baseUrl must not end with trailing slash`);
  }
  for (const newId of [
    'cohere',
    'fireworks',
    'cerebras',
    'sambanova',
    'deepinfra',
    'novita',
    'nebius',
    'nvidia',
    'huggingface',
    'moonshot',
    'zai',
    'qwen',
    'siliconflow',
    'venice',
    'hyperbolic',
    'minimax',
  ]) {
    assert.equal(isByokProviderId(newId), true);
  }
  assert.equal(isByokProviderId('http://127.0.0.1:8080'), false);
  assert.equal(isByokProviderId('__proto__'), false);

  const hfModels = normalizeByokModels('huggingface', {
    data: [
      { id: 'meta-llama/Llama-3.3-70B-Instruct' },
      { id: 'BAAI/bge-m3' },
      { id: 'BAAI/bge-reranker-v2-m3' },
      { id: 'Qwen/Qwen2.5-72B-Instruct' },
    ],
  });
  assert.deepEqual(
    hfModels.map((m) => m.id),
    ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct'].sort((a, b) =>
      a.localeCompare(b)
    )
  );

  const masked = maskApiKey('sk-proj-1234567890abcdef');
  assert.ok(!masked.includes('1234567890'));
  assert.ok(masked.endsWith('cdef'));
});

test('BYOK session vault stores keys in memory and never exposes raw keys in serialized status', () => {
  const { sessionId } = setByokKeyEntry(null, 'openai', 'sk-test-secret-9988', [
    { id: 'gpt-4o-mini', name: 'gpt-4o-mini', providerId: 'openai' },
  ]);
  assert.equal(getByokKeyEntry(sessionId, 'openai')?.apiKey, 'sk-test-secret-9988');

  const safeStatus = serializeVaultStatus(sessionId);
  const serialized = JSON.stringify(safeStatus);
  assert.ok(!serialized.includes('sk-test-secret-9988'), 'raw key must never appear in status payload');
  assert.equal(safeStatus.connections.length, 1);
  assert.equal(safeStatus.connections[0].modelCount, 1);

  assert.equal(deleteByokKeyEntry(sessionId, 'openai'), true);
  assert.equal(getByokKeyEntry(sessionId, 'openai'), null);
  deleteByokKeyEntry(sessionId);
});

test('BYOK model normalizer handles OpenAI and Gemini catalogs and strips non-chat models', () => {
  const openaiModels = normalizeByokModels('openai', {
    data: [
      { id: 'gpt-4o-mini' },
      { id: 'text-embedding-3-small' },
      { id: 'whisper-1' },
      { id: 'o4-mini' },
    ],
  });
  assert.deepEqual(openaiModels.map((m) => m.id), ['gpt-4o-mini', 'o4-mini']);

  const geminiModels = normalizeByokModels('gemini', {
    models: [
      { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding-004', displayName: 'Embed', supportedGenerationMethods: ['embedContent'] },
    ],
  });
  assert.equal(geminiModels.length, 1);
  assert.equal(geminiModels[0].id, 'gemini-2.5-flash');
});

test('extractJsonFromText parses raw JSON and fenced markdown JSON blocks', () => {
  assert.deepEqual(extractJsonFromText('{"ok":true}'), { ok: true });
  assert.deepEqual(extractJsonFromText('Here is the result:\n```json\n{"fullLine":"hi","syllables":["hi"]}\n```'), {
    fullLine: 'hi',
    syllables: ['hi'],
  });
});

import {
  clampLocalSettings,
  extractAudioUrlFromResponse,
  inferProviderLabelFromUrl,
  normalizeDiscoveredModels,
  parseStudioSyncState,
  sanitizeEndpointUrl,
} from '../src/types/studioSync.ts';

test('Studio Sync URL sanitizer allows http/https endpoints and blocks unsafe schemes/credentials', () => {
  assert.equal(sanitizeEndpointUrl('http://localhost:11434/'), 'http://localhost:11434');
  assert.equal(sanitizeEndpointUrl('https://api.example.com/v1/'), 'https://api.example.com/v1');
  assert.equal(sanitizeEndpointUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeEndpointUrl('file:///etc/passwd'), null);
  assert.equal(sanitizeEndpointUrl('https://user:pass@api.example.com/v1'), null);
});

test('Studio Sync provider label inference and local settings clamping work accurately', () => {
  assert.equal(inferProviderLabelFromUrl('https://api.openai.com/v1'), 'OpenAI');
  assert.equal(inferProviderLabelFromUrl('https://openrouter.ai/api/v1'), 'OpenRouter');
  assert.equal(inferProviderLabelFromUrl('https://api.groq.com/openai/v1'), 'Groq');
  assert.equal(inferProviderLabelFromUrl('https://api.myhost.example/v1'), 'myhost.example');

  const clamped = clampLocalSettings({
    temperature: 5,
    topP: 0,
    topK: 999,
    maxTokens: 10,
    repeatPenalty: 0.2,
    contextWindow: 128,
    inferenceSteps: 200,
    guidanceScale: 25,
    shift: 0.1,
    seed: 42.6,
  });
  assert.deepEqual(clamped, {
    temperature: 2,
    topP: 0.05,
    topK: 200,
    maxTokens: 64,
    repeatPenalty: 0.8,
    contextWindow: 512,
    inferenceSteps: 120,
    guidanceScale: 15,
    shift: 0.5,
    seed: 43,
  });
});

test('Studio Sync model discovery parser handles Ollama and OpenAI-compatible responses', () => {
  const ollama = normalizeDiscoveredModels('ollama', {
    models: [{ name: 'llama3.2:latest' }, { model: 'qwen2.5:14b' }],
  });
  assert.deepEqual(ollama.map((m) => m.id), ['llama3.2:latest', 'qwen2.5:14b']);

  const openai = normalizeDiscoveredModels('openai-compat', {
    data: [{ id: 'mistral-small' }, { id: 'mistral-small' }, 'gemma-2-9b'],
  });
  assert.deepEqual(openai.map((m) => m.id), ['mistral-small', 'gemma-2-9b']);
});

test('Studio Sync state parser strips any injected API keys, migrates custom-api, and enforces valid capabilities', () => {
  const parsed = parseStudioSyncState({
    byokProviders: [
      {
        id: 'p1',
        baseUrl: 'https://openrouter.ai/api/v1/',
        protocol: 'openai-compat',
        apiKey: 'provider-secret-should-be-stripped',
        models: [{ id: 'openai/gpt-4o-mini', name: 'GPT-4o Mini' }],
      },
    ],
    models: [
      {
        id: 'm1',
        name: 'Local Llama',
        modelId: 'llama3.2',
        source: 'local',
        protocol: 'ollama',
        endpointUrl: 'http://localhost:11434/',
        capabilities: ['lyrics', 'style', 'invalid-cap'],
        settings: { temperature: 1.2, topP: 0.85 },
        apiKey: 'should-be-stripped',
        token: 'should-also-be-stripped',
      },
      {
        id: 'm2',
        name: 'Legacy Custom',
        modelId: 'gpt-4o-mini',
        source: 'custom-api',
        protocol: 'openai-compat',
        endpointUrl: 'https://api.openai.com/v1',
        capabilities: ['style'],
      },
      {
        id: 'bad-empty-caps',
        name: 'Invalid',
        modelId: 'x',
        source: 'local',
        protocol: 'ollama',
        capabilities: [],
      },
    ],
    durationSeconds: 999,
  });

  assert.equal(parsed.byokProviders.length, 1);
  assert.equal(parsed.byokProviders[0].label, 'OpenRouter');
  assert.equal(parsed.byokProviders[0].baseUrl, 'https://openrouter.ai/api/v1');

  assert.equal(parsed.models.length, 2);
  assert.deepEqual(parsed.models[0].capabilities, ['lyrics', 'style']);
  assert.equal(parsed.models[0].endpointUrl, 'http://localhost:11434');
  assert.equal(parsed.models[0].settings?.temperature, 1.2);
  assert.equal(parsed.models[1].source, 'byok');
  assert.equal(parsed.durationSeconds, 240);
  const serialized = JSON.stringify(parsed);
  assert.ok(!serialized.includes('should-be-stripped'));
  assert.ok(!serialized.includes('should-also-be-stripped'));
  assert.ok(!serialized.includes('provider-secret-should-be-stripped'));
});

test('extractAudioUrlFromResponse resolves absolute and relative audio URLs', () => {
  assert.equal(
    extractAudioUrlFromResponse({ output_url: '/files/song.wav' }, 'http://localhost:8001/v1'),
    'http://localhost:8001/files/song.wav'
  );
  assert.equal(
    extractAudioUrlFromResponse({ data: { files: [{ url: 'https://cdn.example.com/a.flac' }] } }, 'http://localhost:8001'),
    'https://cdn.example.com/a.flac'
  );
});

import {
  analyzeLyrics,
  countLineSyllables,
  countSyllables,
  exploreWordplayOffline,
  findRhymes,
  formatDurationCompact,
} from '../src/utils/lyricToolkit.ts';

test('lyricToolkit counts syllables accurately for common lyric vocabulary', () => {
  assert.equal(countSyllables('night'), 1);
  assert.equal(countSyllables('tonight'), 2);
  assert.equal(countSyllables('fire'), 2);
  assert.equal(countSyllables('forever'), 3);
  assert.equal(countSyllables('beautiful'), 3);
  assert.equal(countSyllables('memory'), 3);
  assert.equal(countLineSyllables('Neon lights are burning bright'), 7);
});

test('lyricToolkit detects rhyme schemes, hooks, clichés, and internal rhymes', () => {
  const sample = `[Verse]
City streets glow under night
Broken heart still fights the light
We keep running through the rain
Dancing loud to mask the pain

[Chorus]
Hold me close until the dawn
Hold me close until the dawn`;

  const report = analyzeLyrics(sample, 110);
  assert.equal(report.sections.length, 2);
  assert.equal(report.sections[0].rhymeScheme, 'AABB');
  assert.equal(report.sections[1].rhymeScheme, 'AA');
  assert.equal(report.hookLine, 'Hold me close until the dawn');
  assert.equal(report.hookRepeats, 2);
  assert.ok(report.clicheHits.some((c) => c.phrase === 'broken heart'));
  assert.equal(report.totalLines, 6);
  assert.equal(formatDurationCompact(report.estimatedDurationSec).includes(':'), true);
});

test('lyricToolkit findRhymes and exploreWordplayOffline return structured matches', () => {
  const rhymes = findRhymes('night');
  assert.ok(rhymes.perfect.some((m) => m.word === 'light'));
  assert.ok(rhymes.multisyllable.length > 0);
  assert.ok(rhymes.slant.length > 0);

  const wp = exploreWordplayOffline('rain');
  assert.ok(wp.synonyms.includes('downpour'));
  assert.ok(wp.imageryPrompts.length >= 2);
  assert.ok(wp.alliteration.length > 0);
});

test('parseStudioSyncState keeps lyricSnapshots sanitized and capped', () => {
  const parsed = parseStudioSyncState({
    lyricSnapshots: [
      { id: 's1', label: 'Draft 1', lyrics: '[Verse]\nHello night', createdAt: 123, apiKey: 'secret-drop' },
      { id: 's2', label: 'Empty', lyrics: '   ', createdAt: 456 },
    ],
  });
  assert.equal(parsed.lyricSnapshots.length, 1);
  assert.equal(parsed.lyricSnapshots[0].label, 'Draft 1');
  assert.ok(!JSON.stringify(parsed).includes('secret-drop'));
});

test('canDeleteLegacyKey unlocks strictly after full library bundle export, never single .aceproj', () => {
  const singleOnly = {
    ...DEFAULT_LIBRARY_META,
    legacyKeyStatus: 'present-read-only' as const,
    lastSingleProjectExportAt: '2026-12-24T00:00:00.000Z',
  };
  assert.equal(canDeleteLegacyKey(singleOnly), false);

  const fullExported = {
    ...singleOnly,
    lastFullLibraryExportAt: '2026-12-24T01:00:00.000Z',
  };
  assert.equal(canDeleteLegacyKey(fullExported), true);

  const alreadyDeleted = { ...fullExported, legacyKeyStatus: 'deleted' as const };
  assert.equal(canDeleteLegacyKey(alreadyDeleted), false);
});

test('precomputed preview & missing audio detection inspect clip.audioId without mutating StudioProject', () => {
  const demo = createDemoProject();
  demo.tracks.push({
    ...demo.tracks[0],
    id: 'trk-aud-1',
    name: 'Imported Stem',
    kind: 'audio',
    clips: [
      {
        ...demo.tracks[0].clips[0],
        id: 'clip-aud-1',
        trackId: 'trk-aud-1',
        name: 'stem.wav',
        audioId: 'missing-blob-id',
        audioFileName: 'stem.wav',
      },
    ],
  });

  const beforeSnap = JSON.stringify(demo);
  const missing = getMissingAudioClips(demo, new Set(['other-id']));
  assert.equal(missing.length, 1);
  assert.equal(missing[0].audioId, 'missing-blob-id');

  const previewMissing = computeProjectPreview(demo, new Set());
  assert.equal(previewMissing.audioClipCount, 1);
  assert.equal(previewMissing.missingAudioCount, 1);
  assert.ok(previewMissing.lanes.length > 0);

  const previewPresent = computeProjectPreview(demo, new Set(['missing-blob-id']));
  assert.equal(previewPresent.missingAudioCount, 0);
  assert.equal(JSON.stringify(demo), beforeSnap);
});

test('Trash lifecycle sets 30-day purge window and restores cleanly', () => {
  const demo = createDemoProject();
  const env = wrapProjectEnvelope(demo, { status: 'in-progress' });
  const now = Date.parse('2026-12-01T00:00:00.000Z');
  const trashed = trashEnvelope(env, now);

  assert.equal(daysUntilPurge(trashed.purgeAt, now), TRASH_RETENTION_DAYS);
  assert.equal(isPurgeDue(trashed.purgeAt, now + 5 * 86_400_000), false);
  assert.equal(isPurgeDue(trashed.purgeAt, now + 31 * 86_400_000), true);

  const restored = restoreEnvelopeFromTrash(trashed);
  assert.equal(restored.deletedAt, undefined);
  assert.equal(restored.purgeAt, undefined);
  assert.equal(restored.checksum, computeProjectChecksum(restored.project));
});

test('computeVirtualWindow bounds visible slice cleanly for 500+ projects', () => {
  const top = computeVirtualWindow(500, 460, 0, 76, 4);
  assert.equal(top.startIndex, 0);
  assert.ok(top.endIndex <= 14);
  assert.equal(top.totalHeight, 500 * 76);

  const mid = computeVirtualWindow(500, 460, 15200, 76, 4);
  assert.ok(mid.startIndex >= 190 && mid.startIndex <= 200);
  assert.ok(mid.endIndex - mid.startIndex <= 20);
  assert.equal(mid.offsetTop, mid.startIndex * 76);
});

test('filterAndSortEnvelopes separates archived/trash, honors pins, and searches tracks', () => {
  const a = wrapProjectEnvelope({ ...createDemoProject(), id: 'a', name: 'Midnight Echo', bpm: 95 }, { status: 'draft', updatedAt: '2026-12-02T00:00:00Z' });
  const b = wrapProjectEnvelope({ ...createDemoProject(), id: 'b', name: 'Sunburst', bpm: 130 }, { status: 'ready', pinned: true, updatedAt: '2026-12-01T00:00:00Z' });
  const c = wrapProjectEnvelope({ ...createDemoProject(), id: 'c', name: 'Old Take', bpm: 80 }, { status: 'archived', updatedAt: '2026-12-03T00:00:00Z' });
  const t = trashEnvelope(wrapProjectEnvelope({ ...createDemoProject(), id: 't', name: 'Scrapped' }, { status: 'draft' }));

  const active = filterAndSortEnvelopes([a, b, c], [t], { query: '', statusFilter: 'all', sortBy: 'updatedAt' });
  assert.deepEqual(active.map((e) => e.id), ['b', 'a']);

  const archived = filterAndSortEnvelopes([a, b, c], [t], { query: '', statusFilter: 'archived', sortBy: 'updatedAt' });
  assert.deepEqual(archived.map((e) => e.id), ['c']);

  const trashed = filterAndSortEnvelopes([a, b, c], [t], { query: '', statusFilter: 'trash', sortBy: 'updatedAt' });
  assert.deepEqual(trashed.map((e) => e.id), ['t']);
});

test('compareSyncManifests classifies synced, newer, and conflicting projects', () => {
  const base = createDemoProject();
  const syncedLoc = wrapProjectEnvelope({ ...base, id: 'p1', name: 'Synced' }, { updatedAt: '2026-12-01T10:00:00Z' });
  const conflictLoc = wrapProjectEnvelope({ ...base, id: 'p2', name: 'Local Edit', bpm: 118 }, { updatedAt: '2026-12-02T10:00:00Z' });
  const conflictRem = wrapProjectEnvelope({ ...base, id: 'p2', name: 'Remote Edit', bpm: 124 }, { updatedAt: '2026-12-02T11:00:00Z' });
  const onlyRem = wrapProjectEnvelope({ ...base, id: 'p3', name: 'Cloud New' }, { updatedAt: '2026-12-02T09:00:00Z' });

  const diffs = compareSyncManifests([syncedLoc, conflictLoc], [syncedLoc, conflictRem, onlyRem], '2026-12-01T12:00:00Z');
  const map = new Map(diffs.map((d) => [d.projectId, d.state]));
  assert.equal(map.get('p1'), 'synced');
  assert.equal(map.get('p2'), 'conflict');
  assert.equal(map.get('p3'), 'remote-only');
});

test('createSongProject runs deterministically with no model configured', async () => {
  const simple = await createSongProject({
    mode: 'idea-simple',
    prompt: 'midnight synthwave drive through rain',
    defaultBpm: 112,
    defaultKey: 'A minor',
  });
  assert.equal(simple.usedAiModel, false);
  assert.equal(simple.creationMode, 'deterministic-no-model');
  assert.equal(simple.targetView, 'write');
  assert.ok(simple.lyricsDraft.includes('[Verse 1]'));
  assert.ok(simple.project.tracks.length >= 2);
  assert.equal(simple.project.bpm, 118);

  const custom = await createSongProject({
    mode: 'idea-custom',
    title: 'Neon Harbour',
    lyrics: '[Chorus]\nLights on the water tonight',
    bpm: 100,
    keySignature: 'F major',
  });
  assert.equal(custom.lyricsDraft, '[Chorus]\nLights on the water tonight');
  assert.equal(custom.project.name, 'Neon Harbour');
  assert.equal(custom.project.bpm, 100);
  assert.equal(custom.project.keySignature, 'F major');

  const inst = await createSongProject({
    mode: 'idea-simple',
    prompt: 'lo-fi beat',
    instrumental: true,
  });
  assert.equal(inst.targetView, 'studio');
  assert.ok(inst.project.tracks.every((tr) => tr.kind !== 'vocal'));
});

test('Secret Store encrypts with AES-256-GCM, uses non-extractable keys, and round-trips cleanly', async () => {
  const { entries } = upsertSecretEntry([], {
    name: 'OpenAI Prod',
    kind: 'byok-official',
    providerId: 'openai',
    value: 'sk-test-1234567890abcdef',
  });
  const created = await createEncryptedVault('correct horse battery staple', entries, {
    iterations: MIN_PBKDF2_ITERATIONS,
  });

  // Key must be non-extractable and ciphertext must never contain raw secret
  assert.equal(created.key.extractable, false);
  assert.equal(created.envelope.cipher, 'AES-256-GCM');
  assert.equal(created.envelope.kdf, 'PBKDF2-SHA256');
  assert.ok(!JSON.stringify(created.envelope).includes('sk-test-1234567890abcdef'));

  const unlocked = await unlockEncryptedVault(created.envelope, 'correct horse battery staple');
  assert.equal(unlocked.payload.entries.length, 1);
  assert.equal(unlocked.payload.entries[0].value, 'sk-test-1234567890abcdef');
  assert.equal(unlocked.payload.entries[0].providerId, 'openai');
});

test('Secret Store rejects wrong passphrase and tampered ciphertext', async () => {
  const { entries } = upsertSecretEntry([], {
    name: 'Gemini Key',
    kind: 'byok-official',
    providerId: 'gemini',
    value: 'AIzaSyFakeSecretValueForTesting123',
  });
  const created = await createEncryptedVault('strong-passphrase-1', entries, {
    iterations: MIN_PBKDF2_ITERATIONS,
  });

  await assert.rejects(
    () => unlockEncryptedVault(created.envelope, 'wrong-passphrase-1'),
    /Incorrect passphrase/
  );

  // Flip a byte inside ciphertextB64 to verify AES-GCM integrity check
  const ctBuf = Buffer.from(created.envelope.ciphertextB64, 'base64');
  ctBuf[0] ^= 0xff;
  const tampered = { ...created.envelope, ciphertextB64: ctBuf.toString('base64') };
  await assert.rejects(
    () => unlockEncryptedVault(tampered, 'strong-passphrase-1'),
    /Incorrect passphrase|corrupted/
  );
});

test('Secret Store generates a fresh random IV on every write', async () => {
  const { entries } = upsertSecretEntry([], {
    name: 'Studio Audio Key',
    kind: 'custom',
    value: 'studio-token-99999999',
  });
  const created = await createEncryptedVault('fresh-iv-passphrase', entries, {
    iterations: MIN_PBKDF2_ITERATIONS,
  });
  const second = await encryptVaultPayload(
    created.key,
    created.envelope.saltB64,
    created.envelope.iterations,
    entries
  );
  assert.notEqual(created.envelope.ivB64, second.ivB64);
  assert.notEqual(created.envelope.ciphertextB64, second.ciphertextB64);
});

test('Secret Store passphrase change re-encrypts entries and invalidates old passphrase', async () => {
  const { entries } = upsertSecretEntry([], {
    name: 'Anthropic Key',
    kind: 'byok-official',
    providerId: 'anthropic',
    value: 'sk-ant-test-value-abcdef',
  });
  const created = await createEncryptedVault('old-passphrase-123', entries, {
    iterations: MIN_PBKDF2_ITERATIONS,
  });
  const rotated = await changeVaultPassphrase(
    created.envelope,
    'old-passphrase-123',
    'new-passphrase-456',
    { iterations: MIN_PBKDF2_ITERATIONS }
  );

  assert.notEqual(rotated.envelope.saltB64, created.envelope.saltB64);
  await assert.rejects(() => unlockEncryptedVault(rotated.envelope, 'old-passphrase-123'));
  const reopened = await unlockEncryptedVault(rotated.envelope, 'new-passphrase-456');
  assert.equal(reopened.payload.entries[0].value, 'sk-ant-test-value-abcdef');
});

test('validateEncryptedVaultEnvelope blocks weak KDF iterations and invalid formats', () => {
  assert.throws(() => validateEncryptedVaultEnvelope({ format: 'other' }), /not a valid/);
  assert.throws(
    () =>
      validateEncryptedVaultEnvelope({
        format: 'aio-studio-secret-vault',
        version: 1,
        kdf: 'PBKDF2-SHA256',
        cipher: 'AES-256-GCM',
        iterations: 1000, // downgrade attempt
        saltB64: Buffer.alloc(16, 1).toString('base64'),
        ivB64: Buffer.alloc(12, 2).toString('base64'),
        ciphertextB64: Buffer.alloc(32, 3).toString('base64'),
        entryCount: 1,
        updatedAt: '2026-12-28T00:00:00.000Z',
      }),
    /safe bounds/
  );
});

test('upsertSecretEntry deduplicates connectable keys and toSecretMetaList hides raw values', () => {
  const first = upsertSecretEntry([], {
    name: 'OpenAI Old',
    kind: 'byok-official',
    providerId: 'openai',
    value: 'sk-old-111122223333',
  });
  const updated = upsertSecretEntry(first.entries, {
    name: 'OpenAI New',
    kind: 'byok-official',
    providerId: 'openai',
    value: 'sk-new-999988887777',
  });
  assert.equal(updated.entries.length, 1);
  assert.equal(updated.entries[0].name, 'OpenAI New');

  assert.equal(maskSecretValue('sk-new-999988887777'), 'sk-••••7777');
  assert.equal(maskSecretValue('short'), '••••••••');

  const metaList = toSecretMetaList(updated.entries);
  assert.equal('value' in metaList[0], false);
  assert.ok(!JSON.stringify(metaList).includes('999988887777'));
});

test('User Settings Backup round-trips preferences, models, and encrypted Secret Store with SHA-256 check', async () => {
  const { entries } = upsertSecretEntry([], {
    name: 'OpenAI Studio Key',
    kind: 'byok-official',
    providerId: 'openai',
    value: 'sk-backup-secret-1234567890',
  });
  const vault = await createEncryptedVault('backup-passphrase-99', entries, {
    iterations: MIN_PBKDF2_ITERATIONS,
  });

  const backup = await buildUserSettingsBackup({
    preferences: {
      ...DEFAULT_STUDIO_PREFERENCES,
      startupView: 'projects',
      libraryViewMode: 'grid',
      defaultNewBpm: 128,
      secretStoreAutoLockMinutes: 30,
    },
    studioSync: {
      ...DEFAULT_STUDIO_SYNC_STATE,
      moodTheme: 'acoustic folk sunset',
      language: 'English',
      apiKey: 'should-be-stripped',
    } as typeof DEFAULT_STUDIO_SYNC_STATE & { apiKey: string },
    activeAiModel: SERVER_GEMINI_SELECTION,
    secretStore: vault.envelope,
    includeSecretStore: true,
    exportedAt: '2026-12-28T18:30:00.000Z',
  });

  const serialized = JSON.stringify(backup);
  assert.equal(backup.includesSecretStore, true);
  assert.ok(!serialized.includes('sk-backup-secret-1234567890'));
  assert.ok(!serialized.includes('should-be-stripped'));
  assert.equal(getSettingsBackupFilename(backup.exportedAt), 'aio-studio-settings-backup-2026-12-28.json');

  const verified = await parseAndVerifySettingsBackup(serialized);
  assert.equal(verified.data.preferences.startupView, 'projects');
  assert.equal(verified.data.preferences.defaultNewBpm, 128);
  assert.equal(verified.data.preferences.secretStoreAutoLockMinutes, 30);
  assert.equal(verified.data.studioSync.moodTheme, 'acoustic folk sunset');
  assert.ok(verified.data.secretStore !== null);

  const unlocked = await unlockEncryptedVault(verified.data.secretStore!, 'backup-passphrase-99');
  assert.equal(unlocked.payload.entries[0].value, 'sk-backup-secret-1234567890');
});

test('User Settings Backup rejects tampered data and weak Secret Store KDF parameters', async () => {
  const backup = await buildUserSettingsBackup({
    preferences: DEFAULT_STUDIO_PREFERENCES,
    studioSync: DEFAULT_STUDIO_SYNC_STATE,
    activeAiModel: SERVER_GEMINI_SELECTION,
    secretStore: null,
  });
  assert.equal(backup.includesSecretStore, false);

  // Tamper a preference without recomputing checksum
  const tampered = structuredClone(backup);
  tampered.data.preferences.defaultNewBpm = 199;
  await assert.rejects(
    () => parseAndVerifySettingsBackup(JSON.stringify(tampered)),
    /integrity check failed/
  );

  // Craft a backup with valid checksum but weak PBKDF2 iteration count inside secretStore
  const weakData = {
    ...backup.data,
    secretStore: {
      format: 'aio-studio-secret-vault' as const,
      version: 1 as const,
      kdf: 'PBKDF2-SHA256' as const,
      cipher: 'AES-256-GCM' as const,
      iterations: 500,
      saltB64: Buffer.alloc(16, 1).toString('base64'),
      ivB64: Buffer.alloc(12, 2).toString('base64'),
      ciphertextB64: Buffer.alloc(32, 3).toString('base64'),
      entryCount: 1,
      updatedAt: '2026-12-28T00:00:00.000Z',
    },
  };
  const weakEnvelope = {
    ...backup,
    includesSecretStore: true,
    data: weakData,
    checksumSha256: await computeSettingsBackupChecksum(weakData),
  };
  await assert.rejects(
    () => parseAndVerifySettingsBackup(JSON.stringify(weakEnvelope)),
    /safe bounds/
  );
});

test('Google Picker helpers classify Drive files and build MIME filters cleanly', () => {
  assert.equal(classifyDriveFileName('vocals.wav', 'audio/wav'), 'audio');
  assert.equal(classifyDriveFileName('beat.mp3', 'application/octet-stream'), 'audio');
  assert.equal(classifyDriveFileName('melody.mid', 'audio/midi'), 'midi');
  assert.equal(classifyDriveFileName('session.aceproj', 'application/octet-stream'), 'project');
  assert.equal(classifyDriveFileName('aio-studio-full-library-2026-12-28.json', 'application/json'), 'project');
  assert.equal(classifyDriveFileName('notes.pdf', 'application/pdf'), 'other');

  assert.match(getPickerMimeTypes('audio'), /audio\/wav/);
  assert.match(getPickerMimeTypes('midi'), /audio\/midi/);
  assert.match(getPickerMimeTypes('projects'), /application\/json/);
});

test('Termux local server defaults to loopback, blocks traversal, and serves SPA & health', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const termuxServerMod = await import('../termux/local-server.mjs');

  const prevPort = process.env.PORT;
  const prevHost = process.env.HOST;
  delete process.env.PORT;
  delete process.env.HOST;
  try {
    const defaults = termuxServerMod.parseCliArgs([]);
    assert.equal(defaults.host, '127.0.0.1');
    assert.equal(defaults.port, 3000);
    const lanArgs = termuxServerMod.parseCliArgs(['--lan', '--port', '4123']);
    assert.equal(lanArgs.host, '0.0.0.0');
    assert.equal(lanArgs.port, 4123);
    assert.equal(termuxServerMod.parsePort('99999', 3000), 3000);
  } finally {
    if (prevPort === undefined) delete process.env.PORT;
    else process.env.PORT = prevPort;
    if (prevHost === undefined) delete process.env.HOST;
    else process.env.HOST = prevHost;
  }

  const tmpDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'aio-termux-test-'));
  try {
    fsMod.writeFileSync(pathMod.join(tmpDir, 'index.html'), '<!doctype html><title>AIO</title>');
    assert.equal(termuxServerMod.resolveStaticFile(tmpDir, '/../../etc/passwd'), null);
    assert.equal(termuxServerMod.resolveStaticFile(tmpDir, '/%2e%2e/secret'), null);
    assert.equal(termuxServerMod.resolveStaticFile(tmpDir, '/a\\b'), null);
    assert.equal(termuxServerMod.resolveStaticFile(tmpDir, '/a\0b'), null);
    assert.equal(
      termuxServerMod.resolveStaticFile(tmpDir, '/index.html'),
      pathMod.join(tmpDir, 'index.html')
    );

    const server = termuxServerMod.createTermuxServer({ distDir: tmpDir });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      const healthRes = await fetch(`${base}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as { ok: boolean; mode: string };
      assert.equal(health.ok, true);
      assert.equal(health.mode, 'termux-static');
      assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');

      const spaRes = await fetch(`${base}/projects/recent`);
      assert.equal(spaRes.status, 200);
      assert.match(await spaRes.text(), /<title>AIO<\/title>/);

      const missingAsset = await fetch(`${base}/assets/missing-123456.js`);
      assert.equal(missingAsset.status, 404);

      const apiProxy = await fetch(`${base}/api/compose`);
      assert.equal(apiProxy.status, 501);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    fsMod.rmSync(tmpDir, { recursive: true, force: true });
  }
});

import {
  formatModalityIoText,
  formatModalityIoVerbose,
  matchesModalitySearch,
  matchesModelFilter,
  summarizeAvailableModalities,
} from '../src/utils/modelModalities.ts';

test('BYOK model normalizer enriches OpenRouter, Gemini, and OpenAI models with input/output formats', () => {
  const openrouterModels = normalizeByokModels('openrouter', {
    data: [
      {
        id: 'anthropic/claude-3.7-sonnet',
        name: 'Claude 3.7 Sonnet',
        architecture: {
          input_modalities: ['text', 'image'],
          output_modalities: ['text'],
        },
        context_length: 200000,
      },
      {
        id: 'black-forest-labs/flux.1-pro',
        architecture: {
          modality: 'text->image',
        },
      },
    ],
  });
  const claude = openrouterModels.find((m) => m.id === 'anthropic/claude-3.7-sonnet');
  const flux = openrouterModels.find((m) => m.id === 'black-forest-labs/flux.1-pro');
  assert.deepEqual(claude?.inputModalities, ['text', 'image']);
  assert.deepEqual(claude?.outputModalities, ['text']);
  assert.deepEqual(flux?.inputModalities, ['text']);
  assert.deepEqual(flux?.outputModalities, ['image']);

  const geminiModels = normalizeByokModels('gemini', {
    models: [
      {
        name: 'models/gemini-2.5-flash',
        displayName: 'Gemini 2.5 Flash',
        supportedGenerationMethods: ['generateContent'],
      },
      {
        name: 'models/gemini-2.5-flash-image',
        displayName: 'Gemini 2.5 Flash Image',
        supportedGenerationMethods: ['generateContent'],
      },
    ],
  });
  assert.deepEqual(
    geminiModels.find((m) => m.id === 'gemini-2.5-flash')?.inputModalities,
    ['text', 'image', 'audio', 'video']
  );
  assert.deepEqual(
    geminiModels.find((m) => m.id === 'gemini-2.5-flash-image')?.outputModalities,
    ['text', 'image']
  );

  const openaiModels = normalizeByokModels('openai', {
    data: [
      { id: 'gpt-4o-mini' },
      { id: 'gpt-4o-audio-preview' },
      { id: 'gpt-3.5-turbo' },
    ],
  });
  assert.deepEqual(openaiModels.find((m) => m.id === 'gpt-4o-mini')?.inputModalities, ['text', 'image']);
  assert.deepEqual(openaiModels.find((m) => m.id === 'gpt-4o-audio-preview')?.outputModalities, ['text', 'audio']);
  assert.deepEqual(openaiModels.find((m) => m.id === 'gpt-3.5-turbo')?.inputModalities, ['text']);
});

test('Studio Sync normalizer and state parser extract and sanitize Ollama, OpenAI-compat, and ACE-Step I/O modalities', () => {
  const ollama = normalizeDiscoveredModels('ollama', {
    models: [
      { name: 'llava:13b', details: { families: ['llama', 'clip'] } },
      { name: 'llama3.2:latest', details: { families: ['llama'] } },
    ],
  });
  assert.deepEqual(ollama[0].inputModalities, ['text', 'image']);
  assert.deepEqual(ollama[0].outputModalities, ['text']);
  assert.deepEqual(ollama[1].inputModalities, ['text']);

  const ace = normalizeDiscoveredModels('acestep-api', {
    data: [{ id: 'acestep-v15-xl-base' }, { id: 'acestep-v15-xl-turbo' }],
  });
  assert.deepEqual(ace[0].inputModalities, ['text', 'audio']);
  assert.deepEqual(ace[0].outputModalities, ['audio']);
  assert.deepEqual(ace[1].inputModalities, ['text']);
  assert.deepEqual(ace[1].outputModalities, ['audio']);

  const parsed = parseStudioSyncState({
    models: [
      {
        id: 'm1',
        name: 'Vision Model',
        modelId: 'custom-vl',
        source: 'local',
        protocol: 'openai-compat',
        capabilities: ['lyrics'],
        inputModalities: ['text', 'vision', 'bogus-modality'],
        outputModalities: ['text', 'invalid'],
      },
    ],
  });
  assert.deepEqual(parsed.models[0].inputModalities, ['text', 'image']);
  assert.deepEqual(parsed.models[0].outputModalities, ['text']);
  assert.equal(formatModalityIoText(['text', 'image'], ['text']), 'Text + Image → Text');
  assert.equal(formatModalityIoVerbose(['text', 'audio'], ['audio']), 'In: Text, Audio · Out: Audio');
  assert.equal(matchesModalitySearch(['text', 'image'], ['text'], 'image'), true);
  assert.equal(matchesModalitySearch(['text'], ['text'], 'video'), false);
});

test('matchesModelFilter supports modality buttons, in/out direction, arrow syntax, and summarizeAvailableModalities', () => {
  const catalog = [
    {
      id: 'openai/gpt-4o',
      name: 'GPT-4o',
      inputModalities: ['text', 'image'] as const,
      outputModalities: ['text'] as const,
    },
    {
      id: 'black-forest-labs/flux.1-pro',
      name: 'FLUX.1 Pro',
      inputModalities: ['text'] as const,
      outputModalities: ['image'] as const,
    },
    {
      id: 'acestep-v15-xl-turbo',
      name: 'ACE-Step 1.5 XL Turbo',
      inputModalities: ['text'] as const,
      outputModalities: ['audio'] as const,
    },
    {
      id: 'google/veo-3',
      name: 'Veo 3',
      inputModalities: ['text', 'image'] as const,
      outputModalities: ['video'] as const,
    },
  ];

  // Image modality with direction filtering
  const anyImage = catalog.filter((m) =>
    matchesModelFilter(m, { modality: 'image', direction: 'any' })
  );
  assert.deepEqual(
    anyImage.map((m) => m.id),
    ['openai/gpt-4o', 'black-forest-labs/flux.1-pro', 'google/veo-3']
  );

  const outImage = catalog.filter((m) =>
    matchesModelFilter(m, { modality: 'image', direction: 'output' })
  );
  assert.deepEqual(outImage.map((m) => m.id), ['black-forest-labs/flux.1-pro']);

  const inImage = catalog.filter((m) =>
    matchesModelFilter(m, { modality: 'image', direction: 'input' })
  );
  assert.deepEqual(inImage.map((m) => m.id), ['openai/gpt-4o', 'google/veo-3']);

  // Arrow query syntax + multi-token AND filtering
  const textToAudio = catalog.filter((m) =>
    matchesModelFilter(m, { query: 'text->audio turbo' })
  );
  assert.deepEqual(textToAudio.map((m) => m.id), ['acestep-v15-xl-turbo']);

  // Prefixed out:video syntax
  const outVideo = catalog.filter((m) => matchesModelFilter(m, { query: 'out:video' }));
  assert.deepEqual(outVideo.map((m) => m.id), ['google/veo-3']);

  // Modality summary counts
  const summary = summarizeAvailableModalities(catalog);
  assert.equal(summary.total, 4);
  assert.equal(summary.counts.text, 4);
  assert.equal(summary.counts.image, 3);
  assert.equal(summary.counts.audio, 1);
  assert.equal(summary.counts.video, 1);
});

test('aiRouter infers capabilities accurately from models and I/O modalities', () => {
  assert.deepEqual(capabilitiesForTask('compose'), ['text', 'structured_output']);
  assert.deepEqual(capabilitiesForTask('lyrics-json'), ['text', 'structured_output']);
  assert.deepEqual(capabilitiesForTask('toolkit', 'critique'), ['text', 'reasoning']);
  assert.deepEqual(capabilitiesForTask('toolkit', 'hooks'), ['text']);
  assert.deepEqual(capabilitiesForTask('style'), ['text']);

  const gpt4oCaps = inferRouterCapabilities('gpt-4o', {
    inputModalities: ['text', 'image'],
    outputModalities: ['text'],
    providerId: 'openai',
  });
  assert.equal(gpt4oCaps.includes('text'), true);
  assert.equal(gpt4oCaps.includes('structured_output'), true);
  assert.equal(gpt4oCaps.includes('vision'), true);
  assert.equal(gpt4oCaps.includes('reasoning'), true);

  // Audio-only TTS and image-gen models must not be picked for text / structured_output
  const ttsCaps = inferRouterCapabilities('tts-1', {
    inputModalities: ['text'],
    outputModalities: ['audio'],
    providerId: 'openai',
  });
  assert.equal(ttsCaps.includes('text'), false);
  assert.equal(ttsCaps.includes('structured_output'), false);
  assert.equal(ttsCaps.includes('text_to_speech'), true);

  const imgCaps = inferRouterCapabilities('dall-e-3', {
    inputModalities: ['text'],
    outputModalities: ['image'],
    providerId: 'openai',
  });
  assert.equal(imgCaps.includes('text'), false);
  assert.equal(imgCaps.includes('image_gen'), true);

  const realtimeCaps = inferRouterCapabilities('gpt-4o-realtime-preview', {
    inputModalities: ['text', 'audio'],
    outputModalities: ['text', 'audio'],
    providerId: 'openai',
  });
  assert.equal(realtimeCaps.includes('text'), false);
});

test('StudioAiRouterEngine auto-routes by capability, fails over on rate-limit, and exposes Auto-Route selection', async () => {
  class MockFlakyAdapter extends BaseProvider {
    private readonly mode: 'fail-429' | 'succeed';
    constructor(
      id: string,
      confidence: 'live_console' | 'official',
      models: ProviderModel[],
      mode: 'fail-429' | 'succeed'
    ) {
      super({
        id,
        name: id,
        base_url: 'https://mock.local',
        auth: 'api_key',
        limit_scope: 'account',
        openai_compatible: true,
        confidence,
        models,
      });
      this.mode = mode;
    }

    async invoke(
      _request: UnifiedRequest,
      model: ProviderModel
    ): Promise<UnifiedResponse<{ text: string }>> {
      if (this.mode === 'fail-429') {
        throw new ProviderError('Rate limited upstream HTTP 429', 429, 5000);
      }
      return {
        servedBy: { provider: this.config.id, model: model.id },
        data: { text: `ok:${this.config.id}:${model.id}` },
      };
    }
  }

  const engine = new StudioAiRouterEngine(
    () => null,
    () => [
      new MockFlakyAdapter(
        'primary-flaky',
        'live_console',
        [{ id: 'gpt-4o', capabilities: ['text', 'structured_output', 'reasoning'] }],
        'fail-429'
      ),
      new MockFlakyAdapter(
        'backup-healthy',
        'official',
        [{ id: 'llama-3.3-70b', capabilities: ['text', 'structured_output'] }],
        'succeed'
      ),
    ]
  );

  // Even when requesting reasoning + text, engine fails over from primary-flaky (429) to backup-healthy
  // and falls back gracefully if no healthy reasoning model remains.
  const res = await engine.routeTask({
    capabilities: ['text', 'structured_output'],
    systemPrompt: 'sys',
    userPrompt: 'usr',
    preferredProvider: 'auto',
    allowFailover: true,
  });

  assert.equal(res.autoRouted, true);
  assert.equal(res.servedBy.provider, 'backup-healthy');
  assert.equal(res.servedBy.model, 'llama-3.3-70b');
  assert.equal(res.text, 'ok:backup-healthy:llama-3.3-70b');

  // Reasoning task when only backup-healthy has no 'reasoning' cap and primary-flaky is quota-exhausted
  const status = engine.getStatus(null);
  assert.equal(status.package, '@alsania-io/ai-router');
  assert.equal(status.providersAvailable.length, 2);

  // Verify Auto-Route selection prepends when serverGeminiConfigured or BYOK connection exists
  const emptySelections = getAvailableModelSelections({
    providers: [],
    connections: [],
    serverGeminiConfigured: false,
  });
  assert.equal(emptySelections.length, 0);

  const serverSelections = getAvailableModelSelections({
    providers: [],
    connections: [],
    serverGeminiConfigured: true,
  });
  assert.equal(serverSelections[0]?.providerId, AUTO_ROUTER_SELECTION.providerId);
  assert.equal(serverSelections[1]?.providerId, SERVER_GEMINI_SELECTION.providerId);
});

test('Music Auto-Route maps audio task capabilities and ranks ACE-Step candidates', () => {
  assert.deepEqual(capabilitiesForMusicTask('text2music'), ['text_to_speech']);
  assert.deepEqual(capabilitiesForMusicTask('cover'), ['text_to_speech', 'speech_to_text']);
  assert.deepEqual(capabilitiesForMusicTask('repaint'), ['text_to_speech', 'speech_to_text']);

  const entries: SyncModelEntry[] = [
    {
      id: 'cloud-base',
      name: 'Cloud Base',
      modelId: 'acestep-v15-xl-base',
      source: 'byok',
      protocol: 'acestep-api',
      endpointUrl: 'https://music-gpu.example.com',
      requiresToken: true,
      capabilities: ['music'],
      inputModalities: ['text', 'audio'],
      outputModalities: ['audio'],
      addedAt: 1000,
    },
    {
      id: 'local-turbo',
      name: 'Local Turbo',
      modelId: 'acestep-v15-xl-turbo',
      source: 'local',
      protocol: 'acestep-api',
      endpointUrl: 'http://127.0.0.1:8001',
      requiresToken: false,
      capabilities: ['music'],
      inputModalities: ['text'],
      outputModalities: ['audio'],
      addedAt: 1000,
    },
    {
      id: 'unauthenticated',
      name: 'Missing Token Cloud',
      modelId: 'acestep-v15-xl-turbo',
      source: 'byok',
      protocol: 'acestep-api',
      endpointUrl: 'https://music-gpu.example.com',
      requiresToken: true,
      capabilities: ['music'],
      inputModalities: ['text'],
      outputModalities: ['audio'],
      addedAt: 1000,
    },
  ];

  const hasToken = (m: SyncModelEntry) => m.id === 'cloud-base';

  const text2musicOrder = rankMusicAutoCandidates(entries, hasToken, false);
  assert.deepEqual(
    text2musicOrder.map((m) => m.id),
    ['local-turbo', 'cloud-base']
  );

  const coverOrder = rankMusicAutoCandidates(entries, hasToken, true);
  assert.deepEqual(
    coverOrder.map((m) => m.id),
    ['cloud-base']
  );
});

test('Role compatibility filtering hides models without the required output modality', () => {
  const textOnly = { id: 'llama-3.3-70b', inputModalities: ['text'] as const, outputModalities: ['text'] as const };
  const audioOnly = { id: 'acestep-v15-xl-turbo', inputModalities: ['text'] as const, outputModalities: ['audio'] as const };
  const omni = { id: 'gpt-4o-audio-preview', inputModalities: ['text', 'audio'] as const, outputModalities: ['text', 'audio'] as const };
  const imageOnly = { id: 'dall-e-3', inputModalities: ['text'] as const, outputModalities: ['image'] as const };
  const videoOnly = { id: 'veo-2.0', inputModalities: ['text'] as const, outputModalities: ['video'] as const };

  assert.equal(isModelCompatibleWithRole(textOnly, 'lyrics'), true);
  assert.equal(isModelCompatibleWithRole(textOnly, 'style'), true);
  assert.equal(isModelCompatibleWithRole(textOnly, 'compose'), true);
  assert.equal(isModelCompatibleWithRole(textOnly, 'music'), false);

  assert.equal(isModelCompatibleWithRole(audioOnly, 'music'), true);
  assert.equal(isModelCompatibleWithRole(audioOnly, 'lyrics'), false);
  assert.equal(isModelCompatibleWithRole(audioOnly, 'style'), false);
  assert.equal(isModelCompatibleWithRole(audioOnly, 'compose'), false);

  assert.equal(isModelCompatibleWithRole(omni, 'lyrics'), true);
  assert.equal(isModelCompatibleWithRole(omni, 'music'), true);

  for (const role of ['lyrics', 'style', 'compose', 'music'] as const) {
    assert.equal(isModelCompatibleWithRole(imageOnly, role), false);
    assert.equal(isModelCompatibleWithRole(videoOnly, role), false);
  }

  assert.deepEqual(getCompatibleRoles(textOnly), ['lyrics', 'style']);
  assert.deepEqual(getCompatibleRoles(audioOnly), ['music']);
  assert.deepEqual(getCompatibleRoles(omni), ['lyrics', 'style', 'music']);
  assert.deepEqual(getCompatibleRoles(imageOnly), []);

  // Even if an incompatible capability tag was mistakenly stored, getModelsForRole filters it out
  const roster: SyncModelEntry[] = [
    {
      id: 'm-text-mistagged',
      name: 'Llama mistagged as music',
      modelId: 'llama-3.3-70b',
      source: 'local',
      protocol: 'ollama',
      capabilities: ['lyrics', 'style', 'music'],
      inputModalities: ['text'],
      outputModalities: ['text'],
      addedAt: 1000,
    },
    {
      id: 'm-audio-mistagged',
      name: 'ACE-Step mistagged as lyrics',
      modelId: 'acestep-v15-xl-turbo',
      source: 'local',
      protocol: 'acestep-api',
      endpointUrl: 'http://127.0.0.1:8001',
      capabilities: ['lyrics', 'style', 'music'],
      inputModalities: ['text'],
      outputModalities: ['audio'],
      addedAt: 1000,
    },
    {
      id: 'm-omni',
      name: 'Omni',
      modelId: 'gpt-4o-audio-preview',
      source: 'byok',
      protocol: 'byok-proxy',
      capabilities: ['lyrics', 'style', 'music'],
      inputModalities: ['text', 'audio'],
      outputModalities: ['text', 'audio'],
      addedAt: 1000,
    },
    {
      id: 'm-text-acestep-protocol',
      name: 'Text output on acestep protocol',
      modelId: 'custom-text-model',
      source: 'local',
      protocol: 'acestep-api',
      endpointUrl: 'http://127.0.0.1:8002',
      capabilities: ['music'],
      inputModalities: ['text'],
      outputModalities: ['text'],
      addedAt: 1000,
    },
  ];

  assert.deepEqual(
    getModelsForRole(roster, 'music').map((m) => m.id),
    ['m-audio-mistagged', 'm-omni']
  );
  assert.deepEqual(
    getModelsForRole(roster, 'lyrics').map((m) => m.id),
    ['m-text-mistagged', 'm-omni']
  );
  assert.deepEqual(
    getModelsForRole(roster, 'style').map((m) => m.id),
    ['m-text-mistagged', 'm-omni']
  );
  assert.deepEqual(
    rankMusicAutoCandidates(roster, () => true, false).map((m) => m.id),
    ['m-audio-mistagged']
  );

  // Vault selections for compose/lyrics hide non-text-output models and omit Auto-Route when none are compatible
  const mediaOnlyVault = {
    providers: [
      {
        id: 'openai' as const,
        name: 'OpenAI',
        protocol: 'openai' as const,
        baseUrl: 'https://api.openai.com/v1',
        docsUrl: 'https://platform.openai.com',
        keyHint: 'sk-...',
        description: 'OpenAI',
      },
    ],
    connections: [
      {
        providerId: 'openai' as const,
        keyPreview: 'sk-***',
        modelCount: 2,
        connectedAt: 1000,
        models: [
          {
            id: 'dall-e-3',
            name: 'DALL-E 3',
            providerId: 'openai' as const,
            inputModalities: ['text'] as ('text')[],
            outputModalities: ['image'] as ('image')[],
          },
          {
            id: 'tts-1',
            name: 'TTS 1',
            providerId: 'openai' as const,
            inputModalities: ['text'] as ('text')[],
            outputModalities: ['audio'] as ('audio')[],
          },
        ],
      },
    ],
    serverGeminiConfigured: false,
  };
  assert.deepEqual(getAvailableModelSelections(mediaOnlyVault, 'compose'), []);
  assert.deepEqual(getAvailableModelSelections(mediaOnlyVault, 'lyrics'), []);
  assert.deepEqual(
    getAvailableModelSelections(mediaOnlyVault, 'music').map((s) => s.modelId),
    ['tts-1']
  );

  const mixedVault = {
    ...mediaOnlyVault,
    connections: [
      {
        ...mediaOnlyVault.connections[0],
        modelCount: 3,
        models: [
          ...mediaOnlyVault.connections[0].models,
          {
            id: 'gpt-4o',
            name: 'GPT-4o',
            providerId: 'openai' as const,
            inputModalities: ['text', 'image'] as ('text' | 'image')[],
            outputModalities: ['text'] as ('text')[],
          },
        ],
      },
    ],
  };
  assert.deepEqual(
    getAvailableModelSelections(mixedVault, 'compose').map((s) => s.modelId),
    ['auto', 'gpt-4o']
  );
  assert.deepEqual(
    getAvailableModelSelections(mixedVault, 'lyrics').map((s) => s.modelId),
    ['auto', 'gpt-4o']
  );
});

test('Role skills resolve defaults across lyrics, sub-skills, style, and compose', () => {
  assert.equal(getRoleSkillBasePrompt('lyrics'), DEFAULT_ROLE_PROMPTS.lyrics);
  assert.equal(
    getRoleSkillBasePrompt('lyrics', undefined, 'syllables'),
    DEFAULT_ROLE_PROMPTS.lyricsSyllables
  );
  for (const task of TOOLKIT_SKILL_ORDER) {
    assert.equal(
      getRoleSkillBasePrompt('lyrics', undefined, task),
      DEFAULT_ROLE_PROMPTS.lyricsToolkit[task]
    );
  }
  assert.equal(getRoleSkillBasePrompt('style'), DEFAULT_ROLE_PROMPTS.style);
  assert.equal(getRoleSkillBasePrompt('compose'), DEFAULT_ROLE_PROMPTS.compose);
});

test('Role skills combine active role skill with per-model overrides', () => {
  const combinedDefault = resolveRoleSystemPrompt('lyrics', {
    modelOverride: 'Write in nocturnal cyberpunk imagery.',
  });
  assert.ok(combinedDefault.startsWith(DEFAULT_ROLE_PROMPTS.lyrics));
  assert.ok(combinedDefault.includes('Additional model instructions:\nWrite in nocturnal cyberpunk imagery.'));

  const customSkill = 'Always write concise four-bar verses with internal rhymes.';
  const combinedCustom = resolveRoleSystemPrompt('lyrics', {
    overrides: { lyrics: customSkill },
    modelOverride: 'Favor minor-key melancholy.',
  });
  assert.equal(
    combinedCustom,
    `${customSkill}\n\nAdditional model instructions:\nFavor minor-key melancholy.`
  );

  const directOverride = resolveRoleSystemPrompt('style', {
    overrides: { style: 'Saved style skill' },
    customSkillText: 'Direct call skill',
    modelOverride: 'Keep it under 220 characters.',
  });
  assert.equal(
    directOverride,
    'Direct call skill\n\nAdditional model instructions:\nKeep it under 220 characters.'
  );

  assert.equal(resolveRoleSystemPrompt('compose', { modelOverride: '   ' }), DEFAULT_ROLE_PROMPTS.compose);
});

test('Role skill customization detectors accurately track overrides', () => {
  assert.equal(isRoleSkillCustomized('lyrics'), false);
  assert.equal(hasAnyLyricSkillCustomization(), false);

  const tkOnly = { lyricsToolkit: { hooks: 'Punchier 2-line hooks.' } };
  assert.equal(isRoleSkillCustomized('lyrics', tkOnly, 'default'), false);
  assert.equal(isRoleSkillCustomized('lyrics', tkOnly, 'hooks'), true);
  assert.equal(isRoleSkillCustomized('lyrics', tkOnly, 'rhymes'), false);
  assert.equal(hasAnyLyricSkillCustomization(tkOnly), true);

  assert.equal(isRoleSkillCustomized('music', { music: { includeTempoKeyHints: true } }), false);
  assert.equal(isRoleSkillCustomized('music', { music: { includeTempoKeyHints: false } }), true);
  assert.equal(isRoleSkillCustomized('music', { music: { inferenceSteps: 16 } }), true);
  assert.equal(isRoleSkillCustomized('style', { style: 'Analog warmth only.' }), true);
  assert.equal(isRoleSkillCustomized('compose', { compose: 'Focus on pentatonic hooks.' }), true);
});

test('sanitizeRoleSkills trims blanks, caps strings, clamps numbers, and drops unknown keys', () => {
  assert.equal(sanitizeRoleSkills(null), undefined);
  assert.equal(sanitizeRoleSkills({ lyrics: '   ', style: '', unknown: 'ignored' }), undefined);

  const sanitized = sanitizeRoleSkills({
    lyrics: `  ${'a'.repeat(MAX_ROLE_SKILL_CHARS + 50)}  `,
    lyricsSyllables: '  Keep syllable splits crisp.  ',
    lyricsToolkit: {
      hooks: '  Hook specialist  ',
      wordplay: '   ',
      bogusTask: 'should not persist',
    },
    style: 'Warm tape synthwave',
    compose: '',
    extraKey: 'dropped',
    music: {
      captionGuidance: `  ${'g'.repeat(MAX_MUSIC_GUIDANCE_CHARS + 40)}  `,
      maxCaptionChars: 50,
      inferenceSteps: 999,
      guidanceScale: 0.1,
      shift: 12,
      includeTempoKeyHints: false,
      unknownMusic: 123,
    },
  });

  assert.ok(sanitized);
  assert.equal(sanitized.lyrics?.length, MAX_ROLE_SKILL_CHARS);
  assert.equal(sanitized.lyricsSyllables, 'Keep syllable splits crisp.');
  assert.deepEqual(sanitized.lyricsToolkit, { hooks: 'Hook specialist' });
  assert.equal(sanitized.style, 'Warm tape synthwave');
  assert.equal(sanitized.compose, undefined);
  assert.equal('extraKey' in sanitized, false);
  assert.equal(sanitized.music?.captionGuidance?.length, MAX_MUSIC_GUIDANCE_CHARS);
  assert.equal(sanitized.music?.maxCaptionChars, 120);
  assert.equal(sanitized.music?.inferenceSteps, 120);
  assert.equal(sanitized.music?.guidanceScale, 1);
  assert.equal(sanitized.music?.shift, 8);
  assert.equal(sanitized.music?.includeTempoKeyHints, false);
  assert.equal('unknownMusic' in (sanitized.music ?? {}), false);
});

test('buildMusicConditioning formats captions, handles instrumental, and honors precedence', () => {
  const basic = buildMusicConditioning(
    {
      prompt: '  "Dreamy   analog synthpop with lush reverb"  ',
      lyrics: '[Verse]\nNeon rain',
      instrumental: false,
      bpm: 118,
      keySignature: 'F# minor',
      language: 'English',
      durationSeconds: 90,
    },
    {
      music: {
        captionGuidance: 'Wide stereo mix, crisp drums',
        maxCaptionChars: 120,
        inferenceSteps: 24,
        guidanceScale: 3.5,
        shift: 2.5,
        includeTempoKeyHints: true,
      },
    }
  );
  assert.ok(!basic.caption.startsWith('"'));
  assert.ok(!basic.caption.includes('   '));
  assert.ok(basic.caption.includes('Wide stereo mix, crisp drums'));
  assert.ok(basic.caption.includes('118 BPM'));
  assert.ok(basic.caption.includes('F# minor'));
  assert.ok(basic.caption.length <= 120);
  assert.equal(basic.lyrics, '[Verse]\nNeon rain');
  assert.equal(basic.vocalLanguage, 'en');
  assert.equal(basic.inferenceSteps, 24);
  assert.equal(basic.guidanceScale, 3.5);
  assert.equal(basic.shift, 2.5);
  assert.equal(basic.seed, -1);

  const noDuplicate = buildMusicConditioning(
    {
      prompt: 'Crisp funk groove at 112 BPM in E minor. Warm analog bass',
      lyrics: 'Should be replaced',
      instrumental: true,
      bpm: 112,
      keySignature: 'E minor',
      language: 'Spanish',
      durationSeconds: 60,
      modelSettings: { inferenceSteps: 12, seed: 42 },
    },
    {
      music: {
        captionGuidance: 'Warm analog bass',
        inferenceSteps: 28,
        guidanceScale: 4.0,
        shift: 2.0,
        includeTempoKeyHints: true,
      },
    }
  );
  assert.equal(noDuplicate.caption.match(/Warm analog bass/gi)?.length, 1);
  assert.equal(noDuplicate.caption.match(/112 BPM/gi)?.length, 1);
  assert.equal(noDuplicate.caption.match(/E minor/gi)?.length, 1);
  assert.equal(noDuplicate.lyrics, '[Instrumental]');
  assert.equal(noDuplicate.vocalLanguage, 'sp');
  assert.equal(noDuplicate.inferenceSteps, 12);
  assert.equal(noDuplicate.guidanceScale, 4.0);
  assert.equal(noDuplicate.shift, 2.0);
  assert.equal(noDuplicate.seed, 42);

  const trimmed = buildMusicConditioning(
    {
      prompt:
        'Atmospheric cinematic downtempo ambient score featuring warm cello swells, shimmering tape delays, dusty brushed percussion, subtle modular arpeggios, intimate room acoustics, and slow dynamic build',
      lyrics: '',
      instrumental: true,
      bpm: 72,
      keySignature: 'D minor',
      language: 'English',
      durationSeconds: 45,
    },
    { music: { maxCaptionChars: 120, includeTempoKeyHints: false } }
  );
  assert.ok(trimmed.caption.length <= 120);
  assert.ok(!trimmed.caption.includes('72 BPM'));
  assert.ok(!/[,;:\-–\s]$/.test(trimmed.caption));

  const defaults = buildMusicConditioning({
    prompt: 'Clean acoustic ballad',
    lyrics: 'Hello world',
    instrumental: false,
    bpm: 88,
    keySignature: 'G major',
    language: 'English',
    durationSeconds: 60,
  });
  assert.equal(defaults.inferenceSteps, DEFAULT_MUSIC_SKILL_CONFIG.inferenceSteps);
  assert.equal(defaults.guidanceScale, DEFAULT_MUSIC_SKILL_CONFIG.guidanceScale);
  assert.equal(defaults.shift, DEFAULT_MUSIC_SKILL_CONFIG.shift);
});

test('parseStudioSyncState preserves sanitized roleSkills and drops invalid overrides', () => {
  const parsed = parseStudioSyncState({
    ...DEFAULT_STUDIO_SYNC_STATE,
    roleSkills: {
      lyrics: '  Story-driven songwriting.  ',
      music: { inferenceSteps: 20, guidanceScale: 3.0, captionGuidance: 'Clean master' },
      style: '   ',
    },
  });
  assert.deepEqual(parsed.roleSkills, {
    lyrics: 'Story-driven songwriting.',
    music: { inferenceSteps: 20, guidanceScale: 3.0, captionGuidance: 'Clean master' },
  });

  const empty = parseStudioSyncState({
    ...DEFAULT_STUDIO_SYNC_STATE,
    roleSkills: { lyrics: '   ', music: {} },
  });
  assert.equal(empty.roleSkills, undefined);
});

test('Zero-terminal Electron tray app, Capacitor mobile wrapper, and desktop launchers enforce safe defaults', () => {
  const electronMain = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf8');
  const electronPreload = fs.readFileSync(path.resolve('electron/preload.cjs'), 'utf8');
  assert.ok(electronMain.includes('contextIsolation: true'));
  assert.ok(electronMain.includes('nodeIntegration: false'));
  assert.ok(electronMain.includes('sandbox: true'));
  assert.ok(electronMain.includes('shell: false'));
  assert.ok(electronMain.includes("const HOST = '127.0.0.1'"));
  assert.ok(electronMain.includes('ELECTRON_RUN_AS_NODE'));
  assert.ok(electronMain.includes('new Tray('));
  assert.ok(electronMain.includes('setWindowOpenHandler'));
  assert.ok(electronPreload.includes("contextBridge.exposeInMainWorld('aioDesktop'"));

  const capConfig = JSON.parse(fs.readFileSync(path.resolve('capacitor.config.json'), 'utf8')) as {
    appId: string;
    webDir: string;
    server?: { androidScheme?: string; iosScheme?: string; cleartext?: boolean };
  };
  assert.equal(capConfig.webDir, 'dist');
  assert.equal(capConfig.server?.androidScheme, 'https');
  assert.equal(capConfig.server?.iosScheme, 'https');
  assert.equal(capConfig.server?.cleartext, false);

  for (const rel of [
    'launchers/start-aio-studio.sh',
    'launchers/stop-aio-studio.sh',
    'launchers/install-launchers.sh',
    'launchers/Start-AIO-Studio.command',
    'launchers/Stop-AIO-Studio.command',
    'launchers/Start-AIO-Studio.bat',
    'launchers/Stop-AIO-Studio.bat',
    'electron/electron-builder.yml',
    'electron/package.json',
    'mobile/package.json',
    'mobile/sync-mobile.sh',
  ]) {
    assert.ok(fs.existsSync(path.resolve(rel)), `Missing expected file: ${rel}`);
  }
});

test('First-time tutorial defaults and Settings Help & Guide search cover all studio domains', () => {
  assert.equal(DEFAULT_STUDIO_PREFERENCES.tutorialDismissed, false);
  assert.ok(TUTORIAL_STEPS.length >= 4);
  assert.ok(KEYBOARD_SHORTCUTS.some((s) => s.keys === 'Space'));

  const all = searchGuideTopics(GUIDE_TOPICS, '', 'all');
  assert.equal(all.length, GUIDE_TOPICS.length);

  const melismaMatches = searchGuideTopics(GUIDE_TOPICS, 'melisma', 'all');
  assert.ok(melismaMatches.some((t) => t.id === 'piano-roll-lyrics'));

  const localServerMatches = searchGuideTopics(GUIDE_TOPICS, 'ollama cors', 'ai-skills');
  assert.ok(localServerMatches.some((t) => t.id === 'local-models'));

  const packagingMatches = searchGuideTopics(GUIDE_TOPICS, 'electron capacitor', 'desktop-mobile');
  assert.ok(packagingMatches.some((t) => t.id === 'desktop-mobile-packaging'));

  const securityMatches = searchGuideTopics(GUIDE_TOPICS, 'aes passphrase', 'security-data');
  assert.ok(securityMatches.some((t) => t.id === 'secret-store'));

  const noMatches = searchGuideTopics(GUIDE_TOPICS, 'nonexistent-xyz-term', 'all');
  assert.equal(noMatches.length, 0);
});


