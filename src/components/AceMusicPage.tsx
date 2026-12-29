import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  Loader2,
  Monitor,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  ACEMUSIC_DEFAULT_URLS,
  buildLinuxAceMusicDesktopEntry,
  buildLinuxAceMusicWindowCommand,
  sanitizeAceMusicPageUrl,
} from '../utils/acemusicUrl';

interface AceMusicPageProps {
  aceMusicConnected: boolean;
  onBackToStudio: () => void;
  onOpenStudioSync: () => void;
  onOpenApiSettings: () => void;
  onImportAudioFile: (file: File) => Promise<void>;
  onOpenGoogleDrivePicker?: () => void;
  onNotify: (msg: string) => void;
}

type WindowMode = 'bridge' | 'iframe';

const ROUTE_SHORTCUTS: { label: string; url: string }[] = [
  { label: 'Create', url: ACEMUSIC_DEFAULT_URLS.create },
  { label: 'Home', url: ACEMUSIC_DEFAULT_URLS.home },
  { label: 'Sign In', url: ACEMUSIC_DEFAULT_URLS.signup },
];

export const AceMusicPage: React.FC<AceMusicPageProps> = ({
  aceMusicConnected,
  onBackToStudio,
  onOpenStudioSync,
  onOpenApiSettings,
  onImportAudioFile,
  onOpenGoogleDrivePicker,
  onNotify,
}) => {
  const [windowMode, setWindowMode] = useState<WindowMode>('bridge');
  const [currentUrl, setCurrentUrl] = useState<string>(ACEMUSIC_DEFAULT_URLS.create);
  const [urlInput, setUrlInput] = useState<string>(ACEMUSIC_DEFAULT_URLS.create);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const [copiedCmd, setCopiedCmd] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const linuxCmd = useMemo(() => buildLinuxAceMusicWindowCommand(currentUrl), [currentUrl]);

  const navigateTo = (raw: string) => {
    const safe = sanitizeAceMusicPageUrl(raw);
    if (!safe) {
      setUrlError('Only HTTPS acemusic.ai URLs are allowed in this window.');
      return;
    }
    setUrlError(null);
    setCurrentUrl(safe);
    setUrlInput(safe);
    setIframeLoaded(false);
    setReloadKey((k) => k + 1);
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateTo(urlInput);
  };

  const handleCopyCmd = async () => {
    try {
      await navigator.clipboard.writeText(linuxCmd);
      setCopiedCmd(true);
      onNotify('Copied Linux window launch command.');
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      onNotify('Clipboard access blocked in this browser context.');
    }
  };

  const handleDownloadWindowLauncher = () => {
    const content = buildLinuxAceMusicDesktopEntry(currentUrl);
    const blob = new Blob([content], { type: 'application/x-desktop' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'acemusic-window.desktop';
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Downloaded acemusic-window.desktop launcher.');
  };

  const handleImportFile = async (file: File | null | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      await onImportAudioFile(file);
      onBackToStudio();
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-[#0B0D11] text-[#E6E9EF] overflow-hidden pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
      {/* Integrated Browser-Style Window Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#252C3B] bg-[#121620] px-3 py-2 shrink-0">
        <button
          type="button"
          onClick={onBackToStudio}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-2.5 py-1.5 text-xs font-medium text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Studio</span>
        </button>

        <div className="flex items-center gap-1 rounded-md border border-[#252C3B] bg-[#0D1016] p-0.5 shrink-0">
          {ROUTE_SHORTCUTS.map((r) => {
            const active = currentUrl === r.url;
            return (
              <button
                key={r.url}
                type="button"
                onClick={() => navigateTo(r.url)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleUrlSubmit} className="flex min-w-[200px] flex-1 items-center gap-1.5">
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-400" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (urlError) setUrlError(null);
              }}
              aria-label="acemusic.ai address bar"
              placeholder="https://acemusic.ai/create/"
              className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] py-1.5 pl-8 pr-3 font-mono text-[11px] text-[#E6E9EF] outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setIframeLoaded(false);
              setReloadKey((k) => k + 1);
            }}
            title="Reload window"
            aria-label="Reload window"
            className="rounded-md border border-[#2C3546] bg-[#161C28] p-1.5 text-[#9AA4B6] hover:text-white"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </form>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded-md border border-[#252C3B] bg-[#0D1016] p-0.5">
            <button
              type="button"
              onClick={() => setWindowMode('bridge')}
              className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                windowMode === 'bridge'
                  ? 'bg-[#1D2534] text-[#E6E9EF]'
                  : 'text-[#8B95A7] hover:text-white'
              }`}
            >
              Window Bridge
            </button>
            <button
              type="button"
              onClick={() => {
                setIframeLoaded(false);
                setWindowMode('iframe');
              }}
              className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                windowMode === 'iframe'
                  ? 'bg-[#1D2534] text-[#E6E9EF]'
                  : 'text-[#8B95A7] hover:text-white'
              }`}
            >
              Direct Iframe
            </button>
          </div>

          {onOpenGoogleDrivePicker && (
            <button
              type="button"
              onClick={onOpenGoogleDrivePicker}
              title="Browse Google Drive with Google Picker"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-2.5 py-1.5 text-[11px] font-medium text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white"
            >
              <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden md:inline">Drive</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenStudioSync}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-2.5 py-1.5 text-[11px] font-medium text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden md:inline">Studio Sync</span>
          </button>

          <button
            type="button"
            onClick={onOpenApiSettings}
            title={aceMusicConnected ? 'API Connected' : 'Local GPU / Cloud API Setup'}
            aria-label="Local GPU / Cloud API Setup"
            className="rounded-md border border-[#2C3546] bg-[#161C28] p-1.5 text-[#9AA4B6] hover:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Open Site</span>
          </a>
        </div>
      </div>

      {urlError && (
        <div className="border-b border-rose-500/30 bg-rose-500/10 px-4 py-1.5 text-[11px] text-rose-300">
          {urlError}
        </div>
      )}

      {/* Full-Width Window Body */}
      {windowMode === 'iframe' ? (
        <div className="flex flex-1 min-h-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-[#1B170D] px-4 py-2 text-[11px] text-amber-200 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span className="truncate">
                Standard browsers block <code className="text-amber-100">acemusic.ai</code> inside iframes (
                <code className="text-amber-100">X-Frame-Options: SAMEORIGIN</code>). If this frame stays blank, open it in a tab or native Linux window.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25"
              >
                Open Externally
              </a>
              <button
                type="button"
                onClick={() => setWindowMode('bridge')}
                className="text-[10px] underline hover:text-white"
              >
                Back to Bridge
              </button>
            </div>
          </div>
          <div className="relative flex-1 min-h-0 bg-[#090B0F]">
            {!iframeLoaded && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[#7F8B9F]">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  <span>Loading {currentUrl}…</span>
                </div>
              </div>
            )}
            <iframe
              key={`${reloadKey}-${currentUrl}`}
              src={currentUrl}
              title="acemusic.ai online workspace"
              onLoad={() => setIframeLoaded(true)}
              allow="clipboard-read; clipboard-write; autoplay"
              className="relative z-10 h-full w-full border-0 bg-transparent"
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 flex-col items-center justify-center overflow-y-auto p-6">
          <div className="w-full max-w-2xl space-y-5">
            <div className="rounded-xl border border-[#252C3B] bg-[#121620] p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-emerald-400" />
                  <h1 className="font-display text-base font-semibold text-[#E6E9EF]">
                    acemusic.ai Online Studio Window
                  </h1>
                </div>
                <p className="text-xs leading-relaxed text-[#9AA4B6]">
                  <code className="text-[#D5DAE3]">acemusic.ai</code> sends{' '}
                  <code className="text-[#D5DAE3]">X-Frame-Options: SAMEORIGIN</code> and{' '}
                  <code className="text-[#D5DAE3]">frame-ancestors &apos;self&apos;</code>, so standard web browsers refuse to render it inside a cross-origin iframe. Launch it directly below or as a standalone Linux app window alongside AIO Studio, then drop finished stems right back into your timeline.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <a
                  href={ACEMUSIC_DEFAULT_URLS.create}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open acemusic.ai/create/
                </a>
                <button
                  type="button"
                  onClick={onOpenStudioSync}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Open Studio Sync Page
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIframeLoaded(false);
                    setWindowMode('iframe');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#141923] px-3.5 py-2 text-xs font-medium text-[#C5CCD8] hover:border-emerald-500/40 hover:text-white"
                >
                  Try Direct Iframe
                </button>
              </div>
            </div>

            {/* Native Linux App Window Launcher */}
            <div className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Monitor className="h-4 w-4 text-sky-400" />
                  <h2 className="text-xs font-semibold text-[#E6E9EF]">
                    Linux Frameless Window (Recommended on Desktop)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadWindowLauncher}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#181E2B] px-2.5 py-1 text-[11px] text-[#E6E9EF] hover:border-emerald-500/40"
                >
                  <Download className="h-3 w-3 text-emerald-400" />
                  .desktop Launcher
                </button>
              </div>
              <p className="text-[11px] text-[#8B95A7]">
                Opens <code className="text-[#C5CCD8]">acemusic.ai/create/</code> in its own native desktop window with full login cookies, Cloudflare support, and audio playback.
              </p>
              <div className="flex items-center justify-between gap-2 rounded-md border border-[#252C3B] bg-[#0B0D11] px-3 py-2 font-mono text-[11px] text-[#A9B5C9]">
                <code className="truncate">{linuxCmd}</code>
                <button
                  type="button"
                  onClick={handleCopyCmd}
                  className="inline-flex items-center gap-1 shrink-0 rounded px-2 py-0.5 text-[10px] text-emerald-300 hover:bg-[#1E2534]"
                >
                  {copiedCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedCmd ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {/* Dropzone to pull generated audio directly back into the DAW */}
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
              className={`flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-dashed p-5 transition-colors ${
                dragActive
                  ? 'border-emerald-400 bg-emerald-500/10'
                  : 'border-[#2C3546] bg-[#10141C]'
              }`}
            >
              <div className="space-y-1 text-center sm:text-left">
                <div className="text-xs font-medium text-[#E6E9EF]">
                  Bring Rendered Audio Straight Into Your Project
                </div>
                <p className="text-[11px] text-[#8B95A7]">
                  Drop a downloaded <code className="text-[#C5CCD8]">.wav</code>,{' '}
                  <code className="text-[#C5CCD8]">.mp3</code>, or{' '}
                  <code className="text-[#C5CCD8]">.flac</code> from acemusic.ai to add it as a track and return to Studio.
                </p>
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
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 shrink-0"
              >
                {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {importing ? 'Importing…' : 'Import Audio Track'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
