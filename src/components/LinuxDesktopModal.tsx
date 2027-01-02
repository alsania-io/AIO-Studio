import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Keyboard,
  Monitor,
  Piano,
  Terminal,
  X,
} from 'lucide-react';
import { MidiDeviceSummary } from '../types/studio';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface LinuxDesktopModalProps {
  open: boolean;
  midiDevices: MidiDeviceSummary[];
  midiError: string | null;
  onRequestMidi: () => void;
  onClose: () => void;
}

export const LinuxDesktopModal: React.FC<LinuxDesktopModalProps> = ({
  open,
  midiDevices,
  midiError,
  onRequestMidi,
  onClose,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [copiedCmd, setCopiedCmd] = useState(false);

  if (!open) return null;

  const launchUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const desktopLaunchCmd = `google-chrome --app=${launchUrl} --class=acestudio-linux`;

  const handleDownloadDesktopEntry = () => {
    const content = `[Desktop Entry]
Name=AIO Studio
Comment=AI Singing and Music Production Workstation
Exec=sh -c 'which google-chrome >/dev/null 2>&1 && exec google-chrome --app=${launchUrl} --class=aio-studio || exec chromium --app=${launchUrl} --class=aio-studio'
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Sequencer;
Icon=audio-x-generic
StartupWMClass=aio-studio
`;
    const blob = new Blob([content], { type: 'application/x-desktop' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aio-studio.desktop';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(desktopLaunchCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[88dvh] w-full max-w-2xl flex-col rounded-xl border border-[#2C3546] bg-[#121620] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#252C3B] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm font-semibold text-[#E6E9EF]">
              Linux Desktop Integration & Audio Setup
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-[#8B95A7] hover:bg-[#1E2431] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs text-[#C5CCD8]">
          {/* Install as Native Window */}
          <div className="rounded-lg border border-[#252C3B] bg-[#161B26] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-medium text-[#E6E9EF]">1. Install as Linux Desktop App</h3>
                <p className="mt-0.5 text-[11px] text-[#8B95A7]">
                  Runs offline with full-screen standalone window chrome on Ubuntu, Fedora, Arch, Debian, and NixOS.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!isInstalled && isInstallable && (
                  <button
                    onClick={install}
                    className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Install App
                  </button>
                )}
                <button
                  onClick={handleDownloadDesktopEntry}
                  className="flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#1E2534] px-3 py-1.5 text-xs text-[#E6E9EF] hover:bg-[#273044]"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                  .desktop Launcher
                </button>
              </div>
            </div>

            {isInstalled && (
              <div className="text-[11px] text-emerald-300">
                Running in standalone desktop app mode.
              </div>
            )}

            <div className="flex items-center justify-between gap-2 rounded-md border border-[#252C3B] bg-[#0B0D11] px-3 py-2 font-mono text-[11px] text-[#A9B5C9]">
              <code className="truncate">{desktopLaunchCmd}</code>
              <button
                onClick={handleCopyCommand}
                className="flex items-center gap-1 shrink-0 rounded px-2 py-0.5 text-[10px] text-emerald-300 hover:bg-[#1E2534]"
              >
                {copiedCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedCmd ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Web MIDI Hardware Keyboard */}
          <div className="rounded-lg border border-[#252C3B] bg-[#161B26] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Piano className="h-4 w-4 text-sky-400" />
                <h3 className="font-medium text-[#E6E9EF]">2. Hardware MIDI Controllers (ALSA / PipeWire)</h3>
              </div>
              <button
                onClick={onRequestMidi}
                className="rounded-md border border-[#2C3546] bg-[#1E2534] px-2.5 py-1 text-[11px] text-[#E6E9EF] hover:bg-[#273044]"
              >
                Scan MIDI Devices
              </button>
            </div>
            {midiError && <p className="text-[11px] text-amber-300">{midiError}</p>}
            {midiDevices.length === 0 ? (
              <p className="text-[11px] text-[#8B95A7]">
                No MIDI inputs detected yet. Plug in a USB MIDI keyboard and click Scan MIDI Devices to play notes directly into the active vocal or instrument track.
              </p>
            ) : (
              <div className="space-y-1">
                {midiDevices.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between rounded bg-[#0E1219] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="text-[#E6E9EF]">{d.name}</span>
                    <span className="font-mono text-[#7F8B9F]">
                      {d.manufacturer || 'ALSA'} · {d.state}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* PipeWire / JACK / Build from Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#252C3B] bg-[#161B26] p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 font-medium text-[#E6E9EF]">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                Low-Latency PipeWire / JACK
              </div>
              <p className="text-[11px] leading-relaxed text-[#8B95A7]">
                On Linux systems using PipeWire, run <code className="text-[#C5CCD8]">PIPEWIRE_LATENCY=256/48000</code> before launching your browser for crisp monitor response. Round-trip <code className="text-[#C5CCD8]">.mid</code> and <code className="text-[#C5CCD8]">.wav</code> stems directly with Ardour, Bitwig, Reaper, or LMMS.
              </p>
            </div>
            <div className="rounded-lg border border-[#252C3B] bg-[#161B26] p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 font-medium text-[#E6E9EF]">
                <Keyboard className="h-3.5 w-3.5 text-amber-400" />
                Studio Keyboard Shortcuts
              </div>
              <ul className="space-y-1 text-[11px] text-[#8B95A7] font-mono">
                <li><span className="text-[#E6E9EF]">Space</span> — Play / Pause</li>
                <li><span className="text-[#E6E9EF]">Home</span> — Return to Bar 1</li>
                <li><span className="text-[#E6E9EF]">Ctrl+Z / Y</span> — Undo / Redo</li>
                <li><span className="text-[#E6E9EF]">Double-click</span> — Draw note / edit lyric</li>
              </ul>
            </div>
          </div>

          <div className="rounded-lg border border-[#252C3B] bg-[#0E1219] p-3.5 space-y-2 text-[11px] text-[#8B95A7]">
            <div className="font-medium text-[#E6E9EF]">Zero-Terminal Desktop &amp; Mobile Packaging</div>
            <ul className="space-y-1 leading-relaxed">
              <li>
                <span className="text-[#C5CCD8]">One-Click Launchers (<code className="text-emerald-300">launchers/</code>):</span>{' '}
                Double-click Start/Stop scripts for Linux (<code className="text-[#C5CCD8]">.desktop</code> via <code className="text-[#C5CCD8]">make launchers-install</code>), macOS (<code className="text-[#C5CCD8]">.command</code>), and Windows (<code className="text-[#C5CCD8]">.bat</code>).
              </li>
              <li>
                <span className="text-[#C5CCD8]">Electron Tray App (<code className="text-emerald-300">electron/</code>):</span>{' '}
                Native desktop window with system tray Start / Stop / Restart / Quit controls and embedded loopback server (<code className="text-[#C5CCD8]">make electron-dev</code>, <code className="text-[#C5CCD8]">make electron-build</code>).
              </li>
              <li>
                <span className="text-[#C5CCD8]">Capacitor Mobile (<code className="text-emerald-300">mobile/</code>):</span>{' '}
                Native Android &amp; iOS app wrapper using HTTPS local WebView with no Termux required (<code className="text-[#C5CCD8]">make mobile-sync</code>).
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
