import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#070709] transition hover:bg-[#F5C451] active:scale-[0.98] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
        Install Studio
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#14141D] px-3 py-1.5 text-xs font-semibold text-[#F5C451] transition hover:border-[#D4AF37] whitespace-nowrap shrink-0"
        >
          <Smartphone className="h-3.5 w-3.5" />
          Add to iPhone
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0E0E14] p-5 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#F7F5F0]">
                  Add Studio to iPhone Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9CA3AF] hover:bg-white/5 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-[#D1D5DB]">
                <li className="flex items-start gap-3">
                  <span className="font-mono-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#8B5CF6]/20 text-xs font-bold text-[#C084FC]">
                    1
                  </span>
                  <span>
                    Tap the <strong className="text-white inline-flex items-center gap-1">Share <Share className="h-3.5 w-3.5 inline" /></strong> button in Safari&apos;s bottom or top bar.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#D4AF37]/20 text-xs font-bold text-[#F5C451]">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong> for full-screen studio mode.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 h-11 w-full rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070709] transition hover:bg-[#F5C451]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
