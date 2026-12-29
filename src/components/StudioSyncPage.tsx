import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  BookmarkPlus,
  Check,
  Copy,
  ExternalLink,
  Globe,
  HardDrive,
  History,
  Loader2,
  Music2,
  Settings,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_LOCAL_MUSIC_SETTINGS,
  DEFAULT_LOCAL_TEXT_SETTINGS,
  StudioSyncState,
  SyncCapability,
  SyncModelEntry,
  extractAudioUrlFromResponse,
  normalizeBaseForAceStep,
  normalizeBaseForOpenAi,
  providerTokenKey,
  rankMusicAutoCandidates,
} from '../types/studioSync';
import { countLineSyllables } from '../utils/lyricToolkit';
import { generateId } from '../utils/music';
import { formatModalityIoText } from '../utils/modelModalities';
import { LyricToolkitPanel, ToolkitTask } from './LyricToolkitPanel';

interface StudioSyncPageProps {
  syncState: StudioSyncState;
  onUpdateSyncState: (patch: Partial<StudioSyncState>) => void;
  /** Runtime-only tokens mapped by entry id or `provider::<id>` — NEVER persisted to storage. */
  runtimeTokens: Record<string, string>;
  projectBpm: number;
  projectKey: string;
  activeTrackName: string;
  activeClipName: string;
  activeClipNoteCount: number;
  activeClipLyrics: string;
  canPushLyricsToClip: boolean;
  byokSessionId: string | null;
  canAutoRoute?: boolean;
  aceSessionId?: string | null;
  aceMusicConnected?: boolean;
  onOpenSettings: () => void;
  onOpenAceMusicPage: () => void;
  onBackToStudio: () => void;
  onPushLyricsToClip: (lyricsText: string) => void;
  onImportAudioFile: (file: File) => Promise<void>;
  onOpenGoogleDrivePicker?: () => void;
  onNotify: (msg: string) => void;
}

const LANGUAGES = ['English', 'Spanish', 'Japanese', 'Korean', 'Chinese', 'French', 'German', 'Italian', 'Portuguese'];
const SECTION_CHIPS = ['Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Outro'];

export const StudioSyncPage: React.FC<StudioSyncPageProps> = ({
  syncState,
  onUpdateSyncState,
  runtimeTokens,
  projectBpm,
  projectKey,
  activeTrackName,
  activeClipName,
  activeClipNoteCount,
  activeClipLyrics,
  canPushLyricsToClip,
  byokSessionId,
  canAutoRoute = false,
  aceSessionId = null,
  aceMusicConnected = false,
  onOpenSettings,
  onOpenAceMusicPage,
  onBackToStudio,
  onPushLyricsToClip,
  onImportAudioFile,
  onOpenGoogleDrivePicker,
  onNotify,
}) => {
  const [busyRole, setBusyRole] = useState<SyncCapability | null>(null);
  const [busyTask, setBusyTask] = useState<ToolkitTask | null>(null);
  const [jobStage, setJobStage] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [aiOutput, setAiOutput] = useState<{ task: ToolkitTask; text: string } | null>(null);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [copiedBundle, setCopiedBundle] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [importingFile, setImportingFile] = useState(false);

  const pollTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const lyricsModels = useMemo(() => syncState.models.filter((m) => m.capabilities.includes('lyrics')), [syncState.models]);
  const styleModels = useMemo(() => syncState.models.filter((m) => m.capabilities.includes('style')), [syncState.models]);
  const musicModels = useMemo(() => syncState.models.filter((m) => m.capabilities.includes('music')), [syncState.models]);

  const activeLyricsModel = useMemo(
    () =>
      syncState.activeLyricsModelId === '__auto__' && canAutoRoute
        ? null
        : lyricsModels.find((m) => m.id === syncState.activeLyricsModelId) || lyricsModels[0] || null,
    [lyricsModels, syncState.activeLyricsModelId, canAutoRoute]
  );
  const activeStyleModel = useMemo(
    () =>
      syncState.activeStyleModelId === '__auto__' && canAutoRoute
        ? null
        : styleModels.find((m) => m.id === syncState.activeStyleModelId) || styleModels[0] || null,
    [styleModels, syncState.activeStyleModelId, canAutoRoute]
  );
  const activeMusicModel = useMemo(
    () =>
      syncState.activeMusicModelId === '__auto__'
        ? null
        : musicModels.find((m) => m.id === syncState.activeMusicModelId) || musicModels[0] || null,
    [musicModels, syncState.activeMusicModelId]
  );

  const liveLyricsStats = useMemo(() => {
    const text = syncState.instrumental ? '' : syncState.lyrics;
    const lines = text.split(/\r?\n/).filter((l) => l.trim() && !/^\[[^\]]+\]$/.test(l.trim()));
    const words = lines.join(' ').trim() ? lines.join(' ').trim().split(/\s+/).length : 0;
    const syllables = lines.reduce((sum, l) => sum + countLineSyllables(l), 0);
    return { lines: lines.length, words, syllables };
  }, [syncState.lyrics, syncState.instrumental]);

  const formattedBundle = useMemo(() => {
    const effectiveLyrics = syncState.instrumental ? '[Instrumental]' : syncState.lyrics.trim();
    const lines = [
      activeMusicModel
        ? `Music Model: ${activeMusicModel.name} (${activeMusicModel.modelId})`
        : 'Music Model: Auto-Route by Capability',
      `BPM: ${projectBpm} | Key: ${projectKey} | Duration: ${syncState.durationSeconds}s | Language: ${syncState.language} | Format: ${syncState.audioFormat}`,
      '',
      'Style Prompt:',
      syncState.stylePrompt.trim() || '(none yet)',
    ];
    if (effectiveLyrics) lines.push('', 'Lyrics:', effectiveLyrics);
    return lines.join('\n');
  }, [syncState, activeMusicModel, projectBpm, projectKey]);

  const resolveRuntimeToken = (model: SyncModelEntry): string => {
    if (model.customProviderId) {
      return (runtimeTokens[providerTokenKey(model.customProviderId)] || runtimeTokens[model.id] || '').trim();
    }
    return (runtimeTokens[model.id] || '').trim();
  };

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setBusyRole(null);
    setBusyTask(null);
    setJobStage(null);
  };

  const callTextModel = async (
    model: SyncModelEntry | null,
    systemPrompt: string,
    userPrompt: string,
    proxyPayload: Record<string, unknown>
  ): Promise<string> => {
    if (!model || model.protocol === 'byok-proxy') {
      const res = await fetch('/api/studio-sync/text', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(byokSessionId ? { Authorization: `Bearer ${byokSessionId}` } : {}),
        },
        body: JSON.stringify({
          ...proxyPayload,
          keySignature: projectKey,
          bpm: projectBpm,
          durationSeconds: syncState.durationSeconds,
          language: syncState.language,
          styleContext: syncState.stylePrompt,
          providerId: !model
            ? 'auto'
            : model.source === 'server-gemini'
              ? 'server-gemini'
              : model.byokProviderId,
          modelId: !model ? 'auto' : model.modelId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || `Generation failed (HTTP ${res.status}).`);
      return String(data.text || '').trim();
    }

    if (!model.endpointUrl) throw new Error('This model is missing an endpoint URL. Check Settings → Models & Providers.');
    const token = resolveRuntimeToken(model);
    if (model.requiresToken && !token) {
      throw new Error(`Re-enter the session API key for ${model.name} in Settings → Models & Providers.`);
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const cfg = model.settings || {};
    const finalSystem = cfg.systemPromptOverride?.trim() || systemPrompt;

    if (model.protocol === 'ollama') {
      const options: Record<string, unknown> = {
        temperature: cfg.temperature ?? DEFAULT_LOCAL_TEXT_SETTINGS.temperature,
        top_p: cfg.topP ?? DEFAULT_LOCAL_TEXT_SETTINGS.topP,
        top_k: cfg.topK ?? DEFAULT_LOCAL_TEXT_SETTINGS.topK,
        repeat_penalty: cfg.repeatPenalty ?? DEFAULT_LOCAL_TEXT_SETTINGS.repeatPenalty,
        num_predict: cfg.maxTokens ?? DEFAULT_LOCAL_TEXT_SETTINGS.maxTokens,
        num_ctx: cfg.contextWindow ?? DEFAULT_LOCAL_TEXT_SETTINGS.contextWindow,
      };
      if (typeof cfg.seed === 'number' && cfg.seed >= 0) options.seed = cfg.seed;
      const res = await fetch(`${model.endpointUrl}/api/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: model.modelId,
          stream: false,
          options,
          messages: [
            { role: 'system', content: finalSystem },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: { content?: string }; error?: string };
      if (!res.ok) throw new Error(data.error || `Ollama returned HTTP ${res.status}.`);
      return String(data.message?.content || '').trim();
    }

    if (model.protocol === 'openai-compat') {
      const base = normalizeBaseForOpenAi(model.endpointUrl);
      const payload: Record<string, unknown> = {
        model: model.modelId,
        temperature: cfg.temperature ?? DEFAULT_LOCAL_TEXT_SETTINGS.temperature,
        top_p: cfg.topP ?? DEFAULT_LOCAL_TEXT_SETTINGS.topP,
        max_tokens: cfg.maxTokens ?? DEFAULT_LOCAL_TEXT_SETTINGS.maxTokens,
        messages: [
          { role: 'system', content: finalSystem },
          { role: 'user', content: userPrompt },
        ],
      };
      if (typeof cfg.seed === 'number' && cfg.seed >= 0) payload.seed = cfg.seed;
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string } | string;
      };
      if (!res.ok) {
        const msg = typeof data.error === 'object' ? data.error?.message : data.error;
        throw new Error(msg || `Endpoint returned HTTP ${res.status}.`);
      }
      return String(data.choices?.[0]?.message?.content || '').trim();
    }

    throw new Error('This model uses the music API protocol. Choose a text model in Settings → Models & Providers.');
  };

  const handleGenerateText = async (role: 'lyrics' | 'style') => {
    setGenError(null);
    const model = role === 'lyrics' ? activeLyricsModel : activeStyleModel;
    if (!model && !canAutoRoute) {
      setGenError(`No ${role} model configured yet. Add one in Settings → Models & Providers.`);
      return;
    }
    const theme = syncState.moodTheme.trim() || syncState.stylePrompt.trim();
    if (!theme) {
      setGenError('Enter a song idea or mood brief first.');
      return;
    }

    const modelLabel = model ? model.name : 'Capability Router';
    setBusyRole(role);
    setJobStage(`Generating ${role === 'style' ? 'style prompt' : 'lyrics'} with ${modelLabel}…`);

    const sys =
      role === 'style'
        ? 'You are a music producer writing concise, vivid style/arrangement prompts for AI music synthesis engines. Describe genre, vocal timbre, instrumentation, groove, mix character, and energy arc in 1-2 sentences (under 360 characters). Output ONLY the plain style prompt text with no quotes or preamble.'
        : 'You are a professional songwriter writing singable, rhythmic lyrics ready for vocal synthesis and AI music generation. Use clean section headers like [Verse], [Chorus], and [Bridge] with concise lines that match the tempo and mood. Output ONLY the lyrics with no preamble.';

    const user =
      role === 'style'
        ? `Write a style prompt for a ${syncState.durationSeconds}-second song in ${projectKey} at ${projectBpm} BPM (${syncState.language} vocal). Theme/mood: ${theme}.`
        : `Write ${syncState.language} song lyrics for a ${syncState.durationSeconds}-second track in ${projectKey} at ${projectBpm} BPM. Theme: ${theme}.${syncState.stylePrompt.trim() ? ` Musical style: ${syncState.stylePrompt.trim()}.` : ''}`;

    try {
      const generated = await callTextModel(model, sys, user, { mode: role, prompt: theme });
      if (!generated) throw new Error('Model returned an empty response.');

      if (role === 'style') {
        onUpdateSyncState({ stylePrompt: generated });
        onNotify(`Style prompt generated via ${modelLabel}.`);
      } else {
        onUpdateSyncState({ lyrics: generated, instrumental: false });
        onNotify(`Lyrics generated via ${modelLabel}.`);
      }
    } catch (err: unknown) {
      setGenError(err instanceof Error ? err.message : 'Failed to generate content.');
    } finally {
      setBusyRole(null);
      setJobStage(null);
    }
  };

  const handleRunToolkitTask = async (task: ToolkitTask, prompt: string) => {
    setGenError(null);
    if (!activeLyricsModel && !canAutoRoute) {
      setGenError('Add a Lyrics model in Settings → Models & Providers to run AI lyric toolkit actions.');
      return;
    }

    const effectivePrompt = prompt.trim() || syncState.moodTheme.trim();
    const targetText = syncState.instrumental ? '' : syncState.lyrics.trim();

    if ((task === 'polish' || task === 'critique') && !targetText) {
      setGenError('Write or generate lyrics first before polishing or critiquing.');
      return;
    }

    const modelLabel = activeLyricsModel ? activeLyricsModel.name : 'Capability Router';
    setBusyTask(task);
    setJobStage(`Running ${task} with ${modelLabel}…`);

    const localSpecs: Record<ToolkitTask, { sys: string; user: string }> = {
      hooks: {
        sys: 'You are a hit songwriter specializing in unforgettable hooks and choruses. Generate 4 distinct, singable hook variations (2-4 lines each) separated by blank lines with a short label like "Hook 1 — Anthemic:". Match the tempo and key energy. No preamble.',
        user: `Write 4 catchy ${syncState.language} hook/chorus variations at ${projectBpm} BPM in ${projectKey}. Theme/mood: ${effectivePrompt}.${syncState.stylePrompt.trim() ? ` Style: ${syncState.stylePrompt.trim()}.` : ''}${targetText ? `\n\nCurrent lyrics context:\n${targetText}` : ''}`,
      },
      wordplay: {
        sys: 'You are a lyricist renowned for sharp wordplay, double entendres, vivid metaphors, internal rhymes, and sensory imagery. Give 6-8 punchy wordplay lines or clever flips tailored to the song context, each briefly tagged with the device used (e.g. [Metaphor], [Internal Rhyme], [Double Entendre], [Alliteration]). No preamble.',
        user: `Generate creative ${syncState.language} wordplay ideas for a track at ${projectBpm} BPM in ${projectKey}. Focus/word/direction: ${effectivePrompt}.${targetText ? `\n\nCurrent lyrics:\n${targetText}` : ''}`,
      },
      rhymes: {
        sys: 'You are a songwriting rhyming coach. Provide contextual rhyme sets grouped under "Perfect Rhymes:", "Slant / Assonance:", "Multisyllabic / Mosaic:", and "Internal Rhyme Pairs:". Tailor every suggestion to fit the song mood and meaning. Output clean concise lists with no preamble.',
        user: `Find context-aware ${syncState.language} rhymes for: "${effectivePrompt}".${syncState.stylePrompt.trim() ? ` Style: ${syncState.stylePrompt.trim()}.` : ''}${targetText ? `\n\nSong context:\n${targetText}` : ''}`,
      },
      polish: {
        sys: 'You are a professional lyric doctor and producer. Rewrite and elevate the provided lyrics so they are sharper, more vivid, cliché-free, tighter in meter, and effortless to sing at the target BPM. Preserve section tags like [Verse], [Chorus], [Bridge]. Output ONLY the polished lyrics with no preamble.',
        user: `Polish these ${syncState.language} lyrics for a ${projectBpm} BPM song in ${projectKey}. Direction: ${effectivePrompt}.\n\nLyrics:\n${targetText}`,
      },
      critique: {
        sys: 'You are a candid A&R songwriter giving structured, actionable lyric feedback. Cover: Hook Strength, Rhyme Craft, Flow & Cadence at BPM, Imagery & Clichés, and 3 Specific Line Upgrades. Keep it concise, specific, and encouraging.',
        user: `Critique these ${syncState.language} lyrics for a ${projectBpm} BPM song in ${projectKey}.${syncState.stylePrompt.trim() ? ` Style: ${syncState.stylePrompt.trim()}.` : ''}\n\nLyrics:\n${targetText}`,
      },
      section: {
        sys: 'You are a professional songwriter. Write ONE cohesive song section with its bracketed header (e.g. [Pre-Chorus], [Bridge], [Verse 2], [Outro]) that fits seamlessly with the existing lyrics, meter, and tempo. Output ONLY the section lyrics with no preamble.',
        user: `Write the requested ${syncState.language} song section at ${projectBpm} BPM in ${projectKey}. Request: ${effectivePrompt}.${syncState.stylePrompt.trim() ? ` Style: ${syncState.stylePrompt.trim()}.` : ''}${targetText ? `\n\nExisting lyrics to match:\n${targetText}` : ''}`,
      },
    };

    const spec = localSpecs[task];
    try {
      const result = await callTextModel(activeLyricsModel, spec.sys, spec.user, {
        mode: 'toolkit',
        task,
        prompt: effectivePrompt,
        targetText,
      });
      if (!result) throw new Error('Model returned an empty response.');
      setAiOutput({ task, text: result });
      onNotify(`Lyric toolkit "${task}" ready.`);
    } catch (err: unknown) {
      setGenError(err instanceof Error ? err.message : 'Failed to run lyric toolkit action.');
    } finally {
      setBusyTask(null);
      setJobStage(null);
    }
  };

  // --- Music Generation ---
  const pollMusicJob = (baseUrl: string, jobId: string, model: SyncModelEntry, token: string, attempts = 0) => {
    if (attempts > 180) {
      stopPolling();
      setGenError('Timed out waiting for music generation job to finish.');
      return;
    }

    pollTimerRef.current = window.setTimeout(async () => {
      try {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch(`${baseUrl}/v1/jobs/${encodeURIComponent(jobId)}`, { headers });
        if (!res.ok) {
          stopPolling();
          setGenError(`Job polling failed (HTTP ${res.status}).`);
          return;
        }
        const json = (await res.json()) as Record<string, unknown>;
        const dataObj = (json.data && typeof json.data === 'object' ? json.data : json) as Record<string, unknown>;
        const statusText = String(dataObj.status ?? json.status ?? '').toLowerCase();

        if (['completed', 'succeeded', 'success', 'done'].includes(statusText) || dataObj.status === 1) {
          const audioUrl = extractAudioUrlFromResponse(json, baseUrl);
          if (!audioUrl) {
            stopPolling();
            setGenError('Music job completed without returning a downloadable audio URL.');
            return;
          }
          setJobStage('Importing rendered audio into Studio timeline…');
          const audioRes = await fetch(audioUrl, { headers });
          if (!audioRes.ok) {
            stopPolling();
            setGenError(`Failed to fetch generated audio (HTTP ${audioRes.status}).`);
            return;
          }
          const blob = await audioRes.blob();
          const safeBase = model.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'music';
          const file = new File([blob], `${safeBase}.${syncState.audioFormat}`, {
            type: blob.type || `audio/${syncState.audioFormat}`,
          });
          await onImportAudioFile(file);
          stopPolling();
          onBackToStudio();
          return;
        }

        if (['failed', 'error', 'cancelled'].includes(statusText) || dataObj.status === 2) {
          stopPolling();
          setGenError(String(dataObj.error || dataObj.message || json.error || 'Music generation failed.'));
          return;
        }

        setJobStage(
          statusText === 'queued' || statusText === 'pending'
            ? `Queued on ${model.name}…`
            : `Rendering audio with ${model.name}…`
        );
        pollMusicJob(baseUrl, jobId, model, token, attempts + 1);
      } catch {
        stopPolling();
        setGenError('Lost connection while polling the music generation server.');
      }
    }, 2000);
  };

  const pollCloudMusicJob = (taskId: string, modelLabel: string, attempts = 0) => {
    if (attempts > 180) {
      stopPolling();
      setGenError('Timed out waiting for ACE Music cloud generation to finish.');
      return;
    }

    pollTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/acemusic/task', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(aceSessionId ? { Authorization: `Bearer ${aceSessionId}` } : {}),
          },
          body: JSON.stringify({ taskId }),
        });
        const data = await res.json();
        if (!res.ok) {
          stopPolling();
          setGenError(data.error || 'Failed to poll music generation job.');
          return;
        }

        if (data.status === 'succeeded') {
          const audioUrl = Array.isArray(data.audioUrls) ? data.audioUrls[0] : '';
          if (!audioUrl) {
            stopPolling();
            setGenError('Task completed without returning a downloadable audio URL.');
            return;
          }
          setJobStage('Importing rendered audio into Studio timeline…');
          const audioRes = await fetch(`/api/acemusic/audio?url=${encodeURIComponent(audioUrl)}`, {
            headers: aceSessionId ? { Authorization: `Bearer ${aceSessionId}` } : {},
          });
          if (!audioRes.ok) {
            stopPolling();
            setGenError(`Audio download failed (HTTP ${audioRes.status}).`);
            return;
          }
          const blob = await audioRes.blob();
          const safeBase = modelLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'music';
          const file = new File([blob], `${safeBase}.${syncState.audioFormat}`, {
            type: blob.type || `audio/${syncState.audioFormat}`,
          });
          await onImportAudioFile(file);
          stopPolling();
          onBackToStudio();
          return;
        }

        if (data.status === 'failed') {
          stopPolling();
          setGenError(data.error || 'Upstream generation task failed.');
          return;
        }

        setJobStage(
          data.status === 'queued' ? `Queued on ${modelLabel}…` : `Rendering audio with ${modelLabel}…`
        );
        pollCloudMusicJob(taskId, modelLabel, attempts + 1);
      } catch {
        stopPolling();
        setGenError('Lost connection while polling ACE Music task.');
      }
    }, 2500);
  };

  const tryDirectAceStepModel = async (
    targetModel: SyncModelEntry,
    promptText: string,
    lyricsText: string
  ): Promise<{ handled: boolean; error?: string }> => {
    if (targetModel.protocol !== 'acestep-api' || !targetModel.endpointUrl) {
      return {
        handled: false,
        error:
          'Direct audio synthesis requires an ACE-Step Music API endpoint. Use Bundle to send your lyrics & prompt to acemusic.ai/create/.',
      };
    }

    const baseUrl = normalizeBaseForAceStep(targetModel.endpointUrl);
    const token = resolveRuntimeToken(targetModel);
    if (targetModel.requiresToken && !token) {
      return {
        handled: false,
        error: `Re-enter the session API key for ${targetModel.name} in Settings → Models & Providers.`,
      };
    }

    const cfg = targetModel.settings || {};
    setJobStage(`Submitting job to ${targetModel.name}…`);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${baseUrl}/v1/music/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: targetModel.modelId,
          prompt: promptText,
          caption: promptText,
          lyrics: lyricsText,
          bpm: projectBpm,
          key_scale: projectKey,
          audio_duration: syncState.durationSeconds,
          vocal_language: syncState.language.slice(0, 2).toLowerCase(),
          audio_format: syncState.audioFormat,
          inference_steps: cfg.inferenceSteps ?? DEFAULT_LOCAL_MUSIC_SETTINGS.inferenceSteps,
          guidance_scale: cfg.guidanceScale ?? DEFAULT_LOCAL_MUSIC_SETTINGS.guidanceScale,
          shift: cfg.shift ?? DEFAULT_LOCAL_MUSIC_SETTINGS.shift,
          seed: cfg.seed ?? DEFAULT_LOCAL_MUSIC_SETTINGS.seed,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        return {
          handled: false,
          error: String(json.error || json.detail || json.message || `Server returned HTTP ${res.status}.`),
        };
      }

      const immediateUrl = extractAudioUrlFromResponse(json, baseUrl);
      if (immediateUrl) {
        setJobStage('Importing rendered audio into Studio timeline…');
        const audioRes = await fetch(immediateUrl, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!audioRes.ok) {
          return { handled: false, error: `Failed to fetch generated audio (HTTP ${audioRes.status}).` };
        }
        const blob = await audioRes.blob();
        const safeBase = targetModel.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'music';
        const file = new File([blob], `${safeBase}.${syncState.audioFormat}`, {
          type: blob.type || `audio/${syncState.audioFormat}`,
        });
        await onImportAudioFile(file);
        stopPolling();
        onBackToStudio();
        return { handled: true };
      }

      const dataObj = (json.data && typeof json.data === 'object' ? json.data : json) as Record<string, unknown>;
      const jobId = String(dataObj.job_id || dataObj.task_id || dataObj.id || '').trim();
      if (!jobId) {
        return { handled: false, error: 'Endpoint did not return a job_id or audio URL.' };
      }

      setJobStage(`Job queued on ${targetModel.name}. Waiting for audio…`);
      pollMusicJob(baseUrl, jobId, targetModel, token);
      return { handled: true };
    } catch {
      return {
        handled: false,
        error: `Could not reach ${baseUrl}. Make sure the server is running and allows browser CORS.`,
      };
    }
  };

  const handleMakeMusic = async () => {
    setGenError(null);
    const promptText = syncState.stylePrompt.trim() || syncState.moodTheme.trim();
    const lyricsText = syncState.instrumental ? '[Instrumental]' : syncState.lyrics.trim();
    if (!promptText && !lyricsText) {
      setGenError('Enter a style prompt or lyrics before generating music.');
      return;
    }

    setBusyRole('music');

    // Explicit pinned music model path
    if (activeMusicModel) {
      const attempt = await tryDirectAceStepModel(activeMusicModel, promptText, lyricsText);
      if (!attempt.handled) {
        stopPolling();
        setGenError(attempt.error || 'Music generation failed.');
      }
      return;
    }

    // Auto-Route by Capability across configured local/custom ACE-Step models + ACE Music server router
    const rankedLocal = rankMusicAutoCandidates(musicModels, (m) => Boolean(resolveRuntimeToken(m)));
    let lastError: string | undefined;

    for (const candidate of rankedLocal) {
      const attempt = await tryDirectAceStepModel(candidate, promptText, lyricsText);
      if (attempt.handled) return;
      lastError = attempt.error;
    }

    if (aceMusicConnected) {
      setJobStage('Auto-routing music generation via @alsania-io/ai-router…');
      try {
        const res = await fetch('/api/acemusic/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(aceSessionId ? { Authorization: `Bearer ${aceSessionId}` } : {}),
          },
          body: JSON.stringify({
            model: 'auto',
            prompt: promptText,
            lyrics: lyricsText,
            instrumental: syncState.instrumental,
            bpm: projectBpm,
            keySignature: projectKey,
            durationSeconds: syncState.durationSeconds,
            language: syncState.language.slice(0, 2).toLowerCase(),
            taskType: 'text2music',
            audioFormat: syncState.audioFormat,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          taskId?: string;
          model?: string;
          error?: string;
        };
        if (!res.ok || !data.taskId) {
          stopPolling();
          setGenError(data.error || lastError || 'Cloud music generation failed.');
          return;
        }
        const modelLabel = data.model || 'ACE-Step XL';
        setJobStage(`Auto-routed to ${modelLabel}. Waiting for audio…`);
        pollCloudMusicJob(data.taskId, modelLabel);
        return;
      } catch {
        stopPolling();
        setGenError(lastError || 'Could not reach server ACE Music auto-router.');
        return;
      }
    }

    stopPolling();
    setGenError(
      lastError ||
        'No music backend connected yet. Connect ACE Music / Ace Data Cloud or add an ACE-Step model in Settings → Models & Providers.'
    );
  };

  const handleSaveSnapshot = () => {
    const trimmed = syncState.lyrics.trim();
    if (!trimmed) {
      onNotify('Write some lyrics first before saving a snapshot.');
      return;
    }
    const label = `Draft ${syncState.lyricSnapshots.length + 1} · ${liveLyricsStats.words}w`;
    const next = [
      { id: generateId('snap'), label, lyrics: trimmed, createdAt: Date.now() },
      ...syncState.lyricSnapshots,
    ].slice(0, 12);
    onUpdateSyncState({ lyricSnapshots: next });
    onNotify(`Saved lyric snapshot "${label}".`);
  };

  const handleInsertSectionHeader = (name: string) => {
    const current = syncState.lyrics.trimEnd();
    const next = current ? `${current}\n\n[${name}]\n` : `[${name}]\n`;
    onUpdateSyncState({ lyrics: next, instrumental: false });
  };

  const handleAppendText = (addition: string) => {
    const current = syncState.lyrics.trimEnd();
    const next = current ? `${current}\n\n${addition.trim()}` : addition.trim();
    onUpdateSyncState({ lyrics: next, instrumental: false });
    onNotify('Appended to lyrics editor.');
  };

  const handleCopyBundle = async () => {
    try {
      await navigator.clipboard.writeText(formattedBundle);
      setCopiedBundle(true);
      onNotify('Copied Studio Sync prompt & lyrics bundle.');
      window.setTimeout(() => setCopiedBundle(false), 1800);
    } catch {
      onNotify('Clipboard access blocked in this browser context.');
    }
  };

  const handleImportFile = async (file: File | null | undefined) => {
    if (!file) return;
    setImportingFile(true);
    try {
      await onImportAudioFile(file);
      onBackToStudio();
    } finally {
      setImportingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-[#0B0D11] text-[#E6E9EF] overflow-hidden pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
      {/* Clean Single-Row Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222938] bg-[#10141D] px-3 sm:px-6 py-3 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="font-display text-sm font-semibold tracking-tight text-[#E6E9EF] whitespace-nowrap">
            Studio Sync &amp; Lyric Lab
          </h1>
          <div className="hidden md:flex items-center gap-2 text-xs text-[#8B95A7] font-mono tabular-nums truncate">
            <span>{projectBpm} BPM</span>
            <span aria-hidden="true">·</span>
            <span>{projectKey}</span>
            {activeTrackName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-sans text-[#C5CCD8] truncate max-w-[160px]">{activeTrackName}</span>
              </>
            )}
            {activeClipName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-sans text-[#8B95A7] truncate max-w-[160px]">
                  {activeClipName} ({activeClipNoteCount} notes)
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
          {onOpenGoogleDrivePicker && (
            <button
              type="button"
              onClick={onOpenGoogleDrivePicker}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-3 py-1.5 text-xs font-medium text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white transition-colors whitespace-nowrap"
            >
              <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
              Drive
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-3 py-1.5 text-xs text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white transition-colors whitespace-nowrap"
          >
            <Settings className="h-3.5 w-3.5 text-emerald-400" />
            Models &amp; Providers ({syncState.models.length})
          </button>
          <button
            type="button"
            onClick={onOpenAceMusicPage}
            className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[#9AA6BA] hover:text-emerald-400 transition-colors whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" />
            acemusic.ai
          </button>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-3 py-1.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Studio
          </button>
        </div>
      </div>

      {/* Main Scrollable Workbench */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-6 space-y-6">
          {/* Song Idea & Output Defaults Row */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 pb-5 border-b border-[#222938]">
            <div className="lg:col-span-7 space-y-1.5">
              <label className="block text-xs font-medium text-[#C5CCD8]">Song Idea &amp; Mood Brief</label>
              <input
                type="text"
                value={syncState.moodTheme}
                onChange={(e) => onUpdateSyncState({ moodTheme: e.target.value })}
                placeholder="Describe the story, mood, energy, or genre direction…"
                className="w-full rounded-md border border-[#2C3546] bg-[#121620] px-3.5 py-2 text-sm text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
            </div>

            <div className="lg:col-span-5 grid grid-cols-3 gap-3">
              <label className="space-y-1.5">
                <span className="block text-xs font-medium text-[#C5CCD8]">Duration</span>
                <select
                  value={syncState.durationSeconds}
                  onChange={(e) => onUpdateSyncState({ durationSeconds: Number(e.target.value) })}
                  className="w-full rounded-md border border-[#2C3546] bg-[#121620] px-2.5 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
                >
                  <option value={15}>15 sec</option>
                  <option value={30}>30 sec</option>
                  <option value={60}>60 sec</option>
                  <option value={120}>120 sec</option>
                  <option value={180}>180 sec</option>
                  <option value={240}>240 sec</option>
                </select>
              </label>
              <label className="space-y-1.5">
                <span className="block text-xs font-medium text-[#C5CCD8]">Language</span>
                <select
                  value={syncState.language}
                  onChange={(e) => onUpdateSyncState({ language: e.target.value })}
                  className="w-full rounded-md border border-[#2C3546] bg-[#121620] px-2.5 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5">
                <span className="block text-xs font-medium text-[#C5CCD8]">Format</span>
                <select
                  value={syncState.audioFormat}
                  onChange={(e) => onUpdateSyncState({ audioFormat: e.target.value as 'wav' | 'mp3' | 'flac' })}
                  className="w-full rounded-md border border-[#2C3546] bg-[#121620] px-2.5 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                >
                  <option value="wav">WAV</option>
                  <option value="flac">FLAC</option>
                  <option value="mp3">MP3</option>
                </select>
              </label>
            </div>
          </section>

          {/* Status / Error Banner */}
          {jobStage && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>{jobStage}</span>
              </div>
              {busyRole === 'music' && (
                <button type="button" onClick={stopPolling} className="underline hover:text-white whitespace-nowrap">
                  Cancel
                </button>
              )}
            </div>
          )}

          {genError && (
            <div className="flex items-start justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
                <span>{genError}</span>
              </div>
              <button
                type="button"
                onClick={() => setGenError(null)}
                className="text-rose-300/80 hover:text-white whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Main 2-Column Split: Left = Songwriting & Sync, Right = Full Lyric Perfecting Toolkit */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
            {/* Left Column: Lyrics Editor + Style Prompt + Sync Controls */}
            <div className="lg:col-span-7 space-y-6">
              {/* Lyrics Editor Section */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <h2 className="text-sm font-semibold text-[#E6E9EF]">Lyrics Draft</h2>
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#9AA6BA] cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={syncState.instrumental}
                        onChange={(e) => onUpdateSyncState({ instrumental: e.target.checked })}
                        className="accent-emerald-500"
                      />
                      Instrumental
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Active lyrics model"
                      value={
                        syncState.activeLyricsModelId === '__auto__' && canAutoRoute
                          ? '__auto__'
                          : syncState.activeLyricsModelId ||
                            lyricsModels[0]?.id ||
                            (canAutoRoute ? '__auto__' : '')
                      }
                      disabled={lyricsModels.length === 0 && !canAutoRoute}
                      onChange={(e) => onUpdateSyncState({ activeLyricsModelId: e.target.value || null })}
                      className="max-w-[165px] rounded-md border border-[#2C3546] bg-[#121620] px-2 py-1 text-[11px] text-[#C5CCD8] outline-none disabled:opacity-50"
                    >
                      {lyricsModels.length === 0 && !canAutoRoute ? (
                        <option value="">No lyrics model</option>
                      ) : (
                        <>
                          {canAutoRoute && (
                            <option value="__auto__">Auto-Route by Capability</option>
                          )}
                          {lyricsModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ·{' '}
                              {formatModalityIoText(m.inputModalities, m.outputModalities, m.modelId, {
                                providerId: m.byokProviderId,
                                protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
                              })}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                    <button
                      type="button"
                      disabled={busyRole !== null || busyTask !== null || syncState.instrumental}
                      onClick={() => handleGenerateText('lyrics')}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap shrink-0"
                    >
                      {busyRole === 'lyrics' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      Generate
                    </button>
                  </div>
                </div>

                {/* Quick Section Inserters & Snapshot History Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SECTION_CHIPS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={syncState.instrumental}
                        onClick={() => handleInsertSectionHeader(sec)}
                        className="rounded border border-[#252C3B] bg-[#121620] px-2 py-1 text-[11px] text-[#9AA6BA] hover:border-emerald-500/50 hover:text-[#E6E9EF] disabled:opacity-40 transition-colors"
                      >
                        + {sec}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSaveSnapshot}
                      disabled={syncState.instrumental || !syncState.lyrics.trim()}
                      className="inline-flex items-center gap-1 rounded border border-[#252C3B] bg-[#121620] px-2 py-1 text-[11px] text-[#C5CCD8] hover:border-emerald-500/50 disabled:opacity-40"
                    >
                      <BookmarkPlus className="h-3 w-3 text-emerald-400" />
                      Save Snapshot
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSnapshots((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors ${
                        showSnapshots
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                          : 'border-[#252C3B] bg-[#121620] text-[#9AA6BA] hover:text-white'
                      }`}
                    >
                      <History className="h-3 w-3" />
                      Drafts ({syncState.lyricSnapshots.length})
                    </button>
                  </div>
                </div>

                {showSnapshots && (
                  <div className="rounded-lg border border-[#252C3B] bg-[#10141D] p-3 space-y-2">
                    {syncState.lyricSnapshots.length === 0 ? (
                      <p className="text-xs text-[#8B95A7]">
                        Save snapshots while rewriting to compare and jump back to earlier lyric versions.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#222938]">
                        {syncState.lyricSnapshots.map((snap) => (
                          <div key={snap.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-xs">
                            <div className="min-w-0">
                              <div className="font-medium text-[#E6E9EF] truncate">{snap.label}</div>
                              <div className="truncate text-[11px] text-[#7F8B9F]">
                                {snap.lyrics.replace(/\n+/g, ' / ').slice(0, 80)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateSyncState({ lyrics: snap.lyrics, instrumental: false });
                                  onNotify(`Restored "${snap.label}".`);
                                }}
                                className="rounded border border-[#2C3546] bg-[#161C28] px-2 py-1 text-[11px] text-emerald-300 hover:border-emerald-500/50"
                              >
                                Restore
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSyncState({
                                    lyricSnapshots: syncState.lyricSnapshots.filter((s) => s.id !== snap.id),
                                  })
                                }
                                className="rounded p-1 text-[#8B95A7] hover:bg-rose-500/15 hover:text-rose-300"
                                aria-label={`Delete ${snap.label}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <textarea
                  rows={16}
                  disabled={syncState.instrumental}
                  value={syncState.instrumental ? '[Instrumental]' : syncState.lyrics}
                  onChange={(e) => onUpdateSyncState({ lyrics: e.target.value })}
                  placeholder="[Verse]&#10;Write or generate structured lyrics here, then refine every rhyme, hook, and syllable with the Lyric Toolkit on the right…"
                  className="w-full min-h-[380px] rounded-lg border border-[#252C3B] bg-[#121620] px-4 py-3.5 font-mono text-[13px] leading-relaxed text-[#E6E9EF] outline-none focus:border-emerald-500 disabled:opacity-50 transition-colors"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-[11px] text-[#8B95A7] tabular-nums">
                    {liveLyricsStats.lines} lines · {liveLyricsStats.words} words · {liveLyricsStats.syllables} syllables
                  </span>
                  <div className="flex items-center gap-2">
                    {activeClipLyrics && !syncState.instrumental && (
                      <button
                        type="button"
                        onClick={() => onUpdateSyncState({ lyrics: activeClipLyrics })}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#121620] px-3 py-1.5 text-xs text-[#D5DAE3] hover:border-emerald-500/50 whitespace-nowrap"
                      >
                        <ArrowDownToLine className="h-3.5 w-3.5 text-sky-400" />
                        Pull from Clip
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canPushLyricsToClip || syncState.instrumental || !syncState.lyrics.trim()}
                      onClick={() => onPushLyricsToClip(syncState.lyrics)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#121620] px-3 py-1.5 text-xs text-[#D5DAE3] hover:border-emerald-500/50 disabled:opacity-40 whitespace-nowrap"
                    >
                      <ArrowUpFromLine className="h-3.5 w-3.5 text-emerald-400" />
                      Push to Clip
                    </button>
                  </div>
                </div>
              </section>

              {/* Style Prompt & Music Sync Strip */}
              <section className="grid grid-cols-1 md:grid-cols-2 gap-5 border-t border-[#222938] pt-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-[#E6E9EF]">Style Prompt</h2>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Active style prompt model"
                        value={
                          syncState.activeStyleModelId === '__auto__' && canAutoRoute
                            ? '__auto__'
                            : syncState.activeStyleModelId ||
                              styleModels[0]?.id ||
                              (canAutoRoute ? '__auto__' : '')
                        }
                        disabled={styleModels.length === 0 && !canAutoRoute}
                        onChange={(e) => onUpdateSyncState({ activeStyleModelId: e.target.value || null })}
                        className="max-w-[140px] rounded border border-[#2C3546] bg-[#121620] px-1.5 py-1 text-[10px] text-[#C5CCD8] outline-none disabled:opacity-50"
                      >
                        {styleModels.length === 0 && !canAutoRoute ? (
                          <option value="">No style model</option>
                        ) : (
                          <>
                            {canAutoRoute && (
                              <option value="__auto__">Auto-Route</option>
                            )}
                            {styleModels.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ·{' '}
                                {formatModalityIoText(m.inputModalities, m.outputModalities, m.modelId, {
                                  providerId: m.byokProviderId,
                                  protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
                                })}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                      <button
                        type="button"
                        disabled={busyRole !== null || busyTask !== null}
                        onClick={() => handleGenerateText('style')}
                        className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap"
                      >
                        {busyRole === 'style' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                        Gen
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={syncState.stylePrompt}
                    onChange={(e) => onUpdateSyncState({ stylePrompt: e.target.value })}
                    placeholder="Genre, vocal timbre, instrumentation, groove, mix character…"
                    className="w-full rounded-lg border border-[#252C3B] bg-[#121620] px-3 py-2.5 text-xs leading-relaxed text-[#E6E9EF] outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-[#E6E9EF]">Music Output &amp; Sync</h2>
                    <select
                      aria-label="Active music generator model"
                      value={
                        syncState.activeMusicModelId === '__auto__'
                          ? '__auto__'
                          : syncState.activeMusicModelId || musicModels[0]?.id || '__auto__'
                      }
                      onChange={(e) => onUpdateSyncState({ activeMusicModelId: e.target.value || null })}
                      className="max-w-[165px] rounded border border-[#2C3546] bg-[#121620] px-1.5 py-1 text-[10px] text-[#C5CCD8] outline-none"
                    >
                      <option value="__auto__">Auto-Route by Capability</option>
                      {musicModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ·{' '}
                          {formatModalityIoText(m.inputModalities, m.outputModalities, m.modelId, {
                            providerId: m.byokProviderId,
                            protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
                          })}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyRole !== null || busyTask !== null}
                      onClick={handleMakeMusic}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap"
                    >
                      {busyRole === 'music' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Music2 className="h-3.5 w-3.5" />}
                      Generate to Timeline
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyBundle}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#121620] px-3 py-2 text-xs text-[#D5DAE3] hover:border-emerald-500/50 whitespace-nowrap"
                    >
                      {copiedBundle ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      Bundle
                    </button>
                  </div>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragActive(false);
                      handleImportFile(e.dataTransfer.files?.[0]);
                    }}
                    className={`flex items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 text-[11px] transition-colors ${
                      dragActive ? 'border-emerald-400 bg-emerald-500/10' : 'border-[#2C3546] bg-[#0F131C]'
                    }`}
                  >
                    <span className="text-[#8B95A7] truncate">Drop WAV/MP3/FLAC to timeline</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a"
                      className="hidden"
                      onChange={(e) => handleImportFile(e.target.files?.[0])}
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href="https://acemusic.ai/create/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#9AA6BA] hover:text-emerald-400"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        disabled={importingFile}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded border border-[#2C3546] bg-[#161C28] px-2 py-1 font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-50"
                      >
                        {importingFile ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                        Browse
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            {/* Right Column: Full Lyric Perfecting Toolkit */}
            <div className="lg:col-span-5 lg:sticky lg:top-6">
              <LyricToolkitPanel
                lyrics={syncState.instrumental ? '' : syncState.lyrics}
                moodTheme={syncState.moodTheme}
                bpm={projectBpm}
                activeLyricsModel={activeLyricsModel}
                canAutoRoute={canAutoRoute}
                busyTask={busyTask}
                aiOutput={aiOutput}
                onRunAiTask={handleRunToolkitTask}
                onClearAiOutput={() => setAiOutput(null)}
                onInsertText={handleAppendText}
                onReplaceLyrics={(next) => {
                  onUpdateSyncState({ lyrics: next, instrumental: false });
                  onNotify('Applied polished lyrics to editor.');
                }}
                onOpenSettings={onOpenSettings}
                onNotify={onNotify}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
