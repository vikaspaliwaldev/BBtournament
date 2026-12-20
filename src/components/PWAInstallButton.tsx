import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { canInstall, isNativePromptAvailable, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (!canInstall) return null;

  const handleClick = async () => {
    if (isNativePromptAvailable) {
      await promptInstall();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#2D4561] bg-[#EDF3F9] hover:bg-[#E0EAF5] border border-[#D5E2F0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Install app for offline courtside scoring"
      >
        <Download className="w-3.5 h-3.5 text-[#C96A3B]" />
        <span>Install App</span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#26303D]/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-[#E5E2D9] shadow-xl p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#22364D]">
                  Install on iPhone / iPad
                </h3>
                <p className="text-xs text-[#64707E] mt-0.5">
                  Run full-screen courtside with offline scoring support.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 text-[#64707E] hover:text-[#22364D] rounded-lg cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2.5 text-sm text-[#3C4B5C] mb-5">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#EDF3F9] text-[#2D4561] border border-[#D5E2F0] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  Tap the <Share className="w-4 h-4 inline-block text-[#2D4561] mx-0.5 -mt-0.5" />{' '}
                  <strong>Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#EDF3F9] text-[#2D4561] border border-[#D5E2F0] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#EDF3F9] text-[#2D4561] border border-[#D5E2F0] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  Tap <strong>Add</strong> to launch directly from your home screen.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
