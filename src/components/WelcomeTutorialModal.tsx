import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, X } from 'lucide-react';
import { GuideActionLink, TUTORIAL_STEPS } from '../data/projectGuide';

interface WelcomeTutorialModalProps {
  open: boolean;
  /** Whether the user has already opted out (controls initial checkbox state on replay). */
  initiallyDismissed: boolean;
  onComplete: (dontShowAgain: boolean) => void;
  onSkip: (dontShowAgain: boolean) => void;
  onNavigate: (target: GuideActionLink['target']) => void;
}

export const WelcomeTutorialModal: React.FC<WelcomeTutorialModalProps> = ({
  open,
  initiallyDismissed,
  onComplete,
  onSkip,
  onNavigate,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(true);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
      setDontShowAgain(initiallyDismissed ? true : true);
    }
  }, [open, initiallyDismissed]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip(dontShowAgain);
      } else if (e.key === 'ArrowRight' && stepIndex < TUTORIAL_STEPS.length - 1) {
        e.preventDefault();
        setStepIndex((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, stepIndex, dontShowAgain, onSkip]);

  if (!open) return null;

  const step = TUTORIAL_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;
  const progressPct = ((stepIndex + 1) / TUTORIAL_STEPS.length) * 100;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-tutorial-title"
      data-testid="welcome-tutorial-modal"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={() => onSkip(dontShowAgain)}
      />

      <div className="relative z-10 flex w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#2C3546] bg-[#121620] text-[#E6E9EF] shadow-2xl max-h-[calc(100dvh-2rem)]">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[#222938] px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-xs text-[#8B95A7]">
            <span className="font-medium text-[#E6E9EF]">Quick Start Guide</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {stepIndex + 1} of {TUTORIAL_STEPS.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSkip(dontShowAgain)}
              className="min-h-[36px] rounded-md px-2.5 text-xs font-medium text-[#9AA6BA] hover:bg-[#1A202D] hover:text-[#E6E9EF] transition-colors whitespace-nowrap"
            >
              Skip tutorial
            </button>
            <button
              type="button"
              onClick={() => onSkip(dontShowAgain)}
              aria-label="Close tutorial"
              className="flex h-9 w-9 items-center justify-center rounded-md text-[#8B95A7] hover:bg-[#1A202D] hover:text-[#E6E9EF] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Thin progress track */}
        <div className="h-0.5 w-full bg-[#1C2230]" aria-hidden="true">
          <div
            className="h-full bg-emerald-500 transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-6 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-emerald-400">{step.subtitle}</p>
            <h2
              id="welcome-tutorial-title"
              className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#E6E9EF]"
            >
              {step.title}
            </h2>
          </div>

          <p className="text-sm leading-relaxed text-[#C5CCD8]">{step.description}</p>

          <ul className="space-y-2.5 border-t border-[#222938] pt-4 text-sm text-[#B8C1D1]">
            {step.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2.5 leading-snug">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {step.actionLabel && step.actionTarget && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  const target = step.actionTarget!;
                  onComplete(dontShowAgain);
                  onNavigate(target);
                }}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 transition-colors whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
                {step.actionLabel}
              </button>
            </div>
          )}

          {/* Step selector dots */}
          <div className="flex items-center gap-1.5 pt-2" role="tablist" aria-label="Tutorial steps">
            {TUTORIAL_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={idx === stepIndex}
                aria-label={`Step ${idx + 1}: ${s.title}`}
                onClick={() => setStepIndex(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-6 bg-emerald-500'
                    : 'w-2 bg-[#2C3546] hover:bg-[#435068]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#222938] bg-[#0F131B] px-5 py-3.5">
          <label className="flex items-center gap-2 text-xs text-[#9AA6BA] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="h-4 w-4 rounded accent-emerald-500"
            />
            <span>Don&apos;t show on startup</span>
          </label>

          <div className="flex items-center gap-2 ml-auto">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#2C3546] bg-[#161C28] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-[#3E4A61] transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                onClick={() => onComplete(dontShowAgain)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 transition-colors whitespace-nowrap"
              >
                Get Started
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 transition-colors whitespace-nowrap"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
