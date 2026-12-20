import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Calendar, Clock, Monitor, Play, Plus, Trophy, Users } from 'lucide-react';
import {
  getMaxPointsPerTeam,
  Group,
  isKidsTournament,
  Match,
  NavTab,
  Player,
  Team,
  Tournament,
} from '../types/tournament';
import {
  computePlayerLeaderboard,
  computeStandings,
  formatClock,
  getLiveRemainingSeconds,
} from '../lib/scoring';

interface Props {
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
  isAdmin: boolean;
  onNavigate: (tab: NavTab) => void;
  onOpenMatch: (matchId: string) => void;
  onOpenAllLiveMatches?: () => void;
  onOpenBigScreen: (matchId: string) => void;
  onCreateTournament: () => void;
  onSeedOfficial: () => Promise<void>;
  seeding: boolean;
}

/**
 * Isolated ticking clock so 500ms live timer updates never trigger
 * recomputation of standings, leaderboards, or overview cards.
 */
const LiveMatchClock: React.FC<{ match: Match }> = React.memo(({ match }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!match.timerRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [match.timerRunning]);

  return (
    <div className="flex items-center gap-2 text-[#4B5867]">
      <Clock className="w-4 h-4 text-[#C96A3B]" />
      <span className="font-mono text-xl font-bold text-[#22364D] tabular-nums">
        {formatClock(getLiveRemainingSeconds(match, nowMs))}
      </span>
      <span className="text-xs text-[#64707E]">
        {match.timerRunning ? 'Running' : 'Stopped'}
      </span>
    </div>
  );
});
LiveMatchClock.displayName = 'LiveMatchClock';

export const OverviewPage: React.FC<Props> = ({
  tournament,
  groups,
  teams,
  players,
  matches,
  isAdmin,
  onNavigate,
  onOpenMatch,
  onOpenAllLiveMatches,
  onOpenBigScreen,
  onCreateTournament,
  onSeedOfficial,
  seeding,
}) => {
  const [selectedLiveIdx, setSelectedLiveIdx] = useState(0);

  const liveMatches = useMemo(
    () => matches.filter((m) => m.status === 'live' || m.status === 'tiebreak'),
    [matches]
  );
  const completedMatches = useMemo(
    () => matches.filter((m) => m.status === 'completed'),
    [matches]
  );
  const scheduledMatches = useMemo(
    () => matches.filter((m) => m.status === 'scheduled'),
    [matches]
  );

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const leaderboard = useMemo(
    () =>
      tournament
        ? computePlayerLeaderboard(players, teams, matches, tournament).slice(0, 5)
        : [],
    [players, teams, matches, tournament]
  );

  const highestTeamScore = useMemo(
    () =>
      completedMatches.reduce(
        (max, m) => Math.max(max, m.team1TotalScore, m.team2TotalScore),
        0
      ),
    [completedMatches]
  );

  // Build prioritized 5-match preview: Live first -> next 1-2 scheduled -> 1-2 recent finished
  const schedulePreviewMatches = useMemo(() => {
    const MAX_ITEMS = 5;
    const live = liveMatches.slice(0, MAX_ITEMS);
    const remaining = MAX_ITEMS - live.length;
    if (remaining <= 0) return live;

    const recentCompleted = [...completedMatches].sort((a, b) => {
      const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
      const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
      if (tA !== tB) return tB - tA;
      return b.matchNo.localeCompare(a.matchNo);
    });

    const schedTarget = Math.min(scheduledMatches.length, Math.min(2, Math.ceil(remaining / 2)));
    const compTarget = Math.min(recentCompleted.length, Math.min(2, remaining - schedTarget));

    const pickedSched = scheduledMatches.slice(0, schedTarget);
    const pickedComp = recentCompleted.slice(0, compTarget);

    let leftover = remaining - pickedSched.length - pickedComp.length;
    if (leftover > 0 && scheduledMatches.length > pickedSched.length) {
      const extraSched = scheduledMatches.slice(pickedSched.length, pickedSched.length + leftover);
      pickedSched.push(...extraSched);
      leftover -= extraSched.length;
    }
    if (leftover > 0 && recentCompleted.length > pickedComp.length) {
      const extraComp = recentCompleted.slice(pickedComp.length, pickedComp.length + leftover);
      pickedComp.push(...extraComp);
      leftover -= extraComp.length;
    }

    return [...live, ...pickedSched, ...pickedComp];
  }, [liveMatches, completedMatches, scheduledMatches]);

  // Build standings preview for first 2 groups (or all teams if no groups)
  const previewGroups = useMemo(() => {
    if (!tournament) return [];
    if (groups.length > 0) {
      return groups.slice(0, 2).map((g) => ({
        id: g.id,
        name: g.name,
        rows: computeStandings(
          teams.filter((t) => t.groupId === g.id),
          matches.filter((m) => m.groupId === g.id),
          tournament
        ),
      }));
    }
    return [
      {
        id: 'all',
        name: 'Table',
        rows: computeStandings(teams, matches, tournament),
      },
    ];
  }, [groups, teams, matches, tournament]);

  if (!tournament) {
    return (
      <div className="bg-white border border-[#E5E2D9] rounded-2xl p-10 text-center max-w-2xl mx-auto my-8">
        <img
          src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
          alt="7PD Sports Committee Logo"
          referrerPolicy="no-referrer"
          className="w-24 h-24 rounded-full mx-auto mb-5 object-cover border border-[#E5E2D9]"
        />
        <h2 className="text-3xl font-bold text-[#22364D] tracking-tight mb-2">
          7 PD Carnival 2026 — Basketball Shooting Challenge
        </h2>
        <p className="text-sm text-[#5A6775] max-w-md mx-auto mb-7 leading-relaxed">
          No tournament is in Firebase Firestore yet. Sign in with your Admin Google account to load all 3 official 7 PD Carnival 2026 Swiss events (Men&apos;s, Women&apos;s &amp; Kid&apos;s — 29 teams &amp; 162 players) in one click.
        </p>
        {isAdmin ? (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onSeedOfficial}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              {seeding
                ? 'Loading Carnival 2026 Events into Firebase...'
                : "Load Carnival 2026 (Men's, Women's & Kid's)"}
            </button>
            <button
              type="button"
              onClick={onCreateTournament}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Blank Tournament
            </button>
          </div>
        ) : (
          <p className="text-xs text-[#64707E]">
            Spectator View · Waiting for tournament admin to publish fixtures and standings.
          </p>
        )}
      </div>
    );
  }

  const isKids = isKidsTournament(tournament);
  const maxTeamPoints = getMaxPointsPerTeam(tournament);
  const featuredLive = liveMatches[selectedLiveIdx] || liveMatches[0] || null;

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Soft Pastel Hero Banner / Live Broadcast Strip */}
      <section className="bg-[#EDF3F9] text-[#22364D] rounded-2xl overflow-hidden border border-[#D5E2F0]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#546B84] mb-2.5">
                <span className="font-semibold text-[#2D4561]">7PD Sports Committee</span>
                <span aria-hidden="true">·</span>
                <span>{tournament.edition}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{tournament.venue}</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight text-balance text-[#1F344D]">
                {tournament.name}
              </h1>
              <p className="text-xs sm:text-sm text-[#4C6076] mt-2.5 sm:mt-3 max-w-xl leading-relaxed">
                {tournament.format === 'swiss' ? 'Swiss-system shooting challenge' : 'Round-robin shooting challenge'} · 5 players per team · 10 shots per player · {Math.round(tournament.halfDurationSeconds / 60)}:00 running clock per half · Sudden-death tie-breaker.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 mt-5 sm:mt-6 pt-4 sm:pt-6 border-t border-[#D5E2F0]">
              <button
                type="button"
                onClick={() =>
                  liveMatches.length >= 2 && onOpenAllLiveMatches
                    ? onOpenAllLiveMatches()
                    : featuredLive
                    ? onOpenMatch(featuredLive.id)
                    : onNavigate('fixtures')
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                {liveMatches.length >= 2
                  ? `Open All ${liveMatches.length} Live Courts`
                  : featuredLive
                  ? 'Open Live Scoresheet'
                  : 'View Match Fixtures'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rules')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white/85 hover:bg-white text-[#2D4561] border border-[#CBD9E9] text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                Watch Rules Walkthrough
              </button>
            </div>
          </div>

          {/* Right Panel: Soft Cream Live Match Broadcast Card OR Official Event Crest */}
          <div className="lg:col-span-5 bg-[#FAF7F2] p-5 sm:p-8 flex flex-col justify-center border-t lg:border-t-0 lg:border-l border-[#D5E2F0]">
            {featuredLive ? (
              <div>
                {liveMatches.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2.5 mb-2.5 border-b border-[#E7E1D6]">
                    {liveMatches.map((lm, idx) => {
                      const active = lm.id === featuredLive.id;
                      return (
                        <button
                          key={lm.id}
                          type="button"
                          onClick={() => setSelectedLiveIdx(idx)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-[#C96A3B] text-white'
                              : 'bg-[#F1ECE3] text-[#4C5C6C] hover:bg-[#E7E0D4]'
                          }`}
                        >
                          {lm.matchNo} · {lm.team1TotalScore}:{lm.team2TotalScore}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="flex items-center justify-between text-xs text-[#64707E] mb-4">
                  <span className="font-semibold text-[#A85932]">
                    {featuredLive.status === 'tiebreak'
                      ? 'SUDDEN-DEATH TIE-BREAK'
                      : `LIVE · ${featuredLive.activeHalf === 1 ? '1ST HALF' : '2ND HALF'}`}
                  </span>
                  <span className="font-mono tabular-nums">
                    {featuredLive.matchNo} · {featuredLive.court}
                  </span>
                </div>

                <div className="grid grid-cols-3 items-center gap-2 my-3 sm:my-4">
                  <div className="text-left min-w-0">
                    <div className="text-[11px] text-[#7A848E] truncate">1st Half</div>
                    <div className="font-display text-lg sm:text-2xl font-bold text-[#22364D] truncate">
                      {teamById.get(featuredLive.team1Id)?.name || 'Team 1'}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="font-mono text-2xl sm:text-3xl font-bold text-[#22364D] tabular-nums tracking-tight">
                      {featuredLive.team1TotalScore} - {featuredLive.team2TotalScore}
                    </div>
                  </div>
                  <div className="text-right min-w-0">
                    <div className="text-[11px] text-[#7A848E] truncate">2nd Half</div>
                    <div className="font-display text-lg sm:text-2xl font-bold text-[#22364D] truncate">
                      {teamById.get(featuredLive.team2Id)?.name || 'Team 2'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 mt-4 border-t border-[#E7E1D6]">
                  <LiveMatchClock match={featuredLive} />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenBigScreen(featuredLive.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EDF3F9] border border-[#D5E2F0] text-xs font-semibold text-[#2D4561] whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <Monitor className="w-3.5 h-3.5 text-[#C96A3B]" />
                      Big Screen
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMatch(featuredLive.id)}
                      className="text-xs font-semibold text-[#A85932] hover:text-[#8E4724] whitespace-nowrap cursor-pointer"
                    >
                      Live Sheet →
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-5">
                <img
                  src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
                  alt="7PD Sports Committee Official Logo"
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-full object-cover border-2 border-[#E2DACB] shrink-0 bg-white"
                />
                <div>
                  <div className="text-xs text-[#A85932] font-semibold mb-1">
                    {tournament.startDate} to {tournament.endDate}
                  </div>
                  <div className="font-display text-2xl font-bold text-[#22364D]">
                    Unite. Play. Thrive.
                  </div>
                  <p className="text-xs text-[#5E6B78] mt-1 leading-relaxed">
                    {scheduledMatches.length > 0
                      ? `${scheduledMatches.length} upcoming fixture${scheduledMatches.length === 1 ? '' : 's'} ready for court-side tip-off.`
                      : 'All scheduled matches complete. Review final group tables below.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4-Column Soft Pastel KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E2D9] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[#64707E] mb-2">
            <span>Teams & Groups</span>
            <span className="p-1.5 rounded-lg bg-[#EDF3F9] text-[#2D4561]">
              <Users className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-[#22364D] tabular-nums">
            {teams.length}
          </div>
          <div className="text-xs text-[#64707E] mt-1">
            {groups.length} group{groups.length === 1 ? '' : 's'} · {players.length} registered players
          </div>
        </div>

        <div className="bg-white border border-[#E5E2D9] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[#64707E] mb-2">
            <span>Match Progress</span>
            <span className="p-1.5 rounded-lg bg-[#FBF1E8] text-[#A85932]">
              <Calendar className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-[#22364D] tabular-nums">
            {completedMatches.length} / {matches.length}
          </div>
          <div className="text-xs text-[#64707E] mt-1">
            {liveMatches.length} live · {scheduledMatches.length} scheduled
          </div>
        </div>

        <div className="bg-white border border-[#E5E2D9] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[#64707E] mb-2">
            <span>Highest Team Score</span>
            <span className="p-1.5 rounded-lg bg-[#EAF3EE] text-[#2E624A]">
              <Trophy className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-[#22364D] tabular-nums">
            {highestTeamScore}{' '}
            <span className="text-sm font-normal text-[#7B8694]">/ {maxTeamPoints}</span>
          </div>
          <div className="text-xs text-[#64707E] mt-1">
            Max regulation score {maxTeamPoints} pts
          </div>
        </div>

        <div className="bg-white border border-[#E5E2D9] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[#64707E] mb-2">
            <span>Clock Regulation</span>
            <span className="p-1.5 rounded-lg bg-[#F2EFFA] text-[#4F4278]">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-[#22364D] tabular-nums">
            {formatClock(tournament.halfDurationSeconds)}
          </div>
          <div className="text-xs text-[#64707E] mt-1">
            Running clock per half · 50 shots
          </div>
        </div>
      </section>

      {/* Main 2-Column Content: Group Standings Preview + Fixtures & Top Scorers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left 7 cols: Standings Preview */}
        <div className="lg:col-span-7 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-[#22364D] tracking-tight">
              Group Standings
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('standings')}
              className="text-xs font-semibold text-[#2D4561] hover:text-[#C96A3B] transition-colors cursor-pointer"
            >
              Full Tables & Stats →
            </button>
          </div>

          {previewGroups.map((grp) => (
            <div key={grp.id} className="bg-white border border-[#E5E2D9] rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 bg-[#F2F0EA] border-b border-[#E5E2D9] flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#22364D]">{grp.name}</h3>
                <span className="text-xs text-[#64707E] tabular-nums">
                  {grp.rows.length} teams
                </span>
              </div>
              {grp.rows.length === 0 ? (
                <div className="p-6 text-sm text-[#64707E] text-center">
                  No teams assigned to this group yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#ECEAE2] bg-[#FAF9F5] text-xs text-[#64707E]">
                        <th className="text-left font-semibold py-2.5 px-2.5 sm:px-4">#</th>
                        <th className="text-left font-semibold py-2.5 px-2 sm:px-4">Team</th>
                        <th className="text-right font-semibold py-2.5 px-2 sm:px-3">P</th>
                        <th className="text-right font-semibold py-2.5 px-2 sm:px-3">W</th>
                        <th className="text-right font-semibold py-2.5 px-2 sm:px-3">L</th>
                        <th className="hidden sm:table-cell text-right font-semibold py-2.5 px-3">PF</th>
                        <th className="text-right font-semibold py-2.5 px-2 sm:px-3">+/-</th>
                        <th className="text-right font-semibold py-2.5 px-2.5 sm:px-4">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1EFE9]">
                      {grp.rows.map((row, idx) => (
                        <tr key={row.team.id} className="hover:bg-[#FAF9F5] transition-colors">
                          <td className="py-2.5 px-2.5 sm:px-4 font-mono text-xs text-[#7B8694] tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-2 sm:px-4 font-semibold text-[#26303D]">
                            <span className="truncate block max-w-[140px] sm:max-w-none">
                              {row.team.name}
                              <span className="hidden sm:inline ml-2 text-xs font-mono text-[#8A95A2] font-normal">
                                {row.team.shortCode}
                              </span>
                            </span>
                          </td>
                          <td className="py-2.5 px-2 sm:px-3 text-right font-mono tabular-nums text-[#4B5867]">
                            {row.played}
                          </td>
                          <td className="py-2.5 px-2 sm:px-3 text-right font-mono tabular-nums text-[#2E624A] font-semibold">
                            {row.won}
                          </td>
                          <td className="py-2.5 px-2 sm:px-3 text-right font-mono tabular-nums text-[#64707E]">
                            {row.lost}
                          </td>
                          <td className="hidden sm:table-cell py-2.5 px-3 text-right font-mono tabular-nums text-[#4B5867]">
                            {row.pointsFor}
                          </td>
                          <td className="py-2.5 px-2 sm:px-3 text-right font-mono tabular-nums text-[#64707E]">
                            {row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff}
                          </td>
                          <td className="py-2.5 px-2.5 sm:px-4 text-right font-mono font-bold text-[#2D4561] tabular-nums">
                            {row.tournamentPoints}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Right 5 cols: Recent/Upcoming Matches + Top Scorers */}
        <div className="lg:col-span-5 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-2xl font-bold text-[#22364D] tracking-tight">
                Match Schedule & Results
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('fixtures')}
                className="text-xs font-semibold text-[#2D4561] hover:text-[#C96A3B] transition-colors cursor-pointer"
              >
                All Fixtures →
              </button>
            </div>

            <div className="bg-white border border-[#E5E2D9] rounded-2xl divide-y divide-[#ECEAE2] overflow-hidden">
              {schedulePreviewMatches.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#64707E]">
                  No fixtures uploaded yet.
                </div>
              ) : (
                schedulePreviewMatches.map((m) => {
                  const t1 = teamById.get(m.team1Id);
                  const t2 = teamById.get(m.team2Id);
                  const grp = groupById.get(m.groupId);
                  const isLive = m.status === 'live' || m.status === 'tiebreak';
                  const isCompleted = m.status === 'completed';
                  const effectiveWinnerId = isCompleted
                    ? m.winnerTeamId ||
                      (m.team1TotalScore > m.team2TotalScore
                        ? m.team1Id
                        : m.team2TotalScore > m.team1TotalScore
                        ? m.team2Id
                        : '')
                    : '';
                  const t1Won = Boolean(effectiveWinnerId && effectiveWinnerId === m.team1Id);
                  const t2Won = Boolean(effectiveWinnerId && effectiveWinnerId === m.team2Id);
                  const hasOutcome = isCompleted && (t1Won || t2Won);

                  const rowSurface = isLive
                    ? 'bg-[#FBF1E8]/75 hover:bg-[#F7E8DA]'
                    : isCompleted
                    ? 'bg-[#F3F8F5] hover:bg-[#EAF3EE]'
                    : 'bg-white hover:bg-[#FAF9F5]';

                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onOpenMatch(m.id)}
                      className={`w-full text-left px-4 sm:px-5 py-3.5 transition-colors cursor-pointer block ${rowSurface}`}
                    >
                      <div className="flex items-center justify-between text-xs text-[#64707E] mb-2">
                        <span className="truncate">
                          {m.matchNo}
                          {grp ? ` · ${grp.name}` : ''}
                          {' · '}
                          {m.court}
                        </span>
                        <span
                          className={`font-semibold shrink-0 ml-2 ${
                            isLive
                              ? 'text-[#A85932]'
                              : isCompleted
                              ? 'text-[#2E624A]'
                              : 'text-[#64707E]'
                          }`}
                        >
                          {m.status === 'live'
                            ? 'LIVE'
                            : m.status === 'tiebreak'
                            ? 'TIE-BREAK'
                            : isCompleted
                            ? 'FINAL'
                            : m.scheduledAt}
                        </span>
                      </div>

                      {hasOutcome ? (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-xs sm:text-sm px-2 py-0.5 rounded-md truncate ${
                                t1Won
                                  ? 'bg-[#E2EFE8] text-[#24533E] font-semibold'
                                  : 'bg-[#EFEEE9] text-[#7A848E] font-medium'
                              }`}
                            >
                              {t1?.name || 'Team 1'}
                            </span>
                            <span className="text-[11px] text-[#8E98A3] shrink-0">vs</span>
                            <span
                              className={`text-xs sm:text-sm px-2 py-0.5 rounded-md truncate ${
                                t2Won
                                  ? 'bg-[#E2EFE8] text-[#24533E] font-semibold'
                                  : 'bg-[#EFEEE9] text-[#7A848E] font-medium'
                              }`}
                            >
                              {t2?.name || 'Team 2'}
                            </span>
                          </div>
                          <span className="font-mono text-sm tabular-nums shrink-0 flex items-center gap-1">
                            <span
                              className={
                                t1Won ? 'text-[#24533E] font-bold' : 'text-[#8D969E] font-medium'
                              }
                            >
                              {m.team1TotalScore}
                            </span>
                            <span className="text-[#C8C4BA]">-</span>
                            <span
                              className={
                                t2Won ? 'text-[#24533E] font-bold' : 'text-[#8D969E] font-medium'
                              }
                            >
                              {m.team2TotalScore}
                            </span>
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-semibold text-sm truncate ${
                              isLive ? 'text-[#3D2E25]' : 'text-[#26303D]'
                            }`}
                          >
                            {t1?.name || 'Team 1'} vs {t2?.name || 'Team 2'}
                          </span>
                          <span
                            className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                              isLive ? 'text-[#A85932]' : 'text-[#26303D]'
                            }`}
                          >
                            {m.status === 'scheduled'
                              ? '—'
                              : `${m.team1TotalScore} - ${m.team2TotalScore}`}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-[#22364D] tracking-tight mb-4">
              Top Shooters
            </h2>
            <div className="bg-white border border-[#E5E2D9] rounded-2xl divide-y divide-[#F1EFE9]">
              {leaderboard.length === 0 || leaderboard.every((p) => p.points === 0) ? (
                <div className="p-6 text-center text-sm text-[#64707E]">
                  Player scoring leaders will appear once live matches begin.
                </div>
              ) : (
                leaderboard
                  .filter((p) => p.points > 0)
                  .map((p, idx) => (
                    <div
                      key={p.playerId}
                      className="px-5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#26303D] truncate">
                          {idx + 1}. {p.playerName}
                        </div>
                        <div className="text-xs text-[#64707E]">
                          {p.teamName} · {p.shotsMade}/{p.attempts} ({p.accuracyPct}%) ·{' '}
                          {isKids ? `${p.twoPointersMade} 2PT` : `${p.threePointersMade} 3PT`}
                        </div>
                      </div>
                      <div className="font-mono text-base font-bold text-[#2D4561] tabular-nums shrink-0">
                        {p.points} pts
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
