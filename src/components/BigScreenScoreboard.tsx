import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Monitor,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getShotColumns, Group, Match, Team, Tournament } from '../types/tournament';
import {
  computeRowStats,
  computeTeamTableTotals,
  formatClock,
  getLiveRemainingSeconds,
  playAudioCue,
} from '../lib/scoring';
import {
  OrientationLockOverlay,
  useBroadcastOrientation,
} from './OrientationLockOverlay';

interface Props {
  match: Match;
  allMatches: Match[];
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  onSelectMatch: (matchId: string) => void;
  onClose: () => void;
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

export const BigScreenScoreboard: React.FC<Props> = ({
  match,
  allMatches,
  tournament,
  groups,
  teams,
  onSelectMatch,
  onClose,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dismissedOrientationWarning, setDismissedOrientationWarning] = useState(false);
  const orientation = useBroadcastOrientation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastCountdownRef = useRef<string>('');
  const buzzerRef = useRef<string>('');

  // Re-arm orientation lock warning automatically whenever device rotates back to landscape
  useEffect(() => {
    if (!orientation.isPortrait) {
      setDismissedOrientationWarning(false);
    }
  }, [orientation.isPortrait]);

  // Keep body scroll locked while big-screen scoreboard is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Screen Wake Lock so courtside TV/tablet never dims during live broadcast
  useEffect(() => {
    let sentinel: WakeLockSentinelLike | null = null;
    let active = true;

    const acquire = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        };
        if (nav.wakeLock && active) {
          sentinel = await nav.wakeLock.request('screen');
        }
      } catch {
        // Unsupported or blocked by power-saver mode
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinel && !sentinel.released) {
        void sentinel.release().catch(() => {});
      }
    };
  }, []);

  // Track native fullscreen changes & Escape key
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Live clock tick + Final-10-seconds audio cues & buzzer
  useEffect(() => {
    if (!match.timerRunning) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      const rem = getLiveRemainingSeconds(match, t);
      if (soundEnabled && rem > 0 && rem <= 10) {
        const key = `${match.id}-${match.activeHalf}-${match.timerStartedAtMs}-${rem}`;
        if (lastCountdownRef.current !== key) {
          lastCountdownRef.current = key;
          playAudioCue(rem <= 3 ? 'countdown_final' : 'countdown_tick');
        }
      }
      if (rem === 0) {
        const bKey = `${match.id}-${match.activeHalf}-${match.timerStartedAtMs}`;
        if (buzzerRef.current !== bKey) {
          buzzerRef.current = bKey;
          if (soundEnabled) playAudioCue('buzzer');
        }
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [match, soundEnabled]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore iframe fullscreen restrictions
    }
  };

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const firstSide: 'team1' | 'team2' = match.shootingFirst === 'team2' ? 'team2' : 'team1';
  const secondSide: 'team1' | 'team2' = firstSide === 'team1' ? 'team2' : 'team1';

  const shotColumns = getShotColumns(tournament);

  const getSide = (side: 'team1' | 'team2') => {
    const teamId = side === 'team1' ? match.team1Id : match.team2Id;
    const rows = side === 'team1' ? match.team1Rows : match.team2Rows;
    const extraScore = side === 'team1' ? match.team1ExtraScore : match.team2ExtraScore;
    const totals = computeTeamTableTotals(rows, shotColumns);
    return {
      side,
      teamId,
      team: teamById.get(teamId),
      rows,
      totals,
      extraScore,
      totalScore: totals.totalPoints + extraScore,
    };
  };

  const first = getSide(firstSide);
  const second = getSide(secondSide);
  const remainingSec = getLiveRemainingSeconds(match, nowMs);
  const grp = groupById.get(match.groupId);
  const stageText = match.stageLabel || grp?.name || (match.stage === 'swiss' ? `Swiss R${match.roundNumber}` : 'Match');

  const activeShootingSide = match.activeHalf === 2 ? second : first;
  const targetScore = first.totalScore + 1;
  const pointsNeeded = targetScore - second.totalScore;
  const winnerTeam =
    match.status === 'completed'
      ? teamById.get(match.winnerTeamId) ||
        (first.totalScore > second.totalScore
          ? first.team
          : second.totalScore > first.totalScore
          ? second.team
          : undefined)
      : undefined;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-70 bg-[#070D19] text-white flex flex-col justify-between overflow-y-auto select-none"
    >
      {/* Orientation Lock warning overlay when courtside broadcast screen is in Portrait */}
      {orientation.isPortrait && !dismissedOrientationWarning && (
        <OrientationLockOverlay
          fullScreen
          width={orientation.width}
          height={orientation.height}
          contextLabel={`${match.matchNo} · ${match.court}`}
          onDismiss={() => setDismissedOrientationWarning(true)}
        />
      )}
      {/* Top Broadcast Header */}
      <div className="shrink-0 px-4 sm:px-8 py-3 sm:py-4 border-b border-white/10 bg-[#0B1324] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
            alt="7PD Logo"
            referrerPolicy="no-referrer"
            className="w-9 h-9 sm:w-11 sm:h-11 rounded-full object-cover border border-white/20 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-mono text-orange-400 uppercase tracking-wider truncate">
              {tournament?.name || '7 PD Carnival 2026 — Basketball Shooting Challenge'}
            </div>
            <div className="text-xs sm:text-sm text-slate-300 font-semibold truncate">
              {match.matchNo} · {stageText} · {match.court}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {allMatches.length > 1 && (
            <select
              aria-label="Switch big-screen match"
              value={match.id}
              onChange={(e) => onSelectMatch(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-slate-900 border border-slate-700 text-slate-200 rounded-lg max-w-[190px] truncate"
            >
              {allMatches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.matchNo}: {teamById.get(m.team1Id)?.shortCode || 'T1'} vs {teamById.get(m.team2Id)?.shortCode || 'T2'}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label="Toggle fullscreen"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close big-screen scoreboard"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-xs font-bold text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Main Arena Scoreboard Centerpiece */}
      <div className="flex-1 flex flex-col justify-center px-4 sm:px-8 lg:px-12 py-4 sm:py-6 gap-5 sm:gap-7 max-w-[1500px] w-full mx-auto">
        {/* Giant Countdown Clock + Status Line */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-mono font-bold uppercase tracking-widest text-slate-300">
            <Monitor className="w-4 h-4 text-orange-400" />
            <span>
              {match.status === 'completed'
                ? 'OFFICIAL FINAL RESULT'
                : match.status === 'tiebreak'
                ? 'SUDDEN-DEATH TIE-BREAKER'
                : match.status === 'scheduled'
                ? 'UPCOMING MATCH · READY FOR TIP-OFF'
                : match.activeHalf === 1
                ? '1ST HALF · RUNNING CLOCK'
                : '2ND HALF · TARGET CHASE'}
            </span>
            <span className="text-slate-600">·</span>
            <span className={match.timerRunning ? 'text-emerald-400' : 'text-amber-400'}>
              {match.status === 'completed'
                ? 'COMPLETE'
                : match.timerRunning
                ? 'CLOCK LIVE'
                : 'CLOCK STOPPED'}
            </span>
          </div>

          <div
            className={`font-mono font-extrabold tabular-nums tracking-tight leading-none py-3 px-6 sm:px-10 rounded-2xl border inline-block transition-colors ${
              remainingSec <= 10 && match.timerRunning
                ? 'bg-red-950/90 border-red-500 text-red-400 text-6xl sm:text-8xl lg:text-[8.5rem]'
                : remainingSec <= 30 && match.timerRunning
                ? 'bg-red-950/50 border-red-700/80 text-red-300 text-6xl sm:text-8xl lg:text-[8.5rem]'
                : 'bg-[#0F1A2E] border-slate-700/80 text-orange-400 text-6xl sm:text-8xl lg:text-[8.5rem]'
            }`}
          >
            {formatClock(remainingSec)}
          </div>
        </div>

        {/* Team Scores Comparison */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          {[
            { info: first, halfLabel: '1ST HALF SHOOTER', isActive: match.status === 'live' && match.activeHalf === 1 },
            { info: second, halfLabel: '2ND HALF SHOOTER', isActive: match.status === 'live' && match.activeHalf === 2 },
          ].map(({ info, halfLabel, isActive }) => {
            const isWinner = winnerTeam && winnerTeam.id === info.teamId;
            return (
              <div
                key={info.side}
                className={`rounded-2xl overflow-hidden border-2 transition-all bg-[#0F172A] ${
                  isWinner
                    ? 'border-emerald-400 shadow-[0_0_40px_rgba(16,185,129,0.2)]'
                    : isActive
                    ? 'border-[#EA580C] shadow-[0_0_40px_rgba(234,88,12,0.18)]'
                    : 'border-slate-800'
                }`}
              >
                <div
                  className="h-2.5 w-full"
                  style={{ backgroundColor: info.team?.accentColor || '#1B365D' }}
                />
                <div className="p-5 sm:p-7 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider">
                      <span className={isActive ? 'text-orange-400' : 'text-slate-400'}>
                        {halfLabel}
                      </span>
                      {isActive && (
                        <span className="px-2 py-0.5 rounded bg-[#EA580C] text-white text-[10px]">
                          ON COURT
                        </span>
                      )}
                      {isWinner && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px]">
                          <Trophy className="w-3 h-3" />
                          WINNER
                        </span>
                      )}
                    </div>
                    <div className="font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight truncate mt-1.5">
                      {info.team?.name || 'Team'}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm font-mono text-slate-400 tabular-nums">
                      <span>Code: {info.team?.shortCode || '---'}</span>
                      <span>Shots: {info.totals.totalAttempts} / 50</span>
                      <span>Made: {info.totals.totalMade}</span>
                      {info.extraScore > 0 && (
                        <span className="text-orange-400 font-bold">
                          Tie-Break +{info.extraScore}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono text-6xl sm:text-8xl font-extrabold text-white tabular-nums leading-none">
                      {info.totalScore}
                    </div>
                    <div className="text-xs font-mono uppercase tracking-wider text-slate-400 mt-1">
                      POINTS
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 2nd-Half Target Chase / Winner Banner */}
        {match.status === 'completed' && winnerTeam ? (
          <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/60 px-6 py-4 text-center">
            <div className="inline-flex items-center gap-2 font-display text-2xl sm:text-4xl font-extrabold text-emerald-300 tracking-tight">
              <Trophy className="w-7 h-7 sm:w-9 sm:h-9 text-amber-400" />
              <span>
                {winnerTeam.name} WINS ({first.totalScore} – {second.totalScore})
              </span>
            </div>
          </div>
        ) : match.status === 'live' && match.activeHalf === 2 ? (
          <div className="rounded-xl bg-[#1B365D]/70 border border-blue-400/40 px-6 py-3.5 text-center font-mono">
            {pointsNeeded > 0 ? (
              <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-white tabular-nums">
                TARGET <span className="text-orange-400">{targetScore}</span> ·{' '}
                {second.team?.name || '2nd Half Team'} NEEDS{' '}
                <span className="text-orange-400">{pointsNeeded}</span> MORE PT{pointsNeeded === 1 ? '' : 'S'} TO WIN
                <span className="text-slate-300 text-sm sm:text-lg ml-3">
                  ({second.totals.totalMade}/50 made)
                </span>
              </div>
            ) : (
              <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-emerald-300 tabular-nums">
                {second.team?.name || '2nd Half Team'} LEADS BY +{second.totalScore - first.totalScore} PTS!
              </div>
            )}
          </div>
        ) : match.status === 'tiebreak' ? (
          <div className="rounded-xl bg-orange-950/80 border border-orange-500 px-6 py-3.5 text-center font-mono text-lg sm:text-2xl font-bold text-orange-300">
            MATCH TIED — SUDDEN-DEATH TIE-BREAKER IN PROGRESS (5 × 1 EXTRA SHOTS)
          </div>
        ) : null}

        {/* Active Half 5-Shooter Live Progress Strip */}
        {match.status !== 'scheduled' && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
            {activeShootingSide.rows.map((row) => {
              const stats = computeRowStats(row, shotColumns);
              const hasScored = stats.shotsMade > 0;
              return (
                <div
                  key={row.order}
                  className={`rounded-xl px-3.5 py-3 border flex flex-col justify-between ${
                    hasScored
                      ? 'bg-emerald-950/40 border-emerald-700/60'
                      : 'bg-slate-900/70 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span>P{row.order}</span>
                    <span className="tabular-nums">{stats.shotsMade}/10 made</span>
                  </div>
                  <div className="text-sm sm:text-base font-bold text-white truncate my-1">
                    {row.shooterName || `Player ${row.order}`}
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-slate-400">{stats.shotsMade} made</span>
                    <span className="text-orange-400 font-bold text-sm">{stats.points} pts</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle Bottom Strip */}
      <div className="shrink-0 px-6 py-2.5 border-t border-white/10 bg-[#0B1324] flex items-center justify-between text-[11px] text-slate-400 font-mono">
        <span>7PD SPORTS COMMITTEE · COURTSIDE LIVE DISPLAY</span>
        <span>AUTO-SYNCED · SCREEN WAKE LOCK ACTIVE</span>
      </div>
    </div>
  );
};
