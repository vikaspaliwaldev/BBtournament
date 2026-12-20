import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trophy } from 'lucide-react';
import { getShotColumns, Group, Match, Team, Tournament } from '../types/tournament';
import {
  sendOverlayHeartbeat,
  subscribeTournaments,
  subscribeTournamentState,
} from '../lib/apiService';
import {
  computeTeamTableTotals,
  formatClock,
  getLiveRemainingSeconds,
} from '../lib/scoring';
import {
  BroadcastOverlayParams,
  buildOverlayChannelId,
  getActiveShooterSummary,
  OVERLAY_HEARTBEAT_INTERVAL_MS,
  OverlayAutoState,
  OverlayPosition,
  OverlayStyle,
  resolveOverlayMatch,
} from '../lib/broadcastOverlay';
import {
  OrientationLockOverlay,
  useBroadcastOrientation,
} from './OrientationLockOverlay';

export interface BroadcastScorebugProps {
  match: Match | null;
  autoState: OverlayAutoState;
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  courtLabel?: string;
  position: OverlayPosition;
  style: OverlayStyle;
  showShooter: boolean;
  nowMs: number;
  /** Compact scaling when rendered inside an in-app preview container */
  inPreview?: boolean;
}

export const BroadcastScorebug: React.FC<BroadcastScorebugProps> = ({
  match,
  autoState,
  tournament,
  groups,
  teams,
  courtLabel,
  position,
  style,
  showShooter,
  nowMs,
  inPreview = false,
}) => {
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const alignmentClass = position === 'top' ? 'justify-start' : 'justify-end';
  const compactPadding = inPreview ? 'p-2.5 sm:p-4' : 'px-3 py-3 sm:px-6 sm:py-5';

  // Waiting / No-match ribbon so the camera broadcast stays clean & branded
  if (!match) {
    if (style === 'compact') {
      return (
        <div
          className={`w-full h-full flex flex-col ${alignmentClass} items-start ${compactPadding} pointer-events-none select-none`}
        >
          <div className="bg-[#0B1324]/92 backdrop-blur-md border border-white/15 rounded-xl px-4 py-2.5 shadow-2xl flex items-center gap-3 text-white max-w-full">
            <img
              src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
              alt="7PD Sports Committee"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-orange-300 truncate">
                {tournament?.name || '7 PD Carnival 2026 — Basketball'}
              </div>
              <div className="text-xs text-slate-300 font-medium truncate">
                {courtLabel ? `${courtLabel} · ` : ''}Waiting for next match
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`w-full h-full flex flex-col ${alignmentClass} items-stretch pointer-events-none select-none`}
      >
        <div
          className={`w-full bg-[#0B1324]/94 backdrop-blur-md ${
            position === 'top' ? 'border-b' : 'border-t'
          } border-white/15 px-4 sm:px-6 py-2.5 shadow-2xl flex items-center justify-between gap-3 text-white`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
              alt="7PD Sports Committee"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-orange-300 truncate">
                {tournament?.name || '7 PD Carnival 2026 — Basketball'}
              </div>
              <div className="text-xs text-slate-300 font-medium truncate">
                {courtLabel ? `${courtLabel} · ` : ''}Waiting for next match
              </div>
            </div>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 shrink-0">
            7PD Sports Committee
          </span>
        </div>
      </div>
    );
  }

  const firstSide: 'team1' | 'team2' = match.shootingFirst === 'team2' ? 'team2' : 'team1';
  const secondSide: 'team1' | 'team2' = firstSide === 'team1' ? 'team2' : 'team1';

  const shotColumns = getShotColumns(tournament);

  const buildSide = (side: 'team1' | 'team2') => {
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

  const first = buildSide(firstSide);
  const second = buildSide(secondSide);
  const remainingSec = getLiveRemainingSeconds(match, nowMs);
  const grp = groupById.get(match.groupId);
  const stageText =
    match.stageLabel ||
    grp?.name ||
    (match.stage === 'swiss' ? `Swiss R${match.roundNumber}` : 'Match');

  const isLive = match.status === 'live';
  const isTiebreak = match.status === 'tiebreak';
  const isCompleted = match.status === 'completed';
  const isScheduled = match.status === 'scheduled';

  const firstActive = isLive && match.activeHalf === 1;
  const secondActive = isLive && match.activeHalf === 2;

  const winnerId = isCompleted
    ? match.winnerTeamId ||
      (first.totalScore > second.totalScore
        ? first.teamId
        : second.totalScore > first.totalScore
        ? second.teamId
        : '')
    : '';
  const winnerTeam = winnerId ? teamById.get(winnerId) : undefined;
  const firstIsWinner = Boolean(winnerId && winnerId === first.teamId);
  const secondIsWinner = Boolean(winnerId && winnerId === second.teamId);

  const activeRows = match.activeHalf === 2 ? second.rows : first.rows;
  const activeShooter = showShooter && isLive ? getActiveShooterSummary(activeRows, shotColumns) : null;

  const targetScore = first.totalScore + 1;
  const pointsNeeded = targetScore - second.totalScore;

  const statusBadgeText = isCompleted
    ? 'FINAL'
    : isTiebreak
    ? 'TIE-BREAK'
    : isScheduled || autoState === 'up_next'
    ? 'UP NEXT'
    : match.activeHalf === 1
    ? '1ST HALF'
    : '2ND HALF';

  const isClockCritical = isLive && match.timerRunning && remainingSec <= 10;
  const isClockWarning = isLive && match.timerRunning && remainingSec > 10 && remainingSec <= 30;

  // Dynamic ticker text for integrated broadcast strip
  let tickerText = '';
  let tickerAccent: 'neutral' | 'live' | 'chase' | 'final' = 'neutral';
  if (isCompleted && winnerTeam) {
    tickerText = `FINAL · ${winnerTeam.name} wins ${first.totalScore} – ${second.totalScore}`;
    tickerAccent = 'final';
  } else if (isTiebreak) {
    tickerText = 'SUDDEN-DEATH TIE-BREAKER · 5 × 1 EXTRA SHOTS';
    tickerAccent = 'chase';
  } else if (isLive && match.activeHalf === 2) {
    if (pointsNeeded > 0) {
      const shooterSnippet = activeShooter
        ? ` · Shooting: ${activeShooter.name} (${activeShooter.points} pts, ${activeShooter.shotsMade}/10 made)`
        : '';
      tickerText = `TARGET ${targetScore} · ${second.team?.shortCode || second.team?.name || 'Team 2'} needs ${pointsNeeded} pt${pointsNeeded === 1 ? '' : 's'} (${second.totals.totalMade}/50 made)${shooterSnippet}`;
      tickerAccent = 'chase';
    } else {
      tickerText = `${second.team?.name || 'Team 2'} leads by +${second.totalScore - first.totalScore} pts`;
      tickerAccent = 'final';
    }
  } else if (isLive && activeShooter) {
    tickerText = `NOW SHOOTING: ${activeShooter.name} · ${activeShooter.points} pts (${activeShooter.attempts}/10 shots)`;
    tickerAccent = 'live';
  } else if (isScheduled) {
    tickerText = `UP NEXT · ${match.scheduledAt || 'Starting Soon'} · ${match.court}`;
    tickerAccent = 'neutral';
  }

  // ==================== COMPACT CORNER SCOREBUG ====================
  if (style === 'compact') {
    return (
      <div
        className={`w-full h-full flex flex-col ${alignmentClass} items-start ${compactPadding} pointer-events-none select-none`}
      >
        <div
          className={`${
            inPreview ? 'w-[255px]' : 'w-[280px] sm:w-[330px]'
          } bg-[#0B1324]/92 backdrop-blur-md border border-white/15 rounded-xl overflow-hidden shadow-2xl text-white`}
        >
          {/* Compact Header */}
          <div className="px-3 py-1.5 bg-[#070D19]/90 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <img
                src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
                alt="7PD"
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded-full object-cover border border-white/20 shrink-0"
              />
              <span className="text-[10px] font-mono font-semibold text-slate-300 truncate">
                {match.matchNo} · {match.court}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {(isLive || isTiebreak) && (
                <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
              )}
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-orange-300">
                {statusBadgeText}
              </span>
              {!isCompleted && !isScheduled && (
                <span
                  className={`font-mono text-xs font-extrabold tabular-nums px-1.5 py-0.5 rounded ${
                    isClockCritical
                      ? 'bg-red-900/90 text-red-200'
                      : isClockWarning
                      ? 'bg-amber-900/80 text-amber-200'
                      : 'bg-white/10 text-white'
                  }`}
                >
                  {formatClock(remainingSec)}
                </span>
              )}
            </div>
          </div>

          {/* Two Stacked Team Rows */}
          <div className="divide-y divide-white/10">
            {[
              {
                info: first,
                active: firstActive,
                isWinner: firstIsWinner,
                isLoser: isCompleted && Boolean(winnerId) && !firstIsWinner,
              },
              {
                info: second,
                active: secondActive,
                isWinner: secondIsWinner,
                isLoser: isCompleted && Boolean(winnerId) && !secondIsWinner,
              },
            ].map(({ info, active, isWinner, isLoser }) => (
              <div
                key={info.side}
                className={`flex items-center justify-between gap-2 pr-3 pl-0 transition-colors ${
                  active ? 'bg-white/[0.06]' : ''
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1 py-2">
                  <div
                    className="w-1.5 self-stretch shrink-0"
                    style={{ backgroundColor: info.team?.accentColor || '#1B365D' }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`font-display text-base sm:text-lg font-bold tracking-tight truncate leading-none ${
                          isLoser ? 'text-slate-400' : 'text-white'
                        }`}
                      >
                        {info.team?.name || 'Team'}
                      </span>
                      {active && (
                        <span className="w-1.5 h-1.5 rounded-full bg-orange-400 shrink-0" />
                      )}
                      {isWinner && (
                        <Trophy className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 tabular-nums mt-0.5">
                      {info.totals.totalAttempts}/50 shots
                      {info.extraScore > 0 ? ` · TB +${info.extraScore}` : ''}
                    </div>
                  </div>
                </div>
                <div
                  className={`font-mono text-2xl font-extrabold tabular-nums leading-none shrink-0 ${
                    isWinner
                      ? 'text-emerald-300'
                      : isLoser
                      ? 'text-slate-400'
                      : 'text-white'
                  }`}
                >
                  {isScheduled ? '—' : info.totalScore}
                </div>
              </div>
            ))}
          </div>

          {/* Slim Ticker Footer */}
          {tickerText && (
            <div
              className={`px-3 py-1.5 text-[10px] font-mono font-medium truncate border-t border-white/10 ${
                tickerAccent === 'final'
                  ? 'bg-emerald-950/70 text-emerald-200'
                  : tickerAccent === 'chase'
                  ? 'bg-[#1B365D]/90 text-orange-200'
                  : 'bg-[#070D19]/85 text-slate-300'
              }`}
            >
              {tickerText}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== FULL-WIDTH EDGE-TO-EDGE 16:9 LANDSCAPE BAR ====================
  return (
    <div
      className={`w-full h-full flex flex-col ${alignmentClass} items-stretch pointer-events-none select-none`}
    >
      <div
        className={`w-full bg-[#0B1324]/94 backdrop-blur-md ${
          position === 'top' ? 'border-b' : 'border-t'
        } border-white/15 shadow-2xl text-white`}
      >
        {/* Top Slim Broadcast Meta + Live Ticker Strip (Edge-to-Edge) */}
        <div
          className={`px-3 sm:px-6 py-1 border-b border-white/10 flex items-center justify-between gap-3 text-[10px] sm:text-[11px] font-mono ${
            tickerAccent === 'final'
              ? 'bg-emerald-950/85'
              : tickerAccent === 'chase'
              ? 'bg-[#142847]/95'
              : 'bg-[#070D19]/92'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 shrink">
            <img
              src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
              alt="7PD Sports Committee"
              referrerPolicy="no-referrer"
              className="w-4 h-4 rounded-full object-cover border border-white/20 shrink-0"
            />
            <span className="font-semibold text-orange-300 tracking-wide uppercase truncate">
              {tournament?.name || '7 PD Carnival 2026'}
            </span>
            <span className="text-slate-500 hidden sm:inline">·</span>
            <span className="text-slate-300 truncate hidden sm:inline">
              {match.matchNo} · {stageText} · {match.court}
            </span>
          </div>

          <div className="flex items-center gap-2.5 min-w-0 shrink-0 max-w-[55%]">
            {tickerText && (
              <span
                className={`truncate font-semibold ${
                  tickerAccent === 'final'
                    ? 'text-emerald-200'
                    : tickerAccent === 'chase'
                    ? 'text-orange-200'
                    : 'text-slate-200'
                }`}
              >
                {tickerText}
              </span>
            )}
            {(isLive || isTiebreak) && (
              <span className="inline-flex items-center gap-1 text-orange-300 font-bold shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
                LIVE
              </span>
            )}
          </div>
        </div>

        {/* Main Full-Width Edge-to-Edge Score Strip: Team 1 | Center Clock | Team 2 */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch w-full">
          {/* Team 1 (1st Half Shooter) — Flush Left Accent Bar */}
          <div
            className={`flex items-center justify-between gap-2 sm:gap-4 pr-3 sm:pr-6 pl-0 transition-colors ${
              firstActive ? 'bg-white/[0.06]' : ''
            }`}
          >
            <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1 py-2 sm:py-2.5">
              <div
                className="w-2 sm:w-2.5 self-stretch shrink-0"
                style={{ backgroundColor: first.team?.accentColor || '#1B365D' }}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`font-display ${
                      inPreview ? 'text-base sm:text-xl' : 'text-xl sm:text-3xl'
                    } font-extrabold tracking-tight truncate leading-none ${
                      isCompleted && winnerId && !firstIsWinner ? 'text-slate-400' : 'text-white'
                    }`}
                  >
                    {first.team?.name || 'Team 1'}
                  </span>
                  {firstIsWinner && (
                    <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300 shrink-0" />
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] sm:text-xs font-mono text-slate-400 tabular-nums mt-0.5 truncate">
                  {firstActive ? (
                    <span className="inline-flex items-center gap-1 text-orange-300 font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
                      SHOOTING
                    </span>
                  ) : (
                    <span>{first.team?.shortCode || 'T1'}</span>
                  )}
                  <span>· {first.totals.totalAttempts}/50</span>
                  {first.extraScore > 0 && (
                    <span className="text-orange-300">+{first.extraScore} TB</span>
                  )}
                </div>
              </div>
            </div>

            <div
              className={`font-mono ${
                inPreview ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-5xl'
              } font-extrabold tabular-nums leading-none shrink-0 ${
                firstIsWinner
                  ? 'text-emerald-300'
                  : isCompleted && winnerId
                  ? 'text-slate-400'
                  : 'text-white'
              }`}
            >
              {isScheduled ? '—' : first.totalScore}
            </div>
          </div>

          {/* Center Clock & Half Box */}
          <div className="px-3 sm:px-7 py-1.5 sm:py-2 bg-[#070D19]/95 border-x border-white/10 flex flex-col items-center justify-center min-w-[92px] sm:min-w-[144px]">
            <div
              className={`text-[9px] sm:text-[11px] font-mono font-bold uppercase tracking-widest ${
                isCompleted
                  ? 'text-emerald-300'
                  : isLive || isTiebreak
                  ? 'text-orange-300'
                  : 'text-slate-400'
              }`}
            >
              {statusBadgeText}
            </div>
            {isCompleted ? (
              <div className="font-mono text-xs sm:text-sm font-bold text-slate-300 mt-0.5">
                RESULT
              </div>
            ) : isScheduled ? (
              <div className="font-mono text-xs sm:text-sm font-bold text-slate-200 mt-0.5 tabular-nums">
                {match.scheduledAt ? match.scheduledAt.split('|').pop()?.trim() || 'SOON' : 'SOON'}
              </div>
            ) : (
              <div
                className={`font-mono ${
                  inPreview ? 'text-lg sm:text-2xl' : 'text-2xl sm:text-3xl'
                } font-extrabold tabular-nums leading-none mt-0.5 ${
                  isClockCritical
                    ? 'text-red-400'
                    : isClockWarning
                    ? 'text-amber-300'
                    : 'text-white'
                }`}
              >
                {formatClock(remainingSec)}
              </div>
            )}
          </div>

          {/* Team 2 (2nd Half Shooter) — Flush Right Accent Bar */}
          <div
            className={`flex items-center justify-between gap-2 sm:gap-4 pl-3 sm:pl-6 pr-0 transition-colors ${
              secondActive ? 'bg-white/[0.06]' : ''
            }`}
          >
            <div
              className={`font-mono ${
                inPreview ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-5xl'
              } font-extrabold tabular-nums leading-none shrink-0 ${
                secondIsWinner
                  ? 'text-emerald-300'
                  : isCompleted && winnerId
                  ? 'text-slate-400'
                  : 'text-white'
              }`}
            >
              {isScheduled ? '—' : second.totalScore}
            </div>

            <div className="flex items-center justify-end gap-2.5 sm:gap-4 min-w-0 flex-1 py-2 sm:py-2.5 text-right">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-end gap-1.5 min-w-0">
                  {secondIsWinner && (
                    <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300 shrink-0" />
                  )}
                  <span
                    className={`font-display ${
                      inPreview ? 'text-base sm:text-xl' : 'text-xl sm:text-3xl'
                    } font-extrabold tracking-tight truncate leading-none ${
                      isCompleted && winnerId && !secondIsWinner ? 'text-slate-400' : 'text-white'
                    }`}
                  >
                    {second.team?.name || 'Team 2'}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-2 text-[10px] sm:text-xs font-mono text-slate-400 tabular-nums mt-0.5 truncate">
                  {second.extraScore > 0 && (
                    <span className="text-orange-300">+{second.extraScore} TB</span>
                  )}
                  <span>{second.totals.totalAttempts}/50 ·</span>
                  {secondActive ? (
                    <span className="inline-flex items-center gap-1 text-orange-300 font-semibold">
                      SHOOTING
                      <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
                    </span>
                  ) : (
                    <span>{second.team?.shortCode || 'T2'}</span>
                  )}
                </div>
              </div>
              <div
                className="w-2 sm:w-2.5 self-stretch shrink-0"
                style={{ backgroundColor: second.team?.accentColor || '#1B365D' }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface OverlayPageProps {
  params: BroadcastOverlayParams;
}

/**
 * Chromeless, transparent-background page intended for PRISM Live Studio (Phone)
 * and OBS Studio Browser Source when streaming live to YouTube in Landscape (16:9).
 */
export const BroadcastOverlayPage: React.FC<OverlayPageProps> = ({ params }) => {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const viewport = useBroadcastOrientation();

  // Make html/body/#root fully transparent so PRISM Live & OBS render alpha cleanly over video
  useEffect(() => {
    document.documentElement.classList.add('overlay-transparent');
    return () => {
      document.documentElement.classList.remove('overlay-transparent');
    };
  }, []);

  // Subscribe to public tournaments
  useEffect(() => {
    const unsub = subscribeTournaments(
      (list) => setTournaments(list),
      () => {
        // Keep last good state silently during transient network drops on mobile 4G/5G
      }
    );
    return unsub;
  }, []);

  const targetTournamentId = useMemo(() => {
    if (params.tournamentId && tournaments.some((t) => t.id === params.tournamentId)) {
      return params.tournamentId;
    }
    const liveTournament = tournaments.find((t) => t.status === 'live');
    return liveTournament?.id || tournaments[0]?.id || params.tournamentId || '';
  }, [params.tournamentId, tournaments]);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === targetTournamentId) || null,
    [tournaments, targetTournamentId]
  );

  // Subscribe to public real-time state for the selected tournament
  useEffect(() => {
    if (!targetTournamentId) return;
    const unsub = subscribeTournamentState(targetTournamentId, {
      onGroups: setGroups,
      onTeams: setTeams,
      onPlayers: () => {},
      onMatches: setMatches,
      onError: () => {
        // Stay resilient on live broadcast streams
      },
    });
    return unsub;
  }, [targetTournamentId]);

  const resolved = useMemo(
    () =>
      resolveOverlayMatch(
        matches,
        { matchId: params.matchId, court: params.court },
        nowMs
      ),
    [matches, params.matchId, params.court, nowMs]
  );

  // Fast 250ms tick while clock is running; gentle 15s tick otherwise for FINAL -> UP NEXT transitions
  const isTimerRunning = Boolean(resolved.match?.timerRunning);
  useEffect(() => {
    const intervalMs = isTimerRunning ? 250 : 15000;
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [isTimerRunning]);

  // Enforce landscape orientation lock on broadcast streams
  const isPortraitBlocked = viewport.isPortrait;

  const heartbeatMode: 'court' | 'match' = params.matchId ? 'match' : 'court';
  const heartbeatChannelId = useMemo(
    () =>
      targetTournamentId
        ? buildOverlayChannelId({
            tournamentId: targetTournamentId,
            mode: heartbeatMode,
            court: params.court,
            matchId: params.matchId,
          })
        : '',
    [targetTournamentId, heartbeatMode, params.court, params.matchId]
  );

  // Keep latest overlay metadata in a ref so the 12s heartbeat interval stays stable
  const heartbeatPayloadRef = useRef({
    channelId: '',
    tournamentId: '',
    mode: heartbeatMode,
    court: params.court,
    matchId: '',
    matchNo: '',
    orientation: 'landscape' as 'landscape' | 'portrait',
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    style: params.style,
    autoState: resolved.autoState,
  });

  heartbeatPayloadRef.current = {
    channelId: heartbeatChannelId,
    tournamentId: targetTournamentId,
    mode: heartbeatMode,
    court: params.court || resolved.match?.court || '',
    matchId: resolved.match?.id || params.matchId || '',
    matchNo: resolved.match?.matchNo || '',
    orientation: isPortraitBlocked ? 'portrait' : 'landscape',
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    style: params.style,
    autoState: resolved.autoState,
  };

  // Send immediate heartbeat on channel/match/orientation change + periodic 12s keepalive
  useEffect(() => {
    if (!heartbeatChannelId || !targetTournamentId) return;
    void sendOverlayHeartbeat(heartbeatPayloadRef.current);
  }, [
    heartbeatChannelId,
    targetTournamentId,
    resolved.match?.id,
    resolved.match?.matchNo,
    resolved.autoState,
    isPortraitBlocked,
  ]);

  useEffect(() => {
    if (!heartbeatChannelId || !targetTournamentId) return;
    const id = window.setInterval(() => {
      void sendOverlayHeartbeat(heartbeatPayloadRef.current);
    }, OVERLAY_HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [heartbeatChannelId, targetTournamentId]);

  const orientationContextLabel = [
    resolved.match?.matchNo,
    params.court || resolved.match?.court,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className={`fixed inset-0 w-screen h-screen overflow-hidden ${
        params.demoBg
          ? 'bg-gradient-to-br from-slate-900 via-[#132238] to-slate-950'
          : 'bg-transparent'
      }`}
    >
      {isPortraitBlocked ? (
        <OrientationLockOverlay
          width={viewport.width}
          height={viewport.height}
          contextLabel={orientationContextLabel}
        />
      ) : (
        <BroadcastScorebug
          match={resolved.match}
          autoState={resolved.autoState}
          tournament={activeTournament}
          groups={groups}
          teams={teams}
          courtLabel={params.court}
          position={params.position}
          style={params.style}
          showShooter={params.showShooter}
          nowMs={nowMs}
        />
      )}
    </div>
  );
};
