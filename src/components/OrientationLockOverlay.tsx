import React, { useEffect, useState } from 'react';
import { Lock, RotateCw, Smartphone } from 'lucide-react';

export interface BroadcastOrientationState {
  width: number;
  height: number;
  isPortrait: boolean;
}

/**
 * Tracks viewport dimensions and screen orientation reliably across Android,
 * iOS Safari, PRISM Live WebViews, and desktop browsers.
 */
export function useBroadcastOrientation(): BroadcastOrientationState {
  const readOrientation = (): BroadcastOrientationState => {
    if (typeof window === 'undefined') {
      return { width: 1920, height: 1080, isPortrait: false };
    }
    const width = window.innerWidth;
    const height = window.innerHeight;
    const isPortrait = height > width * 1.05;
    return { width, height, isPortrait };
  };

  const [state, setState] = useState<BroadcastOrientationState>(readOrientation);

  useEffect(() => {
    const sync = () => setState(readOrientation());

    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);

    const screenOrientation = window.screen?.orientation;
    screenOrientation?.addEventListener?.('change', sync);

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(orientation: portrait)')
        : null;
    mediaQuery?.addEventListener?.('change', sync);

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      screenOrientation?.removeEventListener?.('change', sync);
      mediaQuery?.removeEventListener?.('change', sync);
    };
  }, []);

  return state;
}

interface OrientationLockOverlayProps {
  width?: number;
  height?: number;
  contextLabel?: string;
  /** Compact variant when displayed inside a preview container */
  compact?: boolean;
  /** When true, covers the full viewport with a blocking scrim */
  fullScreen?: boolean;
  /** Optional dismiss handler (omitted on strict PRISM Live broadcast overlay) */
  onDismiss?: () => void;
}

/**
 * Orientation Lock warning overlay displayed whenever a portrait device
 * orientation is detected during a match broadcast stream.
 */
export const OrientationLockOverlay: React.FC<OrientationLockOverlayProps> = ({
  width,
  height,
  contextLabel,
  compact = false,
  fullScreen = false,
  onDismiss,
}) => {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`${
        fullScreen ? 'fixed inset-0 z-80' : 'absolute inset-0 z-30'
      } bg-[#070D19]/88 backdrop-blur-sm flex items-center justify-center ${
        compact ? 'p-3' : 'p-5 sm:p-6'
      } select-none ${onDismiss ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      <div
        className={`w-full ${
          compact ? 'max-w-sm p-4 space-y-2.5' : 'max-w-sm p-6 space-y-4'
        } bg-[#0B1324]/95 border border-amber-400/45 rounded-2xl text-center text-white shadow-2xl`}
      >
        {/* Top Orientation Lock Badge */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-200">
          <Lock className="w-3 h-3 text-amber-300" />
          <span>Orientation Lock · 16:9 Landscape</span>
        </div>

        {/* Visual Rotate Phone Graphic */}
        <div className="flex items-center justify-center gap-3 py-1">
          <div className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-white/[0.05] border border-white/15">
            <Smartphone className="w-7 h-7 text-slate-300 -rotate-90 transition-transform" />
            <div className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-500/90 text-slate-950 flex items-center justify-center shadow">
              <RotateCw className="w-3.5 h-3.5 animate-spin [animation-duration:4s]" />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <h3
            className={`font-display ${
              compact ? 'text-lg sm:text-xl' : 'text-2xl'
            } font-extrabold tracking-tight text-white leading-tight`}
          >
            Rotate Device to Landscape
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Portrait orientation detected during broadcast. Rotate your device sideways to{' '}
            <span className="font-semibold text-white">Landscape (16:9)</span> so the live
            scoreboard spans edge-to-edge on YouTube &amp; Smart TVs.
          </p>
        </div>

        {/* Live Detected Dimensions / Context */}
        {(contextLabel || (width && height)) && (
          <div className="pt-1 border-t border-white/10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-400 tabular-nums">
            {width && height ? (
              <span>
                Detected: <span className="text-amber-200">{width}×{height} (Portrait)</span>
              </span>
            ) : null}
            {contextLabel ? <span className="truncate max-w-full">{contextLabel}</span> : null}
          </div>
        )}

        {onDismiss && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onDismiss}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/20 border border-white/15 transition-colors cursor-pointer"
            >
              Continue Anyway
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
