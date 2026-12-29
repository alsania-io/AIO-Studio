import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
        Installed as App
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
      >
        <Download className="h-4 w-4" />
        Install AIO Studio
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 transition-colors"
      >
        <Smartphone className="h-4 w-4" />
        {isIOS ? 'Install on iOS' : isAndroid ? 'Install on Android' : 'Install App'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install AIO Studio on your device"
            className="w-full max-w-sm rounded-xl border border-[#2C3546] bg-[#121620] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-[#E6E9EF]">
                  {isIOS ? 'Add to iPhone / iPad Home Screen' : 'Install AIO Studio'}
                </h3>
                <p className="text-xs text-[#8B95A7]">
                  Runs full-screen with offline caching and local project storage.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[#8B95A7] hover:bg-[#1E2534] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-[#C5CCD8] leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono text-emerald-400">1.</span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1 text-white"><Share className="h-3.5 w-3.5" /> Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-emerald-400">2.</span>
                  <span>Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-emerald-400">3.</span>
                  <span>Tap <strong className="text-white">Add</strong> to launch AIO Studio full-screen.</span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-[#C5CCD8] leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono text-emerald-400">1.</span>
                  <span>Open your browser menu (three dots in Chrome, Edge, or Brave).</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-emerald-400">2.</span>
                  <span>Tap <strong className="text-white">Install app</strong> or <strong className="text-white">Add to Home screen</strong>.</span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[44px] w-full rounded-lg bg-[#1E2534] text-xs font-medium text-[#E6E9EF] hover:bg-[#2A3346]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
