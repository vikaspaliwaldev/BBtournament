import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Tv,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Group, Match, Team, Tournament } from '../types/tournament';
import {
  buildOverlayChannelId,
  buildOverlayUrl,
  evaluateStreamHealth,
  getAvailableCourts,
  OverlayHeartbeatRecord,
  OverlayPosition,
  OverlayStyle,
  resolveOverlayMatch,
} from '../lib/broadcastOverlay';
import { subscribeOverlayHeartbeat } from '../lib/apiService';
import { BroadcastScorebug } from './BroadcastOverlayView';
import { OrientationLockOverlay } from './OrientationLockOverlay';

interface Props {
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  matches: Match[];
  initialMatchId?: string;
  onClose: () => void;
}

export const BroadcastStudioModal: React.FC<Props> = ({
  tournament,
  groups,
  teams,
  matches,
  initialMatchId = '',
  onClose,
}) => {
  const courts = useMemo(() => getAvailableCourts(matches), [matches]);
  const initialMatch = useMemo(
    () => matches.find((m) => m.id === initialMatchId) || null,
    [matches, initialMatchId]
  );

  const [mode, setMode] = useState<'court' | 'match'>('court');
  const [selectedCourt, setSelectedCourt] = useState<string>(
    () => initialMatch?.court || courts[0] || ''
  );
  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    () =>
      initialMatch?.id ||
      matches.find((m) => m.status === 'live' || m.status === 'tiebreak')?.id ||
      matches[0]?.id ||
      ''
  );
  const [position, setPosition] = useState<OverlayPosition>('bottom');
  const [style, setStyle] = useState<OverlayStyle>('bar');
  const [showShooter, setShowShooter] = useState(true);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [heartbeat, setHeartbeat] = useState<OverlayHeartbeatRecord | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const refreshHealthRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const effectiveCourt =
    selectedCourt && courts.includes(selectedCourt)
      ? selectedCourt
      : selectedCourt === ''
      ? ''
      : courts[0] || '';

  const effectiveMatchId =
    selectedMatchId && matches.some((m) => m.id === selectedMatchId)
      ? selectedMatchId
      : matches[0]?.id || '';

  const activeChannelId = useMemo(
    () =>
      tournament?.id
        ? buildOverlayChannelId({
            tournamentId: tournament.id,
            mode,
            court: effectiveCourt,
            matchId: effectiveMatchId,
          })
        : '',
    [tournament?.id, mode, effectiveCourt, effectiveMatchId]
  );

  // Subscribe to real-time Stream Health heartbeat for the selected court/match channel
  useEffect(() => {
    if (!activeChannelId) {
      setHeartbeat(null);
      refreshHealthRef.current = null;
      return;
    }
    setHeartbeat(null);
    const sub = subscribeOverlayHeartbeat(activeChannelId, (record) => {
      setHeartbeat(record);
    });
    refreshHealthRef.current = sub.refresh;
    return () => {
      sub.unsubscribe();
      refreshHealthRef.current = null;
    };
  }, [activeChannelId]);

  const resolvedPreview = useMemo(
    () =>
      resolveOverlayMatch(
        matches,
        mode === 'match'
          ? { matchId: effectiveMatchId }
          : { court: effectiveCourt },
        nowMs
      ),
    [matches, mode, effectiveMatchId, effectiveCourt, nowMs]
  );

  // Tick live clock (250ms when match timer runs, 1s otherwise so Stream Health age ticks smoothly)
  const previewTimerRunning = Boolean(resolvedPreview.match?.timerRunning);
  useEffect(() => {
    const id = window.setInterval(
      () => setNowMs(Date.now()),
      previewTimerRunning ? 250 : 1000
    );
    return () => window.clearInterval(id);
  }, [previewTimerRunning]);

  const streamHealth = useMemo(
    () => evaluateStreamHealth(heartbeat, nowMs),
    [heartbeat, nowMs]
  );

  const handleManualHealthCheck = async () => {
    setCheckingHealth(true);
    try {
      if (refreshHealthRef.current) {
        await refreshHealthRef.current();
      }
      setNowMs(Date.now());
    } finally {
      window.setTimeout(() => setCheckingHealth(false), 350);
    }
  };

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const overlayUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    return buildOverlayUrl(origin, pathname, {
      tournamentId: tournament?.id || '',
      mode,
      court: effectiveCourt,
      matchId: effectiveMatchId,
      position,
      style,
      showShooter,
    });
  }, [tournament?.id, mode, effectiveCourt, effectiveMatchId, position, style, showShooter]);

  const previewTabUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    return buildOverlayUrl(origin, pathname, {
      tournamentId: tournament?.id || '',
      mode,
      court: effectiveCourt,
      matchId: effectiveMatchId,
      position,
      style,
      showShooter,
      demoBg: true,
    });
  }, [tournament?.id, mode, effectiveCourt, effectiveMatchId, position, style, showShooter]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(overlayUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = overlayUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#26303D]/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white rounded-2xl border border-[#E5E2D9] shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 bg-[#EDF3F9] text-[#22364D] border-b border-[#D5E2F0] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#D5E2F0] flex items-center justify-center shrink-0">
              <Tv className="w-5 h-5 text-[#C96A3B]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-xl font-bold tracking-tight leading-tight">
                  YouTube Live Stream Overlay
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2E624A]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Admin Only
                </span>
              </div>
              <p className="text-xs text-[#586573] truncate">
                Full-width 16:9 landscape scoreboard for PRISM Live Studio &amp; Smart TVs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stream overlay setup"
            className="p-1.5 rounded-lg text-[#4B5867] hover:text-[#22364D] hover:bg-white/70 cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto">
          {/* Controls Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Tracking Mode */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#3C4B5C]">
                Scoreboard Tracking Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('court')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    mode === 'court'
                      ? 'bg-[#2D4561] text-white border-[#2D4561]'
                      : 'bg-white text-[#3C4B5C] border-[#DCD8CD] hover:bg-[#FAF9F5]'
                  }`}
                >
                  Auto-Follow Court
                </button>
                <button
                  type="button"
                  onClick={() => setMode('match')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    mode === 'match'
                      ? 'bg-[#2D4561] text-white border-[#2D4561]'
                      : 'bg-white text-[#3C4B5C] border-[#DCD8CD] hover:bg-[#FAF9F5]'
                  }`}
                >
                  Single Match Lock
                </button>
              </div>
              {mode === 'court' ? (
                <select
                  aria-label="Select court to auto-follow"
                  value={effectiveCourt}
                  onChange={(e) => setSelectedCourt(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium text-[#26303D] bg-[#FAF9F5] border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                >
                  <option value="">All Courts (Auto-follow any live match)</option>
                  {courts.map((c) => (
                    <option key={c} value={c}>
                      {c} (Recommended — auto-switches between matches)
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  aria-label="Select specific match"
                  value={effectiveMatchId}
                  onChange={(e) => setSelectedMatchId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium text-[#26303D] bg-[#FAF9F5] border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                >
                  {matches
                    .filter((m) => !m.isBye)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.matchNo} · {teamById.get(m.team1Id)?.shortCode || 'T1'} vs{' '}
                        {teamById.get(m.team2Id)?.shortCode || 'T2'} ({m.court})
                      </option>
                    ))}
                </select>
              )}
            </div>

            {/* Layout & Placement */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#3C4B5C]">
                Landscape Layout &amp; Placement
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setStyle('bar')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    style === 'bar'
                      ? 'bg-[#2D4561] text-white border-[#2D4561]'
                      : 'bg-white text-[#3C4B5C] border-[#DCD8CD] hover:bg-[#FAF9F5]'
                  }`}
                >
                  Full-Width Bar (16:9)
                </button>
                <button
                  type="button"
                  onClick={() => setStyle('compact')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    style === 'compact'
                      ? 'bg-[#2D4561] text-white border-[#2D4561]'
                      : 'bg-white text-[#3C4B5C] border-[#DCD8CD] hover:bg-[#FAF9F5]'
                  }`}
                >
                  Compact Corner
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="inline-flex rounded-lg border border-[#E5E2D9] bg-[#F2F0EA] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPosition('bottom')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      position === 'bottom'
                        ? 'bg-white text-[#22364D] shadow-xs'
                        : 'text-[#64707E] hover:text-[#22364D]'
                    }`}
                  >
                    Bottom Edge
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosition('top')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      position === 'top'
                        ? 'bg-white text-[#22364D] shadow-xs'
                        : 'text-[#64707E] hover:text-[#22364D]'
                    }`}
                  >
                    Top Edge
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3C4B5C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showShooter}
                    onChange={(e) => setShowShooter(e.target.checked)}
                    className="rounded border-[#DCD8CD] accent-[#2D4561]"
                  />
                  Live Shooter
                </label>
              </div>
            </div>
          </div>

          {/* Real-Time Stream Health Indicator */}
          <div
            className={`rounded-xl border px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
              streamHealth.state === 'connected'
                ? 'bg-[#EAF3EE] border-[#CCE0D4]'
                : streamHealth.state === 'portrait_warning' || streamHealth.state === 'stale'
                ? 'bg-[#FCF6E6] border-[#EBDCBA]'
                : 'bg-[#FAF9F5] border-[#E5E2D9]'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  streamHealth.state === 'connected'
                    ? 'bg-[#DCECE3] text-[#2E624A]'
                    : streamHealth.state === 'portrait_warning' || streamHealth.state === 'stale'
                    ? 'bg-[#F5E8C8] text-[#7F5E1E]'
                    : 'bg-[#ECEAE2] text-[#64707E]'
                }`}
              >
                {streamHealth.state === 'connected' ? (
                  <Wifi className="w-4 h-4" />
                ) : streamHealth.state === 'portrait_warning' || streamHealth.state === 'stale' ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <WifiOff className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#22364D]">
                    <Activity className="w-3.5 h-3.5 text-[#64707E]" />
                    Stream Health:
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      streamHealth.state === 'connected'
                        ? 'text-[#2E624A]'
                        : streamHealth.state === 'portrait_warning' || streamHealth.state === 'stale'
                        ? 'text-[#7F5E1E]'
                        : 'text-[#64707E]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        streamHealth.state === 'connected'
                          ? 'bg-[#3B7A5E] animate-pulse'
                          : streamHealth.state === 'portrait_warning' || streamHealth.state === 'stale'
                          ? 'bg-[#C4963D]'
                          : 'bg-[#9AA3AE]'
                      }`}
                    />
                    {streamHealth.label}
                  </span>
                  {streamHealth.ageSec !== null && streamHealth.state !== 'offline' && (
                    <span className="text-[11px] font-mono text-[#64707E] tabular-nums">
                      · Last ping {streamHealth.ageSec}s ago
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#586573] mt-0.5 leading-relaxed">
                  {streamHealth.detail}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleManualHealthCheck()}
              disabled={checkingHealth}
              className="self-start sm:self-center inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#3C4B5C] bg-white hover:bg-[#F2F0EA] border border-[#DCD8CD] transition-colors shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`} />
              Check Now
            </button>
          </div>

          {/* Live 16:9 Landscape Broadcast Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#3C4B5C]">
                Live 16:9 Landscape TV &amp; YouTube Preview
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#64707E]">
                <RotateCw className="w-3 h-3 text-[#C96A3B]" />
                Landscape Only (Edge-to-Edge)
              </span>
            </div>
            <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-[#DCD8CD] bg-gradient-to-br from-[#2A3A4E] via-[#223246] to-[#192433]">
              {/* Subtle simulated camera-view basketball court outline */}
              <svg
                viewBox="0 0 640 360"
                className="absolute inset-0 w-full h-full opacity-15 pointer-events-none text-white"
                fill="none"
                aria-hidden="true"
              >
                <rect x="36" y="28" width="568" height="304" stroke="currentColor" strokeWidth="2" />
                <line x1="320" y1="28" x2="320" y2="332" stroke="currentColor" strokeWidth="2" />
                <circle cx="320" cy="180" r="46" stroke="currentColor" strokeWidth="2" />
                <path d="M36 92 A110 110 0 0 1 36 268" stroke="currentColor" strokeWidth="2" />
                <path d="M604 92 A110 110 0 0 0 604 268" stroke="currentColor" strokeWidth="2" />
              </svg>
              <div className="absolute top-3 right-3 px-2 py-0.5 rounded bg-black/40 border border-white/15 text-[10px] font-mono text-slate-200 pointer-events-none">
                LANDSCAPE 16:9 CAMERA AREA
              </div>
              <BroadcastScorebug
                match={resolvedPreview.match}
                autoState={resolvedPreview.autoState}
                tournament={tournament}
                groups={groups}
                teams={teams}
                courtLabel={mode === 'court' ? effectiveCourt : ''}
                position={position}
                style={style}
                showShooter={showShooter}
                nowMs={nowMs}
                inPreview
              />
              {streamHealth.state === 'portrait_warning' && heartbeat && (
                <OrientationLockOverlay
                  compact
                  width={heartbeat.viewportWidth}
                  height={heartbeat.viewportHeight}
                  contextLabel={heartbeat.court || resolvedPreview.match?.court}
                />
              )}
            </div>
          </div>

          {/* Copyable Overlay URL Box */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#3C4B5C]">
              Overlay Web Source URL (Save Once in PRISM Live Studio)
            </label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={overlayUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Broadcast overlay URL"
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono text-[#3C4B5C] bg-[#FAF9F5] border border-[#DCD8CD] rounded-lg select-all"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    copied
                      ? 'bg-[#3B7A5E] text-white'
                      : 'bg-[#C96A3B] hover:bg-[#B2592E] text-white'
                  }`}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied URL' : 'Copy URL'}
                </button>
                <a
                  href={previewTabUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#2D4561] bg-[#EDF3F9] hover:bg-[#E0EAF5] border border-[#D5E2F0] transition-colors"
                  title="Open overlay preview in a new browser tab"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Test Tab</span>
                </a>
              </div>
            </div>
          </div>

          {/* Phone-Based YouTube + Smart TV Quick Setup Guide */}
          <div className="rounded-xl bg-[#FAF9F5] border border-[#E5E2D9] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#22364D]">
              <Smartphone className="w-4 h-4 text-[#C96A3B]" />
              <span>PRISM Live Studio Setup (One-Time Save → 2-Tap Match Day)</span>
            </div>
            <ol className="space-y-1.5 text-xs text-[#586573] list-decimal list-inside leading-relaxed">
              <li>
                In <span className="font-semibold text-[#22364D]">PRISM Live Studio</span>, switch to <span className="font-semibold text-[#22364D]">LIVE</span> mode and lock the stream orientation to <span className="font-semibold text-[#22364D]">Landscape (16:9)</span> (portrait mode is blocked by the overlay).
              </li>
              <li>
                <span className="font-semibold text-[#22364D]">Swipe Right → Left</span> on the camera screen to open <span className="font-semibold text-[#22364D]">My Studio</span> → tap <span className="font-semibold text-[#22364D]">Widget → Web</span> → paste the URL above and tap <span className="font-semibold text-[#22364D]">Save</span>.
              </li>
              <li>
                Tap the saved tile to turn it <span className="font-semibold text-[#22364D]">ON</span>, stretch it full-width from the left edge to the right edge at the bottom, and tap <span className="font-semibold text-[#22364D]">Ready → Go Live</span>.
              </li>
              <li>
                <span className="font-semibold text-[#22364D]">Match-Day Tip:</span> Keep the camera phone on a tripod in PRISM Live (it auto-switches matches on the court), and do your live shot scoring from a second phone — scores update on YouTube &amp; Smart TVs automatically.
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
