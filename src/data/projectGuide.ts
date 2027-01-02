export type GuideCategory =
  | 'workflow'
  | 'studio'
  | 'ai-skills'
  | 'security-data'
  | 'desktop-mobile'
  | 'shortcuts';

export interface GuideActionLink {
  label: string;
  target:
    | { kind: 'view'; view: 'home' | 'projects' | 'write' | 'studio' }
    | {
        kind: 'settings';
        category: 'models' | 'secrets' | 'workspace' | 'audio' | 'accounts' | 'data' | 'help';
      }
    | { kind: 'linux-modal' }
    | { kind: 'tutorial' };
}

export interface GuideTopic {
  id: string;
  category: GuideCategory;
  title: string;
  summary: string;
  keywords: string[];
  details: string[];
  tip?: string;
  action?: GuideActionLink;
}

export interface TutorialStep {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  actionLabel?: string;
  actionTarget?: GuideActionLink['target'];
}

export const GUIDE_CATEGORY_LABELS: Record<'all' | GuideCategory, string> = {
  all: 'All Topics',
  workflow: 'Workflow',
  studio: 'Studio & Audio',
  'ai-skills': 'AI & Role Skills',
  'security-data': 'Security & Data',
  'desktop-mobile': 'Desktop, Mobile & MCP',
  shortcuts: 'Shortcuts',
};

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to AIO Studio',
    subtitle: 'Your local-first AI singing and music workstation',
    description:
      'Everything works directly in your browser or desktop app—including playback, lyrics, piano roll editing, and WAV/MIDI export—even without an internet connection or API key.',
    highlights: [
      'Work privately with projects and audio stored locally on your device.',
      'Optionally connect cloud or local AI models whenever you want songwriting or audio help.',
      'Skip this guide anytime, or look up any feature later inside Settings → Help & Guide.',
    ],
  },
  {
    id: 'home-projects',
    title: 'Start a Song & Manage Projects',
    subtitle: 'Home and Projects keep every idea organized',
    description:
      'Use Home to turn a quick prompt or custom lyrics into a starter session. Open Projects to search, pin, archive, restore from 30-day Trash, or import .aceproj, MIDI, and audio files.',
    highlights: [
      'Choose Simple mode for a quick mood prompt or Custom mode for exact BPM, key, and lyrics.',
      'Import existing WAV, MP3, OGG, FLAC, or .mid files straight into a new or active song.',
      'Your work saves automatically in IndexedDB so large audio clips persist across reloads.',
    ],
    actionLabel: 'Open Home',
    actionTarget: { kind: 'view', view: 'home' },
  },
  {
    id: 'write-ai',
    title: 'Write Lyrics & Style Prompts',
    subtitle: 'Studio Sync & the Lyric Toolkit',
    description:
      'The Write view pairs your lyric drafts with rhyming, wordplay, and syllable tools. When you are ready, push lyrics straight onto the selected vocal clip’s notes.',
    highlights: [
      'Use the built-in Lyric Toolkit even offline for rhymes, syllables, and structure checks.',
      'Keep saved lyric snapshots so you can compare drafts without losing an older chorus.',
      'Assign compatible models and customize Role Skills in Settings to steer every AI assistant.',
    ],
    actionLabel: 'Open Write',
    actionTarget: { kind: 'view', view: 'write' },
  },
  {
    id: 'studio-timeline',
    title: 'Arrange, Edit & Export in Studio',
    subtitle: 'Multi-track timeline, piano roll, and real-time vocals',
    description:
      'Shape tracks and chord progressions on the arrangement canvas, then edit notes, lyrics, pitch curves, and vocal parameters in the bottom clip editor.',
    highlights: [
      'Use "-" to sustain a syllable across notes (melisma) and "BR." for natural breath marks.',
      'Blend two voices with VoiceMix or toggle Unison on choir tracks for wider harmonies.',
      'Export 16-bit stereo WAV mixes, Standard MIDI (.mid), or single-project .aceproj files.',
    ],
    actionLabel: 'Open Studio',
    actionTarget: { kind: 'view', view: 'studio' },
  },
  {
    id: 'settings-help',
    title: 'Configure Models, Privacy & Help',
    subtitle: 'Everything else lives inside Settings',
    description:
      'Connect any of 25 official providers, link local Ollama / LM Studio / ACE-Step servers, protect API keys in the encrypted Secret Store, and browse full documentation in Help & Guide.',
    highlights: [
      'API keys stay in session memory or inside your passphrase-locked AES-256-GCM Secret Store.',
      'Back up all projects, audio blobs, and settings with one-click export bundles.',
      'Come back to Settings → Help & Guide whenever you want to search or replay this walkthrough.',
    ],
    actionLabel: 'Open Help & Guide',
    actionTarget: { kind: 'settings', category: 'help' },
  },
];

export const KEYBOARD_SHORTCUTS: Array<{
  keys: string;
  action: string;
  context: string;
}> = [
  { keys: 'Space', action: 'Play or pause playback', context: 'Studio (outside text fields)' },
  { keys: 'Home', action: 'Jump playhead to start (bar 1)', context: 'Studio' },
  { keys: 'Ctrl / Cmd + Z', action: 'Undo last project edit', context: 'Studio' },
  { keys: 'Ctrl / Cmd + Shift + Z', action: 'Redo undone edit', context: 'Studio' },
  { keys: 'Ctrl / Cmd + Y', action: 'Redo undone edit', context: 'Studio' },
  { keys: 'Enter', action: 'Confirm inline project rename', context: 'Studio header' },
  { keys: 'Esc', action: 'Close dialog, rename, or tutorial', context: 'Global' },
];

export const GUIDE_TOPICS: GuideTopic[] = [
  {
    id: 'navigation-overview',
    category: 'workflow',
    title: 'Navigating AIO Studio (Home, Projects, Write, Studio, Settings)',
    summary: 'How the five workspace views fit together on desktop, tablet, and mobile.',
    keywords: ['home', 'projects', 'write', 'studio', 'settings', 'sidebar', 'tabs', 'navigation', 'mobile', 'overview'],
    details: [
      'Home is the front door for creating a new song from a mood prompt, custom lyrics, or quick file import.',
      'Projects stores your full library with Active, Draft, Ready, Archived, and 30-day Trash views plus search and sorting.',
      'Write is the dedicated lyric lab and Studio Sync view for drafting words, generating style prompts, and pushing lyrics onto vocal clips.',
      'Studio is the multi-track workstation with timeline, piano roll, pitch curves, voice controls, mixer, and export tools.',
      'Settings holds AI models, Role Skills, the encrypted Secret Store, workspace defaults, audio/MIDI setup, connected accounts, backups, and this Help & Guide.',
    ],
    action: { label: 'Go to Home', target: { kind: 'view', view: 'home' } },
  },
  {
    id: 'creating-projects',
    category: 'workflow',
    title: 'Creating & Importing Songs',
    summary: 'Start from a prompt, blank template, demo song, or imported audio/MIDI file.',
    keywords: ['new project', 'create', 'import', 'demo', 'blank', 'prompt', 'custom', 'instrumental', 'bpm', 'key'],
    details: [
      'Click "New Project" in the sidebar (or submit a prompt on Home) to pick Simple mode, Custom mode, Blank, or Demo.',
      'Even with no AI model configured, creating a song generates a clean deterministic starter session you can edit right away.',
      'You can import .aceproj session files, Standard MIDI (.mid/.midi), or audio files (.wav, .mp3, .ogg, .flac) from Home, Projects, or Studio → File.',
      'Set your preferred default BPM and key signature under Settings → Audio & Hardware.',
    ],
    action: { label: 'Open Projects', target: { kind: 'view', view: 'projects' } },
  },
  {
    id: 'projects-library-trash',
    category: 'workflow',
    title: 'Library Organization, Archiving & 30-Day Trash',
    summary: 'Keep large project libraries tidy with pinning, filters, list/grid views, and safe deletion.',
    keywords: ['archive', 'trash', 'delete', 'restore', 'pin', 'search', 'sort', 'list', 'grid', 'missing audio'],
    details: [
      'Pin your active tracks to keep them at the top of both Home and Projects.',
      'Move finished or paused work to Archived so your main Active list stays focused.',
      'Deleted projects move to Trash for 30 days and can be restored anytime before permanent purge.',
      'If a project references an audio file missing from browser storage, Projects flags it so you can re-import that clip directly.',
    ],
    action: { label: 'Open Projects', target: { kind: 'view', view: 'projects' } },
  },
  {
    id: 'arrangement-timeline',
    category: 'studio',
    title: 'Arrangement Timeline, Tracks & Chord Track',
    summary: 'Arrange clips, control track playback, and guide harmony across your song.',
    keywords: ['timeline', 'arrangement', 'track', 'clip', 'chord', 'loop', 'mute', 'solo', 'unison', 'pan', 'volume', 'metronome'],
    details: [
      'Drag clips to reposition them across bars, resize clip edges to extend duration, and click the bar ruler to seek the playhead.',
      'Use Mute (M), Solo (S), and Unison toggles on each track header to audition parts or widen choral vocals.',
      'Edit the Chord Track at the top of the timeline to preview harmony progressions synchronized to your song key and BPM.',
      'Toggle Loop and Metronome from the Studio transport bar; hardware audio unlocks on your first click or tap on mobile.',
    ],
    action: { label: 'Open Studio', target: { kind: 'view', view: 'studio' } },
  },
  {
    id: 'piano-roll-lyrics',
    category: 'studio',
    title: 'Piano Roll, Syllables, Melisma & Pitch Curves',
    summary: 'Draw vocal melodies, shape phrasing, and fine-tune expressive automation lanes.',
    keywords: ['piano roll', 'notes', 'lyrics', 'syllable', 'melisma', 'breath', 'br', 'pitch', 'vibrato', 'dynamics', 'breathiness', 'tension', 'air', 'automation'],
    details: [
      'Click notes in the Clip Editor to adjust pitch, timing, or lyric syllables directly inline.',
      'Type "-" as a syllable to sustain the previous vowel across the next note (melisma). Type "BR." to insert a breath marker.',
      'Sketch freehand pitch curves and adjust Dynamics, Breathiness, Tension, Vibrato, and Air automation lanes for expressive phrasing.',
      'Use Compose & Clip AI to generate melodies or chord progressions into the active clip with your chosen model.',
    ],
    tip: 'Bulk-pushing lyrics from the Write view automatically maps syllables onto the selected vocal or choir clip’s notes.',
    action: { label: 'Open Studio', target: { kind: 'view', view: 'studio' } },
  },
  {
    id: 'voices-voicemix-fx',
    category: 'studio',
    title: 'Voices, VoiceMix Blending & Track Effects',
    summary: 'Built-in formant vocal voices, instrument timbres, and per-track mixing effects.',
    keywords: ['voice', 'voicemix', 'blend', 'choir', 'soprano', 'tenor', 'baritone', 'strings', 'brass', 'drums', 'eq', 'reverb', 'delay', 'compressor', 'chorus', 'fx'],
    details: [
      'Open the right Inspector panel to choose a primary vocal or instrument voice for the selected track.',
      'Use VoiceMix to blend a secondary voice seed smoothly into your lead voice for custom vocal textures.',
      'Shape tone and space with per-track EQ (Low/Mid/High), Compressor, Reverb, Delay, and Chorus controls—all processed locally via Web Audio.',
    ],
  },
  {
    id: 'stem-separation-mic',
    category: 'studio',
    title: 'Audio Import, Stem Separation & Vocal-to-MIDI',
    summary: 'Split mixed audio into vocals and accompaniment, or transcribe sung ideas into notes.',
    keywords: ['stem', 'separator', 'vocals', 'accompaniment', 'hpss', 'stft', 'microphone', 'record', 'pitch detect', 'transcribe', 'midi'],
    details: [
      'Open Stems from the Studio toolbar (or File → Separate Stems) to split an audio track locally using offline STFT + HPSS processing.',
      'When committing separated stems, optionally enable MIDI transcription to extract note ideas from the vocal stem onto a new track.',
      'Imported audio blobs are saved durably in IndexedDB and stay attached to their clips when you reload the app.',
    ],
  },
  {
    id: 'write-lyric-lab',
    category: 'ai-skills',
    title: 'Write View, Lyric Toolkit & Snapshots',
    summary: 'Draft songs, check rhymes and wordplay, build music prompts, and save draft history.',
    keywords: ['write', 'lyric', 'toolkit', 'rhyme', 'wordplay', 'style prompt', 'snapshot', 'push lyrics', 'studio sync'],
    details: [
      'Draft lyrics in the Write view and save snapshots whenever you want to preserve a version before rewriting.',
      'Built-in rhyme finder and wordplay helpers work locally offline even if no AI provider is connected.',
      'Generate or refine a Style Prompt alongside your lyrics, then click push to map the lyrics onto your active vocal clip in Studio.',
    ],
    action: { label: 'Open Write', target: { kind: 'view', view: 'write' } },
  },
  {
    id: 'byok-providers',
    category: 'ai-skills',
    title: 'Connecting AI Providers (25 Official BYOK Providers & Auto-Routing)',
    summary: 'Use your own API keys securely or let Auto-Route pick a compatible model per task.',
    keywords: ['byok', 'api key', 'provider', 'openai', 'anthropic', 'gemini', 'openrouter', 'groq', 'mistral', 'deepseek', 'auto-route', 'modality', 'filter', 'connected'],
    details: [
      'Settings → Models & Providers supports 25 official HTTPS providers (OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral AI, DeepSeek, Together AI, xAI, Cohere, Fireworks AI, Cerebras, SambaNova, DeepInfra, Novita AI, Nebius, NVIDIA NIM, Hugging Face, Moonshot AI, Z.ai, Qwen, SiliconFlow, Venice AI, Hyperbolic, and MiniMax).',
      'Use the provider search box and All / Connected filter to find providers quickly—connected providers sort to the top automatically.',
      'Role dropdowns hide incompatible models automatically (for example, models without audio output will not appear in Music Generator selection).',
      'Choose Auto-Route when multiple providers are connected to pick by capability and fail over gracefully on rate limits.',
    ],
    action: { label: 'Open Models & Providers', target: { kind: 'settings', category: 'models' } },
  },
  {
    id: 'local-models',
    category: 'ai-skills',
    title: 'Local AI Servers (Ollama, LM Studio, vLLM, ACE-Step)',
    summary: 'Run completely private text and music models on your own machine.',
    keywords: ['ollama', 'lm studio', 'vllm', 'llama.cpp', 'acestep', 'ace-step', 'local', 'localhost', 'cors', 'scan'],
    details: [
      'In Settings → Models & Providers → Local Setup, pick Ollama (localhost:11434), OpenAI-Compatible (localhost:1234/v1), or ACE-Step Music API (localhost:8001).',
      'Click Scan to discover installed models and automatically detect compatible input/output formats.',
      'Tune temperature, top-P, max tokens, context window, or ACE-Step steps/CFG/flow shift per model directly in your roster.',
    ],
    tip: 'Make sure your local model server allows browser CORS requests from the AIO Studio origin.',
    action: { label: 'Open Models & Providers', target: { kind: 'settings', category: 'models' } },
  },
  {
    id: 'role-skills',
    category: 'ai-skills',
    title: 'Role Skills (Customize AI Behavior Per Role)',
    summary: 'View, edit, and reset built-in instructions for all four studio AI roles.',
    keywords: ['role skills', 'skills', 'prompt', 'override', 'lyrics', 'style', 'music', 'compose', 'conditioning', 'reset'],
    details: [
      'AIO Studio includes editable Role Skills for Lyrics & Toolkit (including clip syllables and toolkit modes), Style Prompt, Music Generator conditioning defaults, and Compose & Clip AI.',
      'When a model also has its own custom System Prompt Override, AIO Studio combines the active Role Skill first and appends the model override cleanly after it.',
      'For the Music Generator role, you can tune caption guidance, max caption length, tempo/key hints, inference steps, CFG, and flow shift defaults.',
      'Matching MCP skill files live inside aio-studio-mcp for headless agent workflows.',
    ],
    action: { label: 'Open Models & Role Skills', target: { kind: 'settings', category: 'models' } },
  },
  {
    id: 'secret-store',
    category: 'security-data',
    title: 'Encrypted Secret Store (AES-256-GCM)',
    summary: 'Keep API keys encrypted across reloads with a passphrase you control.',
    keywords: ['secret store', 'encrypt', 'passphrase', 'aes', 'gcm', 'lock', 'auto-lock', 'clear on lock', 'vault', 'keys', 'privacy'],
    details: [
      'API keys are never saved in plain browser storage. Without the Secret Store, keys stay in temporary session memory and clear on reload.',
      'Create a Secret Store in Settings → Secret Store to encrypt your keys client-side with AES-256-GCM using a passphrase-derived key.',
      'Configure auto-lock inactivity timers (5–60 minutes) and choose whether locking also clears active session tokens.',
      'You can export or import the ciphertext-only vault backup, or include it inside a full Settings Backup.',
    ],
    action: { label: 'Open Secret Store', target: { kind: 'settings', category: 'secrets' } },
  },
  {
    id: 'storage-backups-sync',
    category: 'security-data',
    title: 'Storage, Backups, Folder Sync & Google Drive',
    summary: 'Protect your songs, audio files, and preferences with durable local backups or optional sync.',
    keywords: ['backup', 'restore', 'export', 'bundle', 'indexeddb', 'persistence', 'quota', 'folder sync', 'dropbox', 'icloud', 'onedrive', 'nextcloud', 'syncthing', 'google drive', 'picker', 'legacy'],
    details: [
      'Projects, Trash, and imported audio blobs are stored in IndexedDB. Click "Request Persistence" under Data & Backups so the browser avoids evicting your files.',
      'Export a Full Library Bundle (.json) to back up every active, archived, and trashed project alongside its audio files, or use Settings Backup for workspace/models/encrypted vault.',
      'Connect a local or cloud-synced folder (Dropbox, iCloud, OneDrive, Nextcloud, Syncthing) in Chromium browsers for vendor-neutral sync with conflict handling.',
      'Optional Google Drive & Picker integration works client-side only for importing or backing up projects and audio.',
    ],
    action: { label: 'Open Data & Backups', target: { kind: 'settings', category: 'data' } },
  },
  {
    id: 'exports-midi',
    category: 'studio',
    title: 'Exporting WAV, MIDI (.mid) & .aceproj Files',
    summary: 'Share finished mixes or move projects into Ardour, Bitwig, Reaper, or LMMS.',
    keywords: ['export', 'wav', 'bounce', 'midi', 'mid', 'aceproj', 'ardour', 'bitwig', 'reaper', 'lmms', 'daw', 'web midi', 'pipewire', 'alsa'],
    details: [
      'Bounce Mix (.wav) renders a 16-bit 44.1 kHz stereo PCM audio file completely offline in the browser.',
      'Export MIDI (.mid) preserves note timing, pitches, and lyric events so you can continue editing in desktop DAWs.',
      'Export Session (.aceproj) saves a single portable project JSON file.',
      'Connect USB/hardware MIDI keyboards over ALSA or PipeWire in Chromium via Studio → Desktop (Web MIDI API).',
    ],
    action: { label: 'Open Audio & Hardware', target: { kind: 'settings', category: 'audio' } },
  },
  {
    id: 'desktop-mobile-packaging',
    category: 'desktop-mobile',
    title: 'Zero-Terminal Launchers, Electron App, Capacitor Mobile & Termux',
    summary: 'Run AIO Studio locally on Linux, macOS, Windows, Android, and iOS without living in a terminal.',
    keywords: ['launcher', 'desktop', 'start', 'stop', 'electron', 'tray', 'appimage', 'dmg', 'nsis', 'capacitor', 'mobile', 'android', 'ios', 'pwa', 'termux', 'offline'],
    details: [
      'launchers/ contains double-clickable Start and Stop launchers for Linux (.sh / .desktop via npm run launchers:install), macOS (.command), and Windows (.bat).',
      'electron/ provides a tray-friendly desktop app with Open, Start, Stop, Restart, Launch on Login, and Quit controls plus installer configs (npm run electron:dev / npm run electron:build).',
      'mobile/ and capacitor.config.json wrap the studio for native Android and iOS builds over HTTPS offline storage (npm run mobile:sync).',
      'You can also install the studio directly as an offline PWA from Settings → Workspace & Projects, or run it lightweight in Termux on Android.',
    ],
    action: { label: 'Open Desktop & MIDI Setup', target: { kind: 'linux-modal' } },
  },
  {
    id: 'mcp-server',
    category: 'desktop-mobile',
    title: 'Model Context Protocol Server (@alsania-io/aio-studio-mcp)',
    summary: 'Use headless tools and role skill packs with compatible AI coding and workflow agents.',
    keywords: ['mcp', 'aio-studio-mcp', '@alsania-io/aio-studio-mcp', 'npm', 'npx', 'json-rpc', 'stdio', 'headless', 'agent', 'tools', 'skill packs'],
    details: [
      '@alsania-io/aio-studio-mcp is a zero-dependency stdio JSON-RPC Node package bundled in aio-studio-mcp/ and ready to publish to npm.',
      'It exposes 21 headless tools for creating/editing projects, inspecting tracks, importing/exporting MIDI, and managing workspace state.',
      'It also ships 5 companion skill packs (aio-studio plus the 4 role skills) documented in aio-studio-mcp/README.md.',
    ],
  },
  {
    id: 'tutorial-and-help',
    category: 'workflow',
    title: 'Replaying the Tutorial & Customizing Startup',
    summary: 'Restart the welcome walkthrough anytime or change which view opens on launch.',
    keywords: ['tutorial', 'walkthrough', 'onboarding', 'guide', 'help', 'skip', 'opt out', 'startup', 'replay'],
    details: [
      'Use "Replay Intro Tutorial" at the top of Settings → Help & Guide to step through the quick tour again.',
      'Toggle "Show welcome tutorial on startup" off anytime if you prefer opening straight into your workspace.',
      'Change your default launch screen (Home, Projects, or Studio) under Settings → Workspace & Projects.',
    ],
    action: { label: 'Replay Tutorial', target: { kind: 'tutorial' } },
  },
  {
    id: 'keyboard-shortcuts-topic',
    category: 'shortcuts',
    title: 'Studio Keyboard Shortcuts',
    summary: 'Quick keys for playback transport, undo/redo, and dismissing dialogs.',
    keywords: ['keyboard', 'shortcuts', 'hotkeys', 'space', 'home', 'undo', 'redo', 'ctrl', 'cmd', 'escape', 'esc'],
    details: [
      'Space plays or pauses when focus is outside a text input, select, or textarea.',
      'Home returns the playhead to bar 1 beat 1.',
      'Ctrl/Cmd+Z undoes the last edit; Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redoes it.',
      'Press Esc to cancel inline project renaming or close modals and the welcome tutorial.',
    ],
  },
];

/**
 * Pure search & category filter helper for Settings -> Help & Guide.
 * Matches multi-word queries across title, summary, keywords, details, and tips.
 */
export function searchGuideTopics(
  topics: GuideTopic[],
  query: string,
  category: 'all' | GuideCategory = 'all'
): GuideTopic[] {
  const pool = category === 'all' ? topics : topics.filter((t) => t.category === category);
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (terms.length === 0) return pool;

  const scored: Array<{ topic: GuideTopic; score: number }> = [];
  for (const topic of pool) {
    const title = topic.title.toLowerCase();
    const summary = topic.summary.toLowerCase();
    const keywords = topic.keywords.join(' ').toLowerCase();
    const body = `${topic.details.join(' ')} ${topic.tip || ''}`.toLowerCase();

    let matchesAll = true;
    let score = 0;
    for (const term of terms) {
      let termScore = 0;
      if (title.includes(term)) termScore += 5;
      if (keywords.includes(term)) termScore += 3;
      if (summary.includes(term)) termScore += 2;
      if (body.includes(term)) termScore += 1;
      if (termScore === 0) {
        matchesAll = false;
        break;
      }
      score += termScore;
    }

    if (matchesAll) {
      scored.push({ topic, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.topic);
}
