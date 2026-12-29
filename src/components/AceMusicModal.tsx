import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Cpu,
  ExternalLink,
  Globe,
  Loader2,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  extractModalitiesFromPayload,
  formatModalityIoVerbose,
  type ModelModality,
} from '../utils/modelModalities';

export type AceStepTaskType = 'text2music' | 'cover' | 'repaint' | 'extract';
export type AceStepAudioFormat = 'wav' | 'mp3' | 'flac';
export type AceConnectionMode = 'web' | 'local' | 'cloud';

export interface OnlineAceModel {
  id: string;
  name: string;
  description: string;
  maxDurationSec?: number;
  capabilities: string[];
  huggingFaceRepo?: string;
  parameters?: string;
  defaultSteps?: number;
  defaultGuidanceScale?: number;
  defaultShift?: number;
  supportsCfg?: boolean;
  supportedTasks?: AceStepTaskType[];
  vramHint?: string;
  tier?: 'xl-turbo' | 'xl-sft' | 'xl-base' | 'cloud';
  inputModalities?: ModelModality[];
  outputModalities?: ModelModality[];
}

export interface AceMusicStatusState {
  connected: boolean;
  source: 'session' | 'env' | 'none';
  providerId: 'acemusic' | 'acedata';
  baseUrl: string;
  models: OnlineAceModel[];
  error?: string;
}

interface AceMusicModalProps {
  open: boolean;
  status: AceMusicStatusState;
  sessionId: string | null;
  projectBpm: number;
  projectKey: string;
  activeClipLyrics: string;
  onClose: () => void;
  onOpenAceMusicPage?: () => void;
  onSessionChange: (sessionId: string | null, nextStatus: AceMusicStatusState) => void;
  onRefreshStatus: (overrideSessionId?: string | null) => Promise<void>;
  onImportGeneratedAudio: (audioBlob: Blob, trackName: string) => Promise<void>;
}

const FALLBACK_XL_MODELS: OnlineAceModel[] = [
  {
    id: 'acestep-v15-xl-turbo',
    name: 'ACE-Step 1.5 XL Turbo',
    description: 'Distilled 4B DiT model for fast 8-step generation with baked-in guidance (CFG locked to 1.0).',
    huggingFaceRepo: 'ACE-Step/acestep-v15-xl-turbo',
    parameters: '4B DiT',
    maxDurationSec: 240,
    defaultSteps: 8,
    defaultGuidanceScale: 1.0,
    defaultShift: 3.0,
    supportsCfg: false,
    supportedTasks: ['text2music'],
    vramHint: '12–20 GB VRAM',
    tier: 'xl-turbo',
    capabilities: ['Text-to-Music', 'Lyrics', '8-Step Fast'],
    inputModalities: ['text'],
    outputModalities: ['audio'],
  },
  {
    id: 'acestep-v15-xl-sft',
    name: 'ACE-Step 1.5 XL SFT',
    description: 'Supervised fine-tuned 4B DiT model for studio-grade vocal clarity, mix balance, and dynamic phrasing.',
    huggingFaceRepo: 'ACE-Step/acestep-v15-xl-sft',
    parameters: '4B DiT',
    maxDurationSec: 240,
    defaultSteps: 50,
    defaultGuidanceScale: 7.0,
    defaultShift: 3.0,
    supportsCfg: true,
    supportedTasks: ['text2music'],
    vramHint: '16–24 GB VRAM',
    tier: 'xl-sft',
    capabilities: ['Text-to-Music', 'Lyrics', 'Studio CFG'],
    inputModalities: ['text'],
    outputModalities: ['audio'],
  },
  {
    id: 'acestep-v15-xl-base',
    name: 'ACE-Step 1.5 XL Base',
    description: 'Full foundation 4B DiT model unlocking covers, section repainting, and stem extraction workflows.',
    huggingFaceRepo: 'ACE-Step/acestep-v15-xl-base',
    parameters: '4B DiT',
    maxDurationSec: 240,
    defaultSteps: 50,
    defaultGuidanceScale: 7.0,
    defaultShift: 3.0,
    supportsCfg: true,
    supportedTasks: ['text2music', 'cover', 'repaint', 'extract'],
    vramHint: '16–24 GB VRAM',
    tier: 'xl-base',
    capabilities: ['Text-to-Music', 'Cover', 'Repaint', 'Extract'],
    inputModalities: ['text', 'audio'],
    outputModalities: ['audio'],
  },
];

const LANGUAGE_CODES: { code: string; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'it', label: 'Italian' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'de', label: 'German' },
];

const TASK_OPTIONS: { id: AceStepTaskType; label: string; requiresBase: boolean }[] = [
  { id: 'text2music', label: 'Text to Music', requiresBase: false },
  { id: 'cover', label: 'Cover / Style Transfer', requiresBase: true },
  { id: 'repaint', label: 'Section Repaint', requiresBase: true },
  { id: 'extract', label: 'Stem Extract', requiresBase: true },
];

const LOCAL_START_CMD = 'uv run acestep-api';
const DEFAULT_LOCAL_URL = 'http://localhost:8001';
const ACEMUSIC_CREATE_URL = 'https://acemusic.ai/create/';

function sanitizeLocalBaseUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '').replace(/\/v1$/i, '');
  } catch {
    return null;
  }
}

function isTurboModelId(id: string): boolean {
  return /turbo/i.test(id);
}

function extractLocalAudioUrl(payload: unknown, baseUrl: string): string | null {
  const root = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const dataField = root.data;
  const entry = Array.isArray(dataField)
    ? ((dataField[0] || {}) as Record<string, unknown>)
    : ((dataField && typeof dataField === 'object' ? dataField : root) as Record<string, unknown>);

  const candidates: unknown[] = [entry.audio_url, entry.output_url, entry.url];
  if (Array.isArray(entry.audio_urls)) candidates.push(...entry.audio_urls);
  if (Array.isArray(entry.files)) {
    for (const f of entry.files) {
      if (typeof f === 'string') candidates.push(f);
      else if (f && typeof f === 'object') {
        const fo = f as Record<string, unknown>;
        candidates.push(fo.url, fo.file, fo.audio_url);
      }
    }
  }
  if (Array.isArray(entry.result)) {
    for (const r of entry.result) {
      if (r && typeof r === 'object') {
        const ro = r as Record<string, unknown>;
        candidates.push(ro.file, ro.url, ro.audio_url);
      }
    }
  } else if (typeof entry.result === 'string') {
    try {
      const parsed = JSON.parse(entry.result) as unknown;
      if (Array.isArray(parsed)) {
        for (const r of parsed) {
          if (r && typeof r === 'object') {
            const ro = r as Record<string, unknown>;
            candidates.push(ro.file, ro.url, ro.audio_url);
          }
        }
      }
    } catch {
      // ignore non-JSON string
    }
  }

  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const trimmed = c.trim();
    if (!trimmed) continue;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('/')) {
      return `${baseUrl}${trimmed}`;
    }
  }
  return null;
}

export const AceMusicModal: React.FC<AceMusicModalProps> = ({
  open,
  status,
  sessionId,
  projectBpm,
  projectKey,
  activeClipLyrics,
  onClose,
  onOpenAceMusicPage,
  onSessionChange,
  onRefreshStatus,
  onImportGeneratedAudio,
}) => {
  const [mode, setMode] = useState<AceConnectionMode>(() => (status.connected ? 'cloud' : 'web'));
  const [catalogModels, setCatalogModels] = useState<OnlineAceModel[]>(FALLBACK_XL_MODELS);

  // Cloud API state (session-memory Bearer token only; never browser storage)
  const [providerId, setProviderId] = useState<'acemusic' | 'acedata'>(
    status.providerId === 'acemusic' ? 'acedata' : status.providerId || 'acedata'
  );
  const [tokenInput, setTokenInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Local Linux acestep-api state
  const [localUrl, setLocalUrl] = useState(DEFAULT_LOCAL_URL);
  const [localStatus, setLocalStatus] = useState<'idle' | 'checking' | 'online' | 'offline'>('idle');
  const [localError, setLocalError] = useState<string | null>(null);
  const [localModels, setLocalModels] = useState<OnlineAceModel[]>([]);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // acemusic.ai/create/ bridge state
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ACE-Step v1.5 XL generation parameters
  const [selectedModelId, setSelectedModelId] = useState<string>('acestep-v15-xl-turbo');
  const [prompt, setPrompt] = useState('modern indie-pop vocal track with warm analog synths and crisp drums');
  const [lyrics, setLyrics] = useState('');
  const [instrumental, setInstrumental] = useState(false);
  const [taskType, setTaskType] = useState<AceStepTaskType>('text2music');
  const [durationSeconds, setDurationSeconds] = useState(30);
  const [language, setLanguage] = useState('en');
  const [audioFormat, setAudioFormat] = useState<AceStepAudioFormat>('wav');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [inferenceSteps, setInferenceSteps] = useState(8);
  const [guidanceScale, setGuidanceScale] = useState(1.0);
  const [shift, setShift] = useState(3.0);
  const [seed, setSeed] = useState(-1);
  const [thinking, setThinking] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [jobStage, setJobStage] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);

  const pollTimerRef = useRef<number | null>(null);

  // Fetch canonical ACE-Step 1.5 XL catalog when opened
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch('/api/acemusic/catalog')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.models) && data.models.length > 0) {
          setCatalogModels(data.models);
        }
      })
      .catch(() => {
        // Keep built-in fallback XL catalog when offline
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Switch to cloud tab automatically when an account connects
  useEffect(() => {
    if (status.connected) {
      setMode('cloud');
    }
  }, [status.connected]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  // Merge official XL catalog with any live discovered models (deduped by id)
  const availableModels = useMemo(() => {
    const map = new Map<string, OnlineAceModel>();
    for (const m of catalogModels) map.set(m.id, m);
    const liveList = mode === 'local' ? localModels : mode === 'cloud' ? status.models : [];
    for (const m of liveList) {
      const existing = map.get(m.id);
      map.set(m.id, existing ? { ...existing, ...m } : m);
    }
    return Array.from(map.values());
  }, [catalogModels, localModels, status.models, mode]);

  const isAutoModel = mode === 'cloud' && selectedModelId === 'auto';
  const activeModel = useMemo(
    () =>
      isAutoModel
        ? availableModels[0] || FALLBACK_XL_MODELS[0]
        : availableModels.find((m) => m.id === selectedModelId) ||
          availableModels[0] ||
          FALLBACK_XL_MODELS[0],
    [availableModels, selectedModelId, isAutoModel]
  );

  const isTurbo = !isAutoModel && (activeModel.supportsCfg === false || isTurboModelId(activeModel.id));
  const supportsBaseTasks =
    isAutoModel ||
    !activeModel.supportedTasks ||
    activeModel.supportedTasks.includes('cover') ||
    activeModel.id.toLowerCase().includes('base');

  const formattedBridgePrompt = useMemo(() => {
    const effectiveLyrics = instrumental ? '[Instrumental]' : lyrics.trim();
    const lines = [
      `Model: ${activeModel.name} (${activeModel.id})`,
      `Task: ${taskType}`,
      `Style: ${prompt.trim() || '(none)'}`,
      `BPM: ${projectBpm} | Key: ${projectKey} | Duration: ${durationSeconds}s | Language: ${language}`,
      `Settings: steps=${inferenceSteps}, cfg=${isTurbo ? '1.0 (locked)' : guidanceScale.toFixed(1)}, shift=${shift.toFixed(1)}, seed=${seed}, thinking=${thinking ? 'on' : 'off'}, format=${audioFormat}`,
    ];
    if (effectiveLyrics) {
      lines.push('', 'Lyrics:', effectiveLyrics);
    }
    return lines.join('\n');
  }, [
    activeModel,
    taskType,
    prompt,
    lyrics,
    instrumental,
    projectBpm,
    projectKey,
    durationSeconds,
    language,
    inferenceSteps,
    isTurbo,
    guidanceScale,
    shift,
    seed,
    thinking,
    audioFormat,
  ]);

  if (!open) return null;

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setGenerating(false);
    setJobStage(null);
  };

  const handleSelectModel = (model: OnlineAceModel) => {
    setSelectedModelId(model.id);
    const turbo = model.supportsCfg === false || isTurboModelId(model.id);
    setInferenceSteps(model.defaultSteps ?? (turbo ? 8 : 50));
    setGuidanceScale(turbo ? 1.0 : (model.defaultGuidanceScale ?? 7.0));
    setShift(model.defaultShift ?? 3.0);
    if (model.supportedTasks && !model.supportedTasks.includes(taskType)) {
      setTaskType('text2music');
    }
  };

  const authHeaders = (): Record<string, string> =>
    sessionId ? { Authorization: `Bearer ${sessionId}` } : {};

  const copyText = async (text: string, setFlag: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      window.setTimeout(() => setFlag(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted iframe contexts
    }
  };

  // --- Mode 1: acemusic.ai/create/ audio file import ---
  const handleImportFile = async (file: File | null | undefined) => {
    if (!file) return;
    setGenError(null);
    setImportingFile(true);
    try {
      const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'ACE-Step XL';
      await onImportGeneratedAudio(file, `ACE XL · ${baseName}`);
      onClose();
    } catch (err: unknown) {
      setGenError(err instanceof Error ? err.message : 'Failed to decode imported audio file.');
    } finally {
      setImportingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // --- Mode 2: Local Linux acestep-api health & model check ---
  const handleCheckLocalServer = async () => {
    const cleaned = sanitizeLocalBaseUrl(localUrl);
    if (!cleaned) {
      setLocalStatus('offline');
      setLocalError('Enter a valid http:// or https:// URL (e.g. http://localhost:8001).');
      return;
    }

    setLocalStatus('checking');
    setLocalError(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const healthRes = await fetch(`${cleaned}/health`, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!healthRes.ok) {
        setLocalStatus('offline');
        setLocalError(`Server responded with HTTP ${healthRes.status} at ${cleaned}/health.`);
        return;
      }
      setLocalStatus('online');

      // Best-effort live model list discovery
      try {
        const modelsRes = await fetch(`${cleaned}/v1/models`);
        if (modelsRes.ok) {
          const json = (await modelsRes.json()) as { data?: unknown[]; models?: unknown[] };
          const list = Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : [];
          const parsed: OnlineAceModel[] = [];
          for (const item of list) {
            if (typeof item === 'string' && item.trim()) {
              const id = item.trim();
              const modalities = extractModalitiesFromPayload({ id }, { protocol: 'acestep' });
              parsed.push({
                id,
                name: id,
                description: 'Loaded on local acestep-api server',
                capabilities: ['Local'],
                inputModalities: modalities.inputModalities,
                outputModalities: modalities.outputModalities,
              });
            } else if (item && typeof item === 'object') {
              const rec = item as Record<string, unknown>;
              const id = String(rec.id || rec.model || rec.name || '').trim();
              if (!id) continue;
              const modalities = extractModalitiesFromPayload({ ...rec, id }, { protocol: 'acestep' });
              parsed.push({
                id,
                name: String(rec.name || id).trim(),
                description: String(rec.description || 'Loaded on local acestep-api server').slice(0, 160),
                capabilities: ['Local'],
                inputModalities: modalities.inputModalities,
                outputModalities: modalities.outputModalities,
              });
            }
          }
          setLocalModels(parsed);
        }
      } catch {
        // Optional endpoint; XL catalog remains usable
      }
    } catch {
      window.clearTimeout(timer);
      setLocalStatus('offline');
      setLocalError(
        `Could not reach ${cleaned}. Start it on your Linux machine with "${LOCAL_START_CMD}" and allow browser CORS.`
      );
    }
  };

  // --- Mode 3: Cloud API account connect / disconnect ---
  const handleConnectCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) {
      setAuthError('Enter your account API token.');
      return;
    }

    setConnecting(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/acemusic/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: cleaned, providerId }),
      });
      const data = await res.json();
      setTokenInput('');

      if (!res.ok) {
        setAuthError(data.error || 'Could not verify account token.');
        return;
      }

      const nextStatus: AceMusicStatusState = {
        connected: true,
        source: 'session',
        providerId: data.providerId || providerId,
        baseUrl: data.baseUrl || '',
        models: Array.isArray(data.models) ? data.models : [],
      };
      onSessionChange(data.sessionId || null, nextStatus);
      if (nextStatus.models.length > 0) {
        setSelectedModelId(nextStatus.models[0].id);
      }
    } catch {
      setTokenInput('');
      setAuthError('Network error while connecting to the server proxy.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectCloud = async () => {
    setAuthError(null);
    try {
      await fetch('/api/acemusic/disconnect', {
        method: 'POST',
        headers: authHeaders(),
      });
    } catch {
      // Ignore transient disconnect error
    }
    onSessionChange(null, {
      connected: false,
      source: 'none',
      providerId,
      baseUrl: providerId === 'acedata' ? 'https://api.acedata.cloud' : 'https://api.acemusic.ai',
      models: [],
    });
  };

  const handleRefreshCloud = async () => {
    setRefreshing(true);
    setAuthError(null);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  };

  // --- Polling helpers ---
  const pollCloudTask = (taskId: string, modelLabel: string, attempts = 0) => {
    if (attempts > 90) {
      stopPolling();
      setGenError('Timed out waiting for ACE-Step generation task to complete.');
      return;
    }

    pollTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/acemusic/task', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders(),
          },
          body: JSON.stringify({ taskId }),
        });
        const data = await res.json();
        if (!res.ok) {
          stopPolling();
          setGenError(data.error || 'Failed to poll generation job.');
          return;
        }

        if (data.status === 'succeeded') {
          const audioUrl = Array.isArray(data.audioUrls) ? data.audioUrls[0] : '';
          if (!audioUrl) {
            stopPolling();
            setGenError('Task completed without returning a downloadable audio URL.');
            return;
          }

          setJobStage('Downloading generated audio stem…');
          const audioRes = await fetch(`/api/acemusic/audio?url=${encodeURIComponent(audioUrl)}`, {
            headers: authHeaders(),
          });
          if (!audioRes.ok) {
            const errBody = await audioRes.json().catch(() => ({}));
            stopPolling();
            setGenError(errBody.error || `Audio download failed (HTTP ${audioRes.status}).`);
            return;
          }

          const blob = await audioRes.blob();
          await onImportGeneratedAudio(blob, `ACE XL · ${modelLabel}`);
          stopPolling();
          onClose();
          return;
        }

        if (data.status === 'failed') {
          stopPolling();
          setGenError(data.error || 'Upstream generation task failed.');
          return;
        }

        setJobStage(data.status === 'queued' ? 'Queued on cloud API…' : `Rendering with ${modelLabel}…`);
        pollCloudTask(taskId, modelLabel, attempts + 1);
      } catch {
        stopPolling();
        setGenError('Network error while checking task status.');
      }
    }, 2500);
  };

  const pollLocalTask = (baseUrl: string, jobId: string, modelLabel: string, attempts = 0) => {
    if (attempts > 180) {
      stopPolling();
      setGenError('Timed out waiting for local acestep-api job to finish.');
      return;
    }

    pollTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch(`${baseUrl}/v1/jobs/${encodeURIComponent(jobId)}`);
        if (!res.ok) {
          stopPolling();
          setGenError(`Local job poll failed (HTTP ${res.status}).`);
          return;
        }
        const json = (await res.json()) as Record<string, unknown>;
        const dataObj = (json.data && typeof json.data === 'object' ? json.data : json) as Record<string, unknown>;
        const statusText = String(dataObj.status ?? json.status ?? '').toLowerCase();

        if (statusText === 'completed' || statusText === 'succeeded' || statusText === 'success' || statusText === 'done' || dataObj.status === 1) {
          const audioUrl = extractLocalAudioUrl(json, baseUrl);
          if (!audioUrl) {
            stopPolling();
            setGenError('Local job completed without returning an audio file URL.');
            return;
          }
          setJobStage('Loading audio stem from local server…');
          const audioRes = await fetch(audioUrl);
          if (!audioRes.ok) {
            stopPolling();
            setGenError(`Failed to fetch audio from ${audioUrl} (HTTP ${audioRes.status}).`);
            return;
          }
          const blob = await audioRes.blob();
          await onImportGeneratedAudio(blob, `ACE XL · ${modelLabel}`);
          stopPolling();
          onClose();
          return;
        }

        if (statusText === 'failed' || statusText === 'error' || statusText === 'cancelled' || dataObj.status === 2) {
          stopPolling();
          setGenError(String(dataObj.error || dataObj.message || json.error || 'Local generation failed.'));
          return;
        }

        setJobStage(statusText === 'queued' || statusText === 'pending' ? 'Queued on local GPU…' : `Synthesizing on local ${modelLabel}…`);
        pollLocalTask(baseUrl, jobId, modelLabel, attempts + 1);
      } catch {
        stopPolling();
        setGenError('Lost connection to local acestep-api server while polling.');
      }
    }, 2000);
  };

  // --- Submit generation (Local Linux or Cloud API) ---
  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'web') return;

    setGenError(null);
    const modelId = isAutoModel ? 'auto' : activeModel.id;
    const modelLabel = isAutoModel ? 'Auto-Route (ACE XL)' : activeModel.name.replace(/^ACE-Step\s*/i, '');
    const effectiveLyrics = instrumental ? '[Instrumental]' : lyrics.trim();
    const effectiveCfg = isTurbo ? 1.0 : guidanceScale;

    if (mode === 'local') {
      const cleanedBase = sanitizeLocalBaseUrl(localUrl);
      if (!cleanedBase) {
        setGenError('Enter a valid local server URL (e.g. http://localhost:8001).');
        return;
      }

      setGenerating(true);
      setJobStage(`Submitting ${modelLabel} job to ${cleanedBase}…`);
      try {
        const res = await fetch(`${cleanedBase}/v1/music/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: modelId,
            prompt: prompt.trim(),
            caption: prompt.trim(),
            lyrics: effectiveLyrics,
            bpm: projectBpm,
            key_scale: projectKey,
            audio_duration: durationSeconds,
            vocal_language: language,
            task_type: taskType,
            inference_steps: inferenceSteps,
            guidance_scale: effectiveCfg,
            shift,
            seed,
            thinking,
            audio_format: audioFormat,
          }),
        });

        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          stopPolling();
          setGenError(String(json.error || json.detail || json.message || `Local server returned HTTP ${res.status}.`));
          return;
        }

        // Support synchronous direct audio URL responses as well as async job polling
        const immediateUrl = extractLocalAudioUrl(json, cleanedBase);
        if (immediateUrl) {
          setJobStage('Loading audio stem from local server…');
          const audioRes = await fetch(immediateUrl);
          if (!audioRes.ok) {
            stopPolling();
            setGenError(`Failed to fetch audio from ${immediateUrl}.`);
            return;
          }
          const blob = await audioRes.blob();
          await onImportGeneratedAudio(blob, `ACE XL · ${modelLabel}`);
          stopPolling();
          onClose();
          return;
        }

        const dataObj = (json.data && typeof json.data === 'object' ? json.data : json) as Record<string, unknown>;
        const jobId = String(dataObj.job_id || dataObj.task_id || dataObj.id || '').trim();
        if (!jobId) {
          stopPolling();
          setGenError('Local server did not return a job_id or audio URL.');
          return;
        }

        setLocalStatus('online');
        setJobStage('Job queued on local GPU. Waiting for render…');
        pollLocalTask(cleanedBase, jobId, modelLabel);
      } catch {
        stopPolling();
        setGenError(
          `Could not reach ${cleanedBase}. Start "${LOCAL_START_CMD}" on your Linux machine and check CORS settings.`
        );
      }
      return;
    }

    // Cloud API mode via server proxy
    setJobStage(`Submitting ${modelLabel} job…`);
    setGenerating(true);
    try {
      const res = await fetch('/api/acemusic/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          model: modelId,
          prompt: prompt.trim(),
          lyrics: effectiveLyrics,
          instrumental,
          bpm: projectBpm,
          keySignature: projectKey,
          durationSeconds,
          language,
          taskType,
          inferenceSteps,
          guidanceScale: effectiveCfg,
          shift,
          seed,
          thinking,
          audioFormat,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        stopPolling();
        setGenError(data.error || 'Generation request failed.');
        return;
      }

      setJobStage('Task queued. Waiting for audio render…');
      pollCloudTask(data.taskId, modelLabel);
    } catch {
      stopPolling();
      setGenError('Could not reach server proxy.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#2C3546] bg-[#121620] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#252C3B] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <div>
              <h2 className="font-display text-sm font-semibold text-[#E6E9EF]">
                ACE-Step v1.5 XL · acemusic.ai
              </h2>
              <p className="text-[10px] text-[#7F8B9F]">
                4B DiT singing &amp; music engine — Turbo, SFT &amp; Base checkpoints
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-[#8B95A7] hover:bg-[#1E2431] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 border-b border-[#252C3B] bg-[#0F131B] px-3 pt-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode('web');
              setGenError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-t-lg border border-b-0 px-3 py-2 text-[11px] font-medium transition-colors ${
              mode === 'web'
                ? 'border-[#2C3546] bg-[#121620] text-emerald-400'
                : 'border-transparent text-[#8B95A7] hover:text-[#E6E9EF]'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>acemusic.ai/create</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('local');
              setGenError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-t-lg border border-b-0 px-3 py-2 text-[11px] font-medium transition-colors ${
              mode === 'local'
                ? 'border-[#2C3546] bg-[#121620] text-emerald-400'
                : 'border-transparent text-[#8B95A7] hover:text-[#E6E9EF]'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>Local Linux</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('cloud');
              setGenError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-t-lg border border-b-0 px-3 py-2 text-[11px] font-medium transition-colors ${
              mode === 'cloud'
                ? 'border-[#2C3546] bg-[#121620] text-emerald-400'
                : 'border-transparent text-[#8B95A7] hover:text-[#E6E9EF]'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span>Cloud API</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs text-[#C5CCD8]">
          {/* Mode-Specific Connection Panel */}
          {mode === 'web' && (
            <div className="rounded-lg border border-[#252C3B] bg-[#161B26] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 max-w-md">
                  <div className="font-medium text-[#E6E9EF]">acemusic.ai/create/ Studio Bridge</div>
                  <p className="text-[11px] text-[#8B95A7] leading-relaxed">
                    The legacy public <code className="text-[#C5CCD8]">api.acemusic.ai</code> API endpoint has been retired (HTTP 410). Copy your formatted ACE-Step v1.5 XL prompt below, render on acemusic.ai/create/, then drop the downloaded stem straight onto your timeline.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onOpenAceMusicPage && (
                    <button
                      type="button"
                      onClick={onOpenAceMusicPage}
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      Open as Page
                    </button>
                  )}
                  <a
                    href={ACEMUSIC_CREATE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500"
                  >
                    Open acemusic.ai/create
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          )}

          {mode === 'local' && (
            <div className="rounded-lg border border-[#252C3B] bg-[#161B26] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {localStatus === 'online' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Cpu className="h-4 w-4 text-[#8B95A7] shrink-0" />
                  )}
                  <div>
                    <div className="font-medium text-[#E6E9EF]">
                      {localStatus === 'online' ? 'Local acestep-api Reachable' : 'Self-Hosted Linux Server'}
                    </div>
                    <div className="text-[11px] text-[#8B95A7]">
                      Runs directly from your browser to your GPU (<code className="text-[#C5CCD8]">POST /v1/music/generate</code>)
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(LOCAL_START_CMD, setCopiedCmd)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1 font-mono text-[10px] text-[#E6E9EF] hover:border-emerald-500/60"
                >
                  {copiedCmd ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3 text-[#8B95A7]" />}
                  {LOCAL_START_CMD}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={localUrl}
                  onChange={(e) => {
                    setLocalUrl(e.target.value);
                    setLocalStatus('idle');
                    setLocalError(null);
                  }}
                  placeholder="http://localhost:8001"
                  className="flex-1 rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleCheckLocalServer}
                  disabled={localStatus === 'checking'}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#1E2636] border border-[#2C3546] px-3.5 py-1.5 text-xs font-medium text-[#E6E9EF] hover:bg-[#273146] disabled:opacity-50"
                >
                  {localStatus === 'checking' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Check Server
                </button>
              </div>

              {localError && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  {localError}
                </div>
              )}

              <p className="text-[10px] text-[#7F8B9F]">
                Requires local ACE-Step 1.5 XL weights downloaded on Linux ({activeModel.huggingFaceRepo || 'ACE-Step/acestep-v15-xl-turbo'}). Requests go directly from your browser to the URL above with CORS enabled.
              </p>
            </div>
          )}

          {mode === 'cloud' && (
            <div className="rounded-lg border border-[#252C3B] bg-[#161B26] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {status.connected ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Cloud className="h-4 w-4 text-[#8B95A7] shrink-0" />
                  )}
                  <div>
                    <div className="font-medium text-[#E6E9EF]">
                      {status.connected ? 'Cloud Account Connected' : 'Connect Compatible Cloud Endpoint'}
                    </div>
                    <div className="text-[11px] text-[#8B95A7]">
                      {status.connected
                        ? `${status.baseUrl} · ${status.source === 'env' ? 'Server secret configured' : 'Session memory only'}`
                        : 'Use an Ace Data Cloud token or compatible ACE-Step API gateway.'}
                    </div>
                  </div>
                </div>

                {status.connected && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRefreshCloud}
                      disabled={refreshing}
                      className="flex items-center gap-1 rounded-md border border-[#2C3546] bg-[#1E2534] px-2.5 py-1 text-[11px] text-[#E6E9EF] hover:bg-[#273044] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                    {status.source === 'session' && (
                      <button
                        type="button"
                        onClick={handleDisconnectCloud}
                        className="flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                      >
                        <LogOut className="h-3 w-3" />
                        Disconnect
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!status.connected && (
                <form onSubmit={handleConnectCloud} className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label className="text-[11px] text-[#8B95A7]">
                      <span className="mb-1 block font-medium text-[#C5CCD8]">Service Endpoint</span>
                      <select
                        value={providerId}
                        onChange={(e) => setProviderId(e.target.value as 'acemusic' | 'acedata')}
                        className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 text-xs text-[#E6E9EF] outline-none"
                      >
                        <option value="acedata">api.acedata.cloud</option>
                        <option value="acemusic">api.acemusic.ai (legacy)</option>
                      </select>
                    </label>
                    <label className="sm:col-span-2 text-[11px] text-[#8B95A7]">
                      <span className="mb-1 block font-medium text-[#C5CCD8]">API Token</span>
                      <input
                        type="password"
                        autoComplete="off"
                        value={tokenInput}
                        onChange={(e) => setTokenInput(e.target.value)}
                        placeholder="Paste Bearer token…"
                        className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-1.5 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                      />
                    </label>
                  </div>

                  {providerId === 'acemusic' && (
                    <div className="flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>
                        <code className="text-amber-100">api.acemusic.ai</code> currently returns HTTP 410 (retired endpoint). Use the <strong>acemusic.ai/create</strong> tab or <strong>Local Linux</strong> mode instead.
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-[#7F8B9F]">
                      Held in temporary server session memory only (never saved to browser storage).
                    </span>
                    <button
                      type="submit"
                      disabled={connecting}
                      className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 shrink-0"
                    >
                      {connecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Cloud className="h-3.5 w-3.5" />}
                      {connecting ? 'Verifying…' : 'Connect Account'}
                    </button>
                  </div>
                </form>
              )}

              {(authError || status.error) && (
                <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
                  {authError || status.error}
                </div>
              )}
            </div>
          )}

          {/* Model Picker: ACE-Step v1.5 XL Family */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-[#E6E9EF]">ACE-Step v1.5 XL Model</h3>
              <div className="flex items-center gap-2">
                {mode === 'cloud' && (
                  <button
                    type="button"
                    onClick={() => setSelectedModelId(isAutoModel ? availableModels[0]?.id || 'acestep-v15-xl-turbo' : 'auto')}
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      isAutoModel
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
                        : 'border-[#2C3546] bg-[#141923] text-[#9AA6BA] hover:text-[#E6E9EF]'
                    }`}
                  >
                    Auto-Route by Capability
                  </button>
                )}
                <span className="font-mono text-[10px] text-[#7F8B9F] tabular-nums">
                  {availableModels.length} available
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {availableModels.map((m) => {
                const active = !isAutoModel && m.id === activeModel.id;
                const stepsLabel = m.defaultSteps ? `${m.defaultSteps} steps` : null;
                const cfgLabel = m.supportsCfg === false ? 'CFG 1.0' : m.defaultGuidanceScale ? `CFG ${m.defaultGuidanceScale}` : null;
                const ioLabel = formatModalityIoVerbose(
                  m.inputModalities,
                  m.outputModalities,
                  m.id,
                  { protocol: 'acestep', supportedTasks: m.supportedTasks }
                );
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => handleSelectModel(m)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-emerald-500/70 bg-emerald-500/10'
                        : 'border-[#252C3B] bg-[#141923] hover:border-[#344057]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-medium text-[#E6E9EF]">{m.name}</span>
                      {m.parameters && (
                        <span className="shrink-0 font-mono text-[9px] text-emerald-400">{m.parameters}</span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[10px] text-[#7F8B9F]">{m.id}</div>
                    <div className="truncate font-mono text-[9px] text-[#A8B3C5] mt-0.5">{ioLabel}</div>
                    <p className="mt-1 line-clamp-2 text-[10px] text-[#8B95A7] leading-snug">{m.description}</p>
                    {(stepsLabel || cfgLabel || m.vramHint) && (
                      <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[9px] text-[#9AA6BA]">
                        {stepsLabel && <span>{stepsLabel}</span>}
                        {cfgLabel && <span>{cfgLabel}</span>}
                        {m.vramHint && <span>{m.vramHint}</span>}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Generation Controls */}
          <form onSubmit={handleGenerate} className="rounded-lg border border-[#252C3B] bg-[#141923] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-[#E6E9EF]">Prompt &amp; XL Synthesis Parameters</h3>
              <span className="font-mono text-[10px] text-[#8B95A7] tabular-nums">
                {projectBpm} BPM · {projectKey}
              </span>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#C5CCD8]">Style / Arrangement Prompt</label>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe genre, instrumentation, vocal tone, mood…"
                className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-1.5 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-[#C5CCD8]">Lyrics</label>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-[10px] text-[#9AA6BA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={instrumental}
                      onChange={(e) => setInstrumental(e.target.checked)}
                      className="rounded border-[#2C3546] accent-emerald-500"
                    />
                    Instrumental
                  </label>
                  {activeClipLyrics && !instrumental && (
                    <button
                      type="button"
                      onClick={() => setLyrics(activeClipLyrics)}
                      className="text-[10px] text-emerald-400 hover:underline"
                    >
                      Pull from active clip
                    </button>
                  )}
                </div>
              </div>
              <textarea
                rows={2}
                disabled={instrumental}
                value={instrumental ? '[Instrumental]' : lyrics}
                onChange={(e) => setLyrics(e.target.value)}
                placeholder="Paste lyrics or structure tags ([Verse], [Chorus])…"
                className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-1.5 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 disabled:opacity-50"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="text-[11px] text-[#8B95A7]">
                <span className="mb-1 block font-medium text-[#C5CCD8]">Task</span>
                <select
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as AceStepTaskType)}
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2 py-1.5 text-xs text-[#E6E9EF] outline-none"
                >
                  {TASK_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id} disabled={t.requiresBase && !supportsBaseTasks}>
                      {t.label}
                      {t.requiresBase && !supportsBaseTasks ? ' (Base)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[11px] text-[#8B95A7]">
                <span className="mb-1 block font-medium text-[#C5CCD8]">Duration</span>
                <select
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Number(e.target.value))}
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2 py-1.5 text-xs text-[#E6E9EF] outline-none"
                >
                  <option value={15}>15 seconds</option>
                  <option value={30}>30 seconds</option>
                  <option value={60}>60 seconds</option>
                  <option value={120}>120 seconds</option>
                  <option value={180}>180 seconds</option>
                  <option value={240}>240 seconds</option>
                </select>
              </label>
              <label className="text-[11px] text-[#8B95A7]">
                <span className="mb-1 block font-medium text-[#C5CCD8]">Language</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2 py-1.5 text-xs text-[#E6E9EF] outline-none"
                >
                  {LANGUAGE_CODES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[11px] text-[#8B95A7]">
                <span className="mb-1 block font-medium text-[#C5CCD8]">Format</span>
                <select
                  value={audioFormat}
                  onChange={(e) => setAudioFormat(e.target.value as AceStepAudioFormat)}
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2 py-1.5 text-xs text-[#E6E9EF] outline-none"
                >
                  <option value="wav">WAV</option>
                  <option value="flac">FLAC</option>
                  <option value="mp3">MP3</option>
                </select>
              </label>
            </div>

            {/* Collapsible Advanced XL Parameters */}
            <div className="border-t border-[#222938] pt-2.5">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between text-[11px] font-medium text-[#9AA6BA] hover:text-[#E6E9EF]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Advanced XL Parameters
                  <span className="font-mono text-[10px] text-[#7F8B9F]">
                    ({inferenceSteps} steps · CFG {isTurbo ? '1.0' : guidanceScale.toFixed(1)} · shift {shift.toFixed(1)})
                  </span>
                </span>
                {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>

              {showAdvanced && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="text-[11px] text-[#8B95A7]">
                    <span className="mb-1 block font-medium text-[#C5CCD8]">Inference Steps</span>
                    <input
                      type="number"
                      min={1}
                      max={isTurbo ? 20 : 120}
                      value={inferenceSteps}
                      onChange={(e) => setInferenceSteps(Math.max(1, Math.min(isTurbo ? 20 : 120, Number(e.target.value) || 8)))}
                      className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none"
                    />
                  </label>
                  <label className="text-[11px] text-[#8B95A7]">
                    <span className="mb-1 block font-medium text-[#C5CCD8]">
                      Guidance (CFG)
                    </span>
                    <input
                      type="number"
                      step={0.5}
                      min={1}
                      max={15}
                      disabled={isTurbo}
                      value={isTurbo ? 1.0 : guidanceScale}
                      onChange={(e) => setGuidanceScale(Math.max(1, Math.min(15, Number(e.target.value) || 7)))}
                      className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none disabled:opacity-45"
                    />
                    {isTurbo && <span className="mt-0.5 block text-[9px] text-[#7F8B9F]">Locked on Turbo</span>}
                  </label>
                  <label className="text-[11px] text-[#8B95A7]">
                    <span className="mb-1 block font-medium text-[#C5CCD8]">Flow Shift</span>
                    <input
                      type="number"
                      step={0.1}
                      min={0.5}
                      max={8}
                      value={shift}
                      onChange={(e) => setShift(Math.max(0.5, Math.min(8, Number(e.target.value) || 3)))}
                      className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none"
                    />
                  </label>
                  <label className="text-[11px] text-[#8B95A7]">
                    <span className="mb-1 block font-medium text-[#C5CCD8]">Seed (-1 random)</span>
                    <input
                      type="number"
                      value={seed}
                      onChange={(e) => setSeed(Math.round(Number(e.target.value)))}
                      className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none"
                    />
                  </label>
                  <label className="col-span-2 sm:col-span-4 inline-flex items-center gap-2 text-[11px] text-[#9AA6BA] cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={thinking}
                      onChange={(e) => setThinking(e.target.checked)}
                      className="rounded border-[#2C3546] accent-emerald-500"
                    />
                    Enable LM planner (<code className="text-[#C5CCD8]">thinking: true</code>) for structural arrangement &amp; lyric pacing
                  </label>
                </div>
              )}
            </div>

            {jobStage && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span>{jobStage}</span>
                </div>
                <button
                  type="button"
                  onClick={stopPolling}
                  className="text-[10px] underline hover:text-white shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}

            {genError && (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
                {genError}
              </div>
            )}

            {/* Mode-Specific Primary Actions */}
            {mode === 'web' ? (
              <div className="space-y-3 border-t border-[#222938] pt-3">
                <div className="rounded-md border border-[#252C3B] bg-[#0B0D11] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[10px] font-medium text-[#9AA6BA]">Ready-to-paste XL prompt</span>
                    <button
                      type="button"
                      onClick={() => copyText(formattedBridgePrompt, setCopiedPrompt)}
                      className="inline-flex items-center gap-1 text-[10px] text-emerald-400 hover:underline"
                    >
                      {copiedPrompt ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedPrompt ? 'Copied' : 'Copy XL Prompt'}
                    </button>
                  </div>
                  <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] text-[#C5CCD8]">
                    {formattedBridgePrompt}
                  </pre>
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
                    const file = e.dataTransfer.files?.[0];
                    handleImportFile(file);
                  }}
                  className={`flex flex-col sm:flex-row items-center justify-between gap-3 rounded-lg border border-dashed p-3.5 transition-colors ${
                    dragActive
                      ? 'border-emerald-400 bg-emerald-500/10'
                      : 'border-[#2C3546] bg-[#0F131B]'
                  }`}
                >
                  <div className="text-[11px] text-[#9AA6BA]">
                    <div className="font-medium text-[#E6E9EF]">Import rendered audio from acemusic.ai/create</div>
                    <div className="text-[10px] text-[#7F8B9F]">
                      Drop a <code className="text-[#C5CCD8]">.wav</code>, <code className="text-[#C5CCD8]">.mp3</code>, or <code className="text-[#C5CCD8]">.flac</code> file here to add it straight to the timeline.
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a"
                    className="hidden"
                    onChange={(e) => handleImportFile(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    disabled={importingFile}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 shrink-0"
                  >
                    {importingFile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                    {importingFile ? 'Importing…' : 'Import Audio File'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={generating || (mode === 'cloud' && !status.connected)}
                  className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-45"
                >
                  {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {generating
                    ? 'Rendering…'
                    : mode === 'local'
                      ? `Generate on Local ${activeModel.name.replace(/^ACE-Step\s*/i, '')}`
                      : 'Generate to Canvas'}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
