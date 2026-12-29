import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  ACEMUSIC_PROVIDERS,
  ACE_STEP_XL_MODELS,
  AceStepAudioFormat,
  AceStepTaskType,
  buildAceStepPayload,
  createAceMusicSession,
  deleteAceMusicSession,
  extractBearerToken,
  fetchUpstreamModels,
  isAllowedAudioUrl,
  normalizeTaskResult,
  resolveActiveCredentials,
  resolveProvider,
} from './server/acemusic.js';
import {
  BYOK_PROVIDERS,
  deleteByokKeyEntry,
  extractJsonFromText,
  fetchByokModels,
  generateWithByok,
  getByokKeyEntry,
  getByokVault,
  isByokProviderId,
  serializeVaultStatus,
  setByokKeyEntry,
} from './server/byok.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const MODEL_NAME = 'gemini-helium';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    runtime: 'node-express',
  });
});

interface ComposeRequest {
  prompt?: string;
  keySignature?: string;
  bpm?: number;
  bars?: number;
  voiceStyle?: string;
  providerId?: string;
  modelId?: string;
}

const COMPOSE_SYSTEM_INSTRUCTION =
  'You are a precision melody and lyric composer for a singing synthesizer DAW. Generate musically coherent, singable phrases with natural syllable splits (one syllable per note, use "-" for sustained melisma notes), matching chord symbols, and expressive vibrato/breath hints. Keep all MIDI pitches within comfortable vocal range (53 to 79). Ensure note startBeat + durationBeats never exceeds totalBeats and notes do not overlap. Respond ONLY with a valid JSON object matching: {"title":"2-4 word title","chords":[{"symbol":"Am7","startBeat":0,"durationBeats":4}],"notes":[{"pitch":64,"startBeat":0,"durationBeats":1,"lyric":"sil","velocity":0.8,"vibratoDepth":0.25,"breathBefore":false}]}.';

app.post('/api/compose', async (req, res) => {
  const body = (req.body || {}) as ComposeRequest;
  const prompt = String(body.prompt || '').trim();
  const keySignature = String(body.keySignature || 'C minor').slice(0, 32);
  const bpm = Math.min(200, Math.max(50, Number(body.bpm) || 104));
  const bars = Math.min(8, Math.max(2, Number(body.bars) || 4));
  const voiceStyle = String(body.voiceStyle || 'pop lead').slice(0, 48);

  if (!prompt) {
    res.status(400).json({ error: 'Please enter a short musical mood, theme, or lyric prompt.' });
    return;
  }

  const totalBeats = bars * 4;
  const userPrompt = `Compose a ${bars}-bar (${totalBeats} beats) ${voiceStyle} vocal melody in ${keySignature} at ${bpm} BPM inspired by: "${prompt}". Return strictly JSON matching the requested schema.`;

  const wantsByok = Boolean(body.providerId && body.providerId !== 'server-gemini');

  try {
    let parsed: { title?: unknown; chords?: unknown; notes?: unknown };

    if (wantsByok) {
      if (!isByokProviderId(body.providerId)) {
        res.status(400).json({ error: 'Unsupported AI provider.' });
        return;
      }
      const modelId = String(body.modelId || '').trim();
      if (!modelId) {
        res.status(400).json({ error: 'Please select a model for the chosen provider.' });
        return;
      }
      const sessionId = extractBearerToken(req.headers.authorization);
      const entry = getByokKeyEntry(sessionId, body.providerId);
      if (!entry) {
        res.status(401).json({
          error: `No active API key connected for ${BYOK_PROVIDERS[body.providerId].name}. Add it in Settings → API Keys.`,
        });
        return;
      }
      const raw = await generateWithByok({
        providerId: body.providerId,
        apiKey: entry.apiKey,
        modelId,
        systemPrompt: COMPOSE_SYSTEM_INSTRUCTION,
        userPrompt,
      });
      parsed = extractJsonFromText(raw) as { title?: unknown; chords?: unknown; notes?: unknown };
    } else {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets, or connect your own key in Settings → API Keys.',
        });
        return;
      }

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: COMPOSE_SYSTEM_INSTRUCTION,
        input: userPrompt,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short 2-4 word clip title.' },
              chords: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    symbol: { type: 'string', description: 'Chord symbol e.g. Am7, Fmaj7, C, G7.' },
                    startBeat: { type: 'number' },
                    durationBeats: { type: 'number' },
                  },
                  required: ['symbol', 'startBeat', 'durationBeats'],
                },
              },
              notes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    pitch: { type: 'integer', description: 'MIDI note number between 53 and 79.' },
                    startBeat: { type: 'number', description: 'Beat offset starting at 0.' },
                    durationBeats: { type: 'number', description: 'Duration in beats (0.25 to 4).' },
                    lyric: { type: 'string', description: 'Single singable syllable or "-" for melisma.' },
                    velocity: { type: 'number', description: '0.45 to 1.0' },
                    vibratoDepth: { type: 'number', description: '0.0 to 0.8' },
                    breathBefore: { type: 'boolean' },
                  },
                  required: ['pitch', 'startBeat', 'durationBeats', 'lyric'],
                },
              },
            },
            required: ['title', 'chords', 'notes'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty response received from composition model.' });
        return;
      }
      parsed = JSON.parse(raw) as { title?: unknown; chords?: unknown; notes?: unknown };
    }

    if (!Array.isArray(parsed.notes) || parsed.notes.length === 0) {
      res.status(502).json({ error: 'Composition did not return playable notes.' });
      return;
    }

    res.json({
      title: String(parsed.title || 'AI Phrase').slice(0, 40),
      chords: Array.isArray(parsed.chords) ? parsed.chords.slice(0, 32) : [],
      notes: parsed.notes.slice(0, 128),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Composition request failed.';
    res.status(500).json({ error: message });
  }
});

interface LyricsRequest {
  theme?: string;
  syllableCount?: number;
  language?: string;
  providerId?: string;
  modelId?: string;
}

const LYRICS_SYSTEM_INSTRUCTION =
  'Write singable, poetic song lyrics split cleanly into individual syllables separated by spaces. Return ONLY a valid JSON object matching: {"fullLine":"readable lyric line","syllables":["syl","la","ble"]}.';

app.post('/api/lyrics', async (req, res) => {
  const body = (req.body || {}) as LyricsRequest;
  const theme = String(body.theme || 'night sky and quiet resilience').trim().slice(0, 200);
  const syllableCount = Math.min(64, Math.max(4, Number(body.syllableCount) || 12));
  const language = String(body.language || 'English').slice(0, 32);
  const userPrompt = `Write ${language} lyrics about "${theme}" split into EXACTLY ${syllableCount} singable syllables.`;
  const wantsByok = Boolean(body.providerId && body.providerId !== 'server-gemini');

  try {
    let parsed: { fullLine?: unknown; syllables?: unknown };

    if (wantsByok) {
      if (!isByokProviderId(body.providerId)) {
        res.status(400).json({ error: 'Unsupported AI provider.' });
        return;
      }
      const modelId = String(body.modelId || '').trim();
      if (!modelId) {
        res.status(400).json({ error: 'Please select a model for the chosen provider.' });
        return;
      }
      const sessionId = extractBearerToken(req.headers.authorization);
      const entry = getByokKeyEntry(sessionId, body.providerId);
      if (!entry) {
        res.status(401).json({
          error: `No active API key connected for ${BYOK_PROVIDERS[body.providerId].name}. Add it in Settings → API Keys.`,
        });
        return;
      }
      const raw = await generateWithByok({
        providerId: body.providerId,
        apiKey: entry.apiKey,
        modelId,
        systemPrompt: LYRICS_SYSTEM_INSTRUCTION,
        userPrompt,
      });
      parsed = extractJsonFromText(raw) as { fullLine?: unknown; syllables?: unknown };
    } else {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets, or connect your own key in Settings → API Keys.',
        });
        return;
      }

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: LYRICS_SYSTEM_INSTRUCTION,
        input: userPrompt,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              fullLine: { type: 'string' },
              syllables: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['fullLine', 'syllables'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty response received from lyric model.' });
        return;
      }
      parsed = JSON.parse(raw) as { fullLine?: unknown; syllables?: unknown };
    }

    res.json({
      fullLine: String(parsed.fullLine || '').slice(0, 400),
      syllables: Array.isArray(parsed.syllables) ? parsed.syllables.map((s) => String(s).slice(0, 24)).slice(0, 128) : [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Lyric generation failed.';
    res.status(500).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Studio Sync Text Generation (Style Prompts & Full Lyrics via Server/BYOK)
// ---------------------------------------------------------------------------

app.post('/api/studio-sync/text', async (req, res) => {
  const body = (req.body || {}) as {
    mode?: unknown;
    task?: unknown;
    prompt?: unknown;
    targetText?: unknown;
    styleContext?: unknown;
    keySignature?: unknown;
    bpm?: unknown;
    durationSeconds?: unknown;
    language?: unknown;
    providerId?: unknown;
    modelId?: unknown;
  };

  const mode =
    body.mode === 'style'
      ? 'style'
      : body.mode === 'lyrics'
        ? 'lyrics'
        : body.mode === 'toolkit'
          ? 'toolkit'
          : null;
  if (!mode) {
    res.status(400).json({ error: 'Invalid mode. Expected "lyrics", "style", or "toolkit".' });
    return;
  }

  const prompt = String(body.prompt || '').trim().slice(0, 1200);
  const targetText = String(body.targetText || '').trim().slice(0, 6000);
  if (!prompt && !targetText) {
    res.status(400).json({ error: 'Enter a song theme, mood, or lyric text first.' });
    return;
  }

  const keySignature = String(body.keySignature || 'C minor').slice(0, 32);
  const bpm = Math.min(220, Math.max(40, Number(body.bpm) || 104));
  const durationSeconds = Math.min(240, Math.max(15, Number(body.durationSeconds) || 60));
  const language = String(body.language || 'English').slice(0, 32);
  const styleContext = String(body.styleContext || '').trim().slice(0, 600);
  const task = String(body.task || 'polish').trim().slice(0, 40);

  const toolkitPrompts: Record<string, { sys: string; user: string }> = {
    hooks: {
      sys: 'You are a hit songwriter specializing in unforgettable hooks and choruses. Generate 4 distinct, singable hook variations (2-4 lines each) separated by blank lines with a short label like "Hook 1 — Anthemic:". Match the tempo and key energy. No preamble.',
      user: `Write 4 catchy ${language} hook/chorus variations at ${bpm} BPM in ${keySignature}. Theme/mood: ${prompt || 'elevate the lyrics'}.${styleContext ? ` Style: ${styleContext}.` : ''}${targetText ? `\n\nCurrent lyrics context:\n${targetText}` : ''}`,
    },
    wordplay: {
      sys: 'You are a lyricist renowned for sharp wordplay, double entendres, vivid metaphors, internal rhymes, and sensory imagery. Give 6-8 punchy wordplay lines or clever flips tailored to the song context, each briefly tagged with the device used (e.g. [Metaphor], [Internal Rhyme], [Double Entendre], [Alliteration]). No preamble.',
      user: `Generate creative ${language} wordplay ideas for a track at ${bpm} BPM in ${keySignature}. Focus/word/direction: ${prompt || 'fresh imagery and clever flips'}.${targetText ? `\n\nCurrent lyrics:\n${targetText}` : ''}`,
    },
    rhymes: {
      sys: 'You are a songwriting rhyming coach. Provide contextual rhyme sets grouped under "Perfect Rhymes:", "Slant / Assonance:", "Multisyllabic / Mosaic:", and "Internal Rhyme Pairs:". Tailor every suggestion to fit the song mood and meaning. Output clean concise lists with no preamble.',
      user: `Find context-aware ${language} rhymes for: "${prompt}".${styleContext ? ` Style: ${styleContext}.` : ''}${targetText ? `\n\nSong context:\n${targetText}` : ''}`,
    },
    polish: {
      sys: 'You are a professional lyric doctor and producer. Rewrite and elevate the provided lyrics so they are sharper, more vivid, cliché-free, tighter in meter, and effortless to sing at the target BPM. Preserve section tags like [Verse], [Chorus], [Bridge]. Output ONLY the polished lyrics with no preamble.',
      user: `Polish these ${language} lyrics for a ${bpm} BPM song in ${keySignature}. Direction: ${prompt || 'tighten rhythm, cut clichés, strengthen rhymes and emotional imagery'}.\n\nLyrics:\n${targetText || prompt}`,
    },
    critique: {
      sys: 'You are a candid A&R songwriter giving structured, actionable lyric feedback. Cover: Hook Strength, Rhyme Craft, Flow & Cadence at BPM, Imagery & Clichés, and 3 Specific Line Upgrades. Keep it concise, specific, and encouraging.',
      user: `Critique these ${language} lyrics for a ${bpm} BPM song in ${keySignature}.${styleContext ? ` Style: ${styleContext}.` : ''}\n\nLyrics:\n${targetText || prompt}`,
    },
    section: {
      sys: 'You are a professional songwriter. Write ONE cohesive song section with its bracketed header (e.g. [Pre-Chorus], [Bridge], [Verse 2], [Outro]) that fits seamlessly with the existing lyrics, meter, and tempo. Output ONLY the section lyrics with no preamble.',
      user: `Write the requested ${language} song section at ${bpm} BPM in ${keySignature}. Request: ${prompt}.${styleContext ? ` Style: ${styleContext}.` : ''}${targetText ? `\n\nExisting lyrics to match:\n${targetText}` : ''}`,
    },
  };

  const selectedToolkit = toolkitPrompts[task] || toolkitPrompts.polish;

  const systemPrompt =
    mode === 'style'
      ? 'You are a music producer writing concise, vivid style/arrangement prompts for AI music synthesis engines. Describe genre, vocal timbre, instrumentation, groove, mix character, and energy arc in 1-2 sentences (under 360 characters). Output ONLY the plain style prompt text with no quotes or preamble.'
      : mode === 'toolkit'
        ? selectedToolkit.sys
        : 'You are a professional songwriter writing singable, rhythmic lyrics ready for vocal synthesis and AI music generation. Use clean section headers like [Verse], [Chorus], and [Bridge] with concise lines that match the tempo and mood. Output ONLY the lyrics with no preamble.';

  const userPrompt =
    mode === 'style'
      ? `Write a style prompt for a ${durationSeconds}-second song in ${keySignature} at ${bpm} BPM (${language} vocal). Theme/mood: ${prompt}.`
      : mode === 'toolkit'
        ? selectedToolkit.user
        : `Write ${language} song lyrics for a ${durationSeconds}-second track in ${keySignature} at ${bpm} BPM. Theme: ${prompt}.${styleContext ? ` Musical style: ${styleContext}.` : ''}`;

  const wantsByok = Boolean(body.providerId && body.providerId !== 'server-gemini');

  try {
    let text = '';
    if (wantsByok) {
      if (!isByokProviderId(body.providerId)) {
        res.status(400).json({ error: 'Unsupported AI provider.' });
        return;
      }
      const modelId = String(body.modelId || '').trim();
      if (!modelId) {
        res.status(400).json({ error: 'Please select a model for the chosen provider.' });
        return;
      }
      const sessionId = extractBearerToken(req.headers.authorization);
      const entry = getByokKeyEntry(sessionId, body.providerId);
      if (!entry) {
        res.status(401).json({
          error: `No active API key connected for ${BYOK_PROVIDERS[body.providerId].name}. Add it in Settings → API Keys.`,
        });
        return;
      }
      text = await generateWithByok({
        providerId: body.providerId,
        apiKey: entry.apiKey,
        modelId,
        systemPrompt,
        userPrompt,
      });
    } else {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Connect a BYOK key in Settings or add a local model.',
        });
        return;
      }
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: systemPrompt,
        input: userPrompt,
        generation_config: { thinking_level: 'low' },
      });
      text = interaction.output_text?.trim() || '';
    }

    if (!text) {
      res.status(502).json({ error: 'Model returned an empty response.' });
      return;
    }

    res.json({ text: text.trim().slice(0, mode === 'style' ? 1200 : 6000) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Studio Sync generation failed.';
    res.status(500).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// BYOK (Bring Your Own Key) Multi-Provider Settings & Model Discovery Routes
// ---------------------------------------------------------------------------

app.get('/api/byok/status', (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  res.json(serializeVaultStatus(sessionId));
});

app.post('/api/byok/connect', async (req, res) => {
  const body = (req.body || {}) as { providerId?: unknown; apiKey?: unknown };
  if (!isByokProviderId(body.providerId)) {
    res.status(400).json({ error: 'Unsupported provider selected.' });
    return;
  }
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!apiKey || apiKey.length < 8 || apiKey.length > 512 || /[\r\n]/.test(apiKey)) {
    res.status(400).json({ error: 'Please enter a valid API key.' });
    return;
  }

  try {
    const models = await fetchByokModels(body.providerId, apiKey);
    const existingSessionId = extractBearerToken(req.headers.authorization);
    const { sessionId } = setByokKeyEntry(existingSessionId, body.providerId, apiKey, models);
    res.json({
      sessionId,
      connectedProvider: body.providerId,
      ...serializeVaultStatus(sessionId),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to verify provider API key.';
    res.status(401).json({ error: message });
  }
});

app.post('/api/byok/refresh', async (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  const vault = getByokVault(sessionId);
  if (!vault) {
    res.status(401).json({ error: 'No active BYOK session found.' });
    return;
  }

  const body = (req.body || {}) as { providerId?: unknown };
  const targets = isByokProviderId(body.providerId)
    ? ([body.providerId] as const)
    : Array.from(vault.keys.keys());

  const errors: Record<string, string> = {};
  for (const pid of targets) {
    const entry = vault.keys.get(pid);
    if (!entry) continue;
    try {
      const models = await fetchByokModels(pid, entry.apiKey);
      entry.models = models;
      entry.lastError = undefined;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Refresh failed.';
      entry.lastError = msg;
      errors[pid] = msg;
    }
  }

  res.json({
    ...serializeVaultStatus(sessionId),
    errors,
  });
});

app.post('/api/byok/disconnect', (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  const body = (req.body || {}) as { providerId?: unknown };
  if (isByokProviderId(body.providerId)) {
    deleteByokKeyEntry(sessionId, body.providerId);
    res.json(serializeVaultStatus(sessionId));
    return;
  }
  deleteByokKeyEntry(sessionId);
  res.json(serializeVaultStatus(null));
});

// ---------------------------------------------------------------------------
// ACE Music (acemusic.ai / ACE-Step v1.5 XL) Account & Online Models Routes
// ---------------------------------------------------------------------------

app.get('/api/acemusic/catalog', (_req, res) => {
  res.json({
    models: ACE_STEP_XL_MODELS,
    providers: Object.values(ACEMUSIC_PROVIDERS),
  });
});

app.get('/api/acemusic/status', async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.json({
      connected: false,
      source: 'none',
      providerId: 'acemusic',
      baseUrl: ACEMUSIC_PROVIDERS.acemusic.baseUrl,
      providers: Object.values(ACEMUSIC_PROVIDERS),
      models: [],
    });
    return;
  }

  try {
    const models = await fetchUpstreamModels(creds.baseUrl, creds.token);
    res.json({
      connected: true,
      source: creds.source,
      providerId: creds.providerId,
      baseUrl: creds.baseUrl,
      providers: Object.values(ACEMUSIC_PROVIDERS),
      models,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to verify ACE Music account.';
    res.json({
      connected: false,
      source: creds.source,
      providerId: creds.providerId,
      baseUrl: creds.baseUrl,
      providers: Object.values(ACEMUSIC_PROVIDERS),
      models: [],
      error: message,
    });
  }
});

app.post('/api/acemusic/connect', async (req, res) => {
  const body = (req.body || {}) as { token?: unknown; providerId?: unknown };
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token || token.length < 6 || token.length > 512) {
    res.status(400).json({ error: 'Please provide a valid acemusic.ai account API token.' });
    return;
  }

  const provider = resolveProvider(body.providerId);

  try {
    const models = await fetchUpstreamModels(provider.baseUrl, token);
    const { sessionId } = createAceMusicSession(token, provider.id, provider.baseUrl);
    res.json({
      connected: true,
      sessionId,
      providerId: provider.id,
      baseUrl: provider.baseUrl,
      models,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Could not connect to acemusic.ai.';
    res.status(401).json({ error: message });
  }
});

app.post('/api/acemusic/disconnect', (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  deleteAceMusicSession(sessionId);
  res.json({ ok: true });
});

app.get('/api/acemusic/models', async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.status(401).json({ error: 'Connect your acemusic.ai account first to load online models.' });
    return;
  }

  try {
    const models = await fetchUpstreamModels(creds.baseUrl, creds.token);
    res.json({ models, baseUrl: creds.baseUrl, providerId: creds.providerId });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to list online models.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/acemusic/generate', async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.status(401).json({ error: 'Connect your ACE-Step API account before generating audio.' });
    return;
  }

  const body = (req.body || {}) as {
    prompt?: unknown;
    lyrics?: unknown;
    model?: unknown;
    bpm?: unknown;
    keySignature?: unknown;
    durationSeconds?: unknown;
    language?: unknown;
    taskType?: unknown;
    inferenceSteps?: unknown;
    guidanceScale?: unknown;
    shift?: unknown;
    seed?: unknown;
    thinking?: unknown;
    audioFormat?: unknown;
    instrumental?: unknown;
  };

  const prompt = String(body.prompt || '').trim();
  const lyrics = String(body.lyrics || '').trim();
  const instrumental = Boolean(body.instrumental);
  const model = String(body.model || 'acestep-v15-xl-turbo').trim().slice(0, 120);

  if (!prompt && !lyrics && !instrumental) {
    res.status(400).json({ error: 'Enter a style prompt or lyrics to generate with ACE-Step 1.5 XL.' });
    return;
  }

  const payload = buildAceStepPayload(
    {
      model,
      prompt,
      lyrics,
      bpm: Number(body.bpm) || 104,
      keySignature: String(body.keySignature || 'A minor'),
      durationSeconds: Number(body.durationSeconds) || 30,
      language: String(body.language || 'en'),
      taskType: typeof body.taskType === 'string' ? (body.taskType as AceStepTaskType) : 'text2music',
      inferenceSteps: Number(body.inferenceSteps),
      guidanceScale: Number(body.guidanceScale),
      shift: Number(body.shift),
      seed: Number(body.seed),
      thinking: body.thinking !== false,
      audioFormat: typeof body.audioFormat === 'string' ? (body.audioFormat as AceStepAudioFormat) : 'wav',
      instrumental,
    },
    creds.token
  );

  const cleanBase = creds.baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '');
  const candidateEndpoints = [`${cleanBase}/release_task`, `${cleanBase}/v1/music/generate`];
  let lastStatus = 500;
  let lastError = 'Failed to submit generation task.';

  for (const endpoint of candidateEndpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (upstream.status === 404) {
        lastStatus = 404;
        lastError = `Endpoint ${endpoint} not found.`;
        continue;
      }

      const text = await upstream.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        lastStatus = upstream.status || 500;
        lastError = `Unexpected non-JSON response from ${endpoint} (HTTP ${upstream.status}).`;
        continue;
      }

      if (!upstream.ok) {
        const errField = parsed.error;
        const msg =
          typeof errField === 'object' && errField !== null && 'message' in errField
            ? String((errField as { message?: unknown }).message)
            : String(errField || parsed.message || `Generation request failed (HTTP ${upstream.status}).`);
        res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 500).json({ error: msg });
        return;
      }

      const dataObj = (parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed) as Record<string, unknown>;
      const taskId = String(dataObj.task_id || dataObj.job_id || dataObj.id || '').trim();
      if (!taskId) {
        res.status(500).json({ error: 'Upstream response did not include a task_id or job_id.' });
        return;
      }

      res.json({
        taskId,
        status: 'queued',
        model,
        inferenceSteps: payload.inference_steps,
        guidanceScale: payload.guidance_scale,
        shift: payload.shift,
        taskType: payload.task_type,
      });
      return;
    } catch (err: unknown) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : 'Failed to submit generation task.';
    }
  }

  res.status(lastStatus >= 400 && lastStatus < 500 ? lastStatus : 500).json({ error: lastError });
});

app.post('/api/acemusic/task', async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.status(401).json({ error: 'Connect your ACE-Step API account first.' });
    return;
  }

  const taskId = String((req.body as { taskId?: unknown })?.taskId || '').trim().slice(0, 160);
  if (!taskId || /[\r\n?#\\]/.test(taskId)) {
    res.status(400).json({ error: 'Missing or invalid taskId.' });
    return;
  }

  const cleanBase = creds.baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '');

  // Try legacy /query_result first, then fall back to ACE-Step 1.5 /v1/jobs/{id}
  const attempts: Array<() => Promise<Response>> = [
    () =>
      fetch(`${cleanBase}/query_result`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ task_id_list: [taskId], ai_token: creds.token }),
      }),
    () =>
      fetch(`${cleanBase}/v1/jobs/${encodeURIComponent(taskId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${creds.token}`,
          Accept: 'application/json',
        },
      }),
  ];

  let lastError = 'Failed to query task status.';
  for (const run of attempts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const upstream = await run();
      clearTimeout(timer);
      if (upstream.status === 404) {
        lastError = 'Task endpoint returned 404.';
        continue;
      }
      const parsed = (await upstream.json().catch(() => null)) as unknown;
      if (!upstream.ok || !parsed) {
        lastError = `Failed to poll task status (HTTP ${upstream.status}).`;
        continue;
      }
      res.json(normalizeTaskResult(taskId, parsed));
      return;
    } catch (err: unknown) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : 'Failed to query task status.';
    }
  }

  res.status(500).json({ error: lastError });
});

app.get('/api/acemusic/audio', async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.status(401).json({ error: 'Authentication required to fetch generated audio.' });
    return;
  }

  const rawUrl = String(req.query.url || '').trim();
  if (!isAllowedAudioUrl(rawUrl)) {
    res.status(400).json({ error: 'Blocked audio URL outside allowed acemusic.ai / acedata.cloud domains.' });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const upstream = await fetch(rawUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${creds.token}` },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `Failed to download audio (HTTP ${upstream.status}).` });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
    const arrayBuffer = await upstream.arrayBuffer();
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(arrayBuffer));
  } catch (err: unknown) {
    clearTimeout(timer);
    const message = err instanceof Error ? err.message : 'Failed to stream generated audio.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Vite 8's /@vite/client still invokes transport.connect() unconditionally
    // even when hmr: false and ws: false are set. Patch that single call so the
    // browser preview never throws "WebSocket closed without opened.".
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) {
          next();
          return;
        }
        const patched = transformed.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          'transport.connect = async () => {}; transport.disconnect = async () => {}; transport.send = async () => {}; transport.invoke = async () => undefined; /* HMR WebSocket disabled in Express middleware mode */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    const displayHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
    console.log(`AIO Studio server listening on http://${displayHost}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
