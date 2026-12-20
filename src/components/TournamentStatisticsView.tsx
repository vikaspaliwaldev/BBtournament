import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  ExternalLink,
  Flame,
  RefreshCw,
  Search,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { Match, Player, Team, Tournament } from '../types/tournament';
import { fetchAllTournamentsStatsData } from '../lib/apiService';
import { computeCrossTournamentStats } from '../lib/tournamentStats';

interface Props {
  tournaments: Tournament[];
  activeTournament: Tournament | null;
  activeTeams: Team[];
  activePlayers: Player[];
  activeMatches: Match[];
  onOpenMatch?: (matchId: string) => void;
}

type TeamSortKey = 'shootingPct' | 'totalPoints' | 'avgPointsPerMatch';
type HighScoreBoardTab = 'teamMatch' | 'playerMatch' | 'playerTotal';

export const TournamentStatisticsView: React.FC<Props> = ({
  tournaments,
  activeTournament,
  activeTeams,
  activePlayers,
  activeMatches,
  onOpenMatch,
}) => {
  const [fetchedData, setFetchedData] = useState<{
    teams: Team[];
    players: Player[];
    matches: Match[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>('');

  const [scopeTournamentId, setScopeTournamentId] = useState<string>('all');
  const [teamSearch, setTeamSearch] = useState('');
  const [teamSortBy, setTeamSortBy] = useState<TeamSortKey>('shootingPct');
  const [highScoreTab, setHighScoreTab] = useState<HighScoreBoardTab>('teamMatch');
  const [highScoreSearch, setHighScoreSearch] = useState('');

  const loadAllStats = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAllTournamentsStatsData();
      setFetchedData(data);
      setLastUpdatedAt(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load cross-tournament statistics from Firebase.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllStats();
  }, [loadAllStats]);

  // Merge real-time active tournament data over the fetched cross-tournament snapshot
  // so live scoring updates appear immediately without extra Firestore reads.
  const mergedDataset = useMemo(() => {
    const activeId = activeTournament?.id || '';
    if (!fetchedData) {
      return {
        teams: activeTeams,
        players: activePlayers,
        matches: activeMatches,
      };
    }
    if (!activeId) return fetchedData;

    return {
      teams: [
        ...fetchedData.teams.filter((t) => t.tournamentId !== activeId),
        ...activeTeams,
      ],
      players: [
        ...fetchedData.players.filter((p) => p.tournamentId !== activeId),
        ...activePlayers,
      ],
      matches: [
        ...fetchedData.matches.filter((m) => m.tournamentId !== activeId),
        ...activeMatches,
      ],
    };
  }, [fetchedData, activeTournament?.id, activeTeams, activePlayers, activeMatches]);

  // Full cross-tournament statistics (always computed across all tournaments)
  const allStats = useMemo(
    () =>
      computeCrossTournamentStats({
        tournaments,
        teams: mergedDataset.teams,
        players: mergedDataset.players,
        matches: mergedDataset.matches,
      }),
    [tournaments, mergedDataset]
  );

  // Scoped statistics for KPI summary + Team Shooting % table when user filters by a single event
  const scopedStats = useMemo(() => {
    if (scopeTournamentId === 'all') return allStats;
    const filteredTournaments = tournaments.filter((t) => t.id === scopeTournamentId);
    return computeCrossTournamentStats({
      tournaments: filteredTournaments,
      teams: mergedDataset.teams.filter((t) => t.tournamentId === scopeTournamentId),
      players: mergedDataset.players.filter((p) => p.tournamentId === scopeTournamentId),
      matches: mergedDataset.matches.filter((m) => m.tournamentId === scopeTournamentId),
    });
  }, [scopeTournamentId, allStats, tournaments, mergedDataset]);

  const filteredTeamRows = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    const list = q
      ? scopedStats.teamShootingRows.filter(
          (r) =>
            r.teamName.toLowerCase().includes(q) ||
            r.teamCode.toLowerCase().includes(q) ||
            r.tournamentName.toLowerCase().includes(q)
        )
      : scopedStats.teamShootingRows;

    return [...list].sort((a, b) => {
      // Teams with recorded shots always rank above teams with 0 attempts when sorting by shooting %
      if (teamSortBy === 'shootingPct') {
        const aHas = a.shotsAttempted > 0 ? 1 : 0;
        const bHas = b.shotsAttempted > 0 ? 1 : 0;
        if (bHas !== aHas) return bHas - aHas;
        if (b.shootingPct !== a.shootingPct) return b.shootingPct - a.shootingPct;
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        return a.teamName.localeCompare(b.teamName);
      }
      if (teamSortBy === 'avgPointsPerMatch') {
        if (b.avgPointsPerMatch !== a.avgPointsPerMatch) {
          return b.avgPointsPerMatch - a.avgPointsPerMatch;
        }
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        return b.shootingPct - a.shootingPct;
      }
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.shootingPct !== a.shootingPct) return b.shootingPct - a.shootingPct;
      return a.teamName.localeCompare(b.teamName);
    });
  }, [scopedStats.teamShootingRows, teamSearch, teamSortBy]);

  const filteredTeamHighScores = useMemo(() => {
    const q = highScoreSearch.trim().toLowerCase();
    const list = q
      ? allStats.teamHighScores.filter(
          (r) =>
            r.teamName.toLowerCase().includes(q) ||
            r.teamCode.toLowerCase().includes(q) ||
            r.opponentName.toLowerCase().includes(q) ||
            r.tournamentName.toLowerCase().includes(q) ||
            r.matchNo.toLowerCase().includes(q)
        )
      : allStats.teamHighScores;
    return list.slice(0, 25);
  }, [allStats.teamHighScores, highScoreSearch]);

  const filteredPlayerMatchHighs = useMemo(() => {
    const q = highScoreSearch.trim().toLowerCase();
    const list = q
      ? allStats.playerSingleMatchHighs.filter(
          (r) =>
            r.playerName.toLowerCase().includes(q) ||
            r.teamName.toLowerCase().includes(q) ||
            r.teamCode.toLowerCase().includes(q) ||
            r.tournamentName.toLowerCase().includes(q) ||
            r.matchNo.toLowerCase().includes(q)
        )
      : allStats.playerSingleMatchHighs;
    return list.slice(0, 25);
  }, [allStats.playerSingleMatchHighs, highScoreSearch]);

  const filteredPlayerTotalHighs = useMemo(() => {
    const q = highScoreSearch.trim().toLowerCase();
    const list = q
      ? allStats.playerCumulativeHighs.filter(
          (r) =>
            r.playerName.toLowerCase().includes(q) ||
            r.teamName.toLowerCase().includes(q) ||
            r.teamCode.toLowerCase().includes(q) ||
            r.tournamentName.toLowerCase().includes(q)
        )
      : allStats.playerCumulativeHighs;
    return list.slice(0, 25);
  }, [allStats.playerCumulativeHighs, highScoreSearch]);

  const topTeamHigh = scopedStats.teamHighScores[0] || null;
  const topPlayerHigh = scopedStats.playerSingleMatchHighs[0] || null;
  const maxTrnPoints = useMemo(
    () => Math.max(1, ...allStats.tournamentsBreakdown.map((t) => t.totalPointsScored)),
    [allStats.tournamentsBreakdown]
  );

  return (
    <div className="space-y-8 print:space-y-5">
      {/* Scope & Refresh Control Strip */}
      <div className="no-print bg-white border border-[#E5E2D9] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22364D]">
            <BarChart3 className="w-4 h-4 text-[#C96A3B]" />
            <span>Stats Scope:</span>
          </div>
          <select
            aria-label="Filter statistics by tournament"
            value={scopeTournamentId}
            onChange={(e) => setScopeTournamentId(e.target.value)}
            className="text-xs font-semibold text-[#22364D] bg-[#FAF9F5] border border-[#DFDDD4] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#2D4561]"
          >
            <option value="all">All Tournaments ({tournaments.length})</option>
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.edition})
              </option>
            ))}
          </select>
          {scopeTournamentId !== 'all' && (
            <span className="text-[11px] text-[#64707E]">
              High-Score Leaderboard below always includes all {tournaments.length} tournaments.
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          {lastUpdatedAt && (
            <span className="text-[11px] font-mono text-[#7A8694]">
              Synced {lastUpdatedAt}
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadAllStats()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#DFDDD4] bg-white hover:bg-[#F2F0EA] text-[#26303D] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Refreshing...' : 'Refresh Stats'}
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print px-4 py-3 bg-[#FAEDEE] border border-[#EACCD0] rounded-xl text-xs text-[#8E3C45] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ==================== SECTION 1: TOTAL POINTS & KEY METRICS ==================== */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-2 print-avoid-break">
        {/* Total Points Scored */}
        <div className="bg-[#EDF3F9] text-[#22364D] rounded-xl p-5 flex flex-col justify-between border border-[#D5E2F0] print:bg-slate-50 print:text-slate-950 print:border print:border-slate-400 print:p-3">
          <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-[#2D4561] print:text-slate-700">
            <span>Total Points Scored</span>
            <Flame className="w-4 h-4 text-[#C96A3B] print:text-slate-800" />
          </div>
          <div className="mt-3">
            <div className="font-mono text-3xl sm:text-4xl font-bold tabular-nums tracking-tight text-[#22364D]">
              {scopedStats.totalPointsScored.toLocaleString()}
            </div>
            <div className="text-xs text-[#4B5868] mt-1 font-mono tabular-nums print:text-slate-600">
              {scopedStats.totalMatchesPlayed}{' '}
              {scopedStats.totalMatchesPlayed === 1 ? 'match' : 'matches'} played · Avg{' '}
              {scopedStats.avgPointsPerMatch} pts/match
            </div>
          </div>
        </div>

        {/* Average Team Shooting % */}
        <div className="bg-[#EAF3EE]/70 rounded-xl p-5 flex flex-col justify-between border border-[#CCE0D4] print:bg-white print:border-slate-400 print:p-3">
          <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-[#2E624A]">
            <span>Avg Team Shooting %</span>
            <Target className="w-4 h-4 text-[#3B7A5E]" />
          </div>
          <div className="mt-3">
            <div className="font-mono text-3xl sm:text-4xl font-bold text-[#22364D] tabular-nums tracking-tight">
              {scopedStats.avgTeamShootingPct}%
            </div>
            <div className="text-xs text-[#4B5868] mt-1 font-mono tabular-nums">
              {scopedStats.totalShotsMade.toLocaleString()}/
              {scopedStats.totalShotsAttempted.toLocaleString()} shots made (
              {scopedStats.overallShootingPct}% overall)
            </div>
          </div>
        </div>

        {/* Highest Team Match Score */}
        <div className="bg-[#FBF1E8]/80 rounded-xl p-5 flex flex-col justify-between border border-[#EFD9C4] print:bg-white print:border-slate-400 print:p-3">
          <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-[#A85932]">
            <span>Top Team Score</span>
            <Trophy className="w-4 h-4 text-[#C96A3B]" />
          </div>
          {topTeamHigh ? (
            <div className="mt-3">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-3xl sm:text-4xl font-bold text-[#22364D] tabular-nums">
                  {topTeamHigh.totalScore}
                </span>
                <span className="font-mono text-xs text-[#64707E]">
                  / {topTeamHigh.maxTeamPoints}
                </span>
              </div>
              <div className="text-xs font-semibold text-[#26303D] truncate mt-1">
                {topTeamHigh.teamName}{' '}
                <span className="font-mono font-normal text-[#64707E]">
                  ({topTeamHigh.shootingPct}%)
                </span>
              </div>
              <div className="text-[11px] text-[#64707E] truncate">
                {topTeamHigh.tournamentName} · {topTeamHigh.matchNo}
              </div>
            </div>
          ) : (
            <div className="mt-3 text-xs text-[#64707E]">
              Highest team score will appear once live matches are scored.
            </div>
          )}
        </div>

        {/* Highest Player Single-Match Score */}
        <div className="bg-[#F2EFFA]/75 rounded-xl p-5 flex flex-col justify-between border border-[#DDD6F0] print:bg-white print:border-slate-400 print:p-3">
          <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-[#4F4278]">
            <span>Top Player Half</span>
            <Award className="w-4 h-4 text-[#6D5B9E]" />
          </div>
          {topPlayerHigh ? (
            <div className="mt-3">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-3xl sm:text-4xl font-bold text-[#22364D] tabular-nums">
                  {topPlayerHigh.points}
                </span>
                <span className="font-mono text-xs text-[#64707E]">
                  / {topPlayerHigh.maxPlayerPoints} pts
                </span>
              </div>
              <div className="text-xs font-semibold text-[#26303D] truncate mt-1">
                {topPlayerHigh.playerName}{' '}
                <span className="font-mono font-normal text-[#64707E]">
                  ({topPlayerHigh.teamCode})
                </span>
              </div>
              <div className="text-[11px] text-[#64707E] truncate">
                {topPlayerHigh.tournamentName} · {topPlayerHigh.shotsMade}/{topPlayerHigh.attempts} made
              </div>
            </div>
          ) : (
            <div className="mt-3 text-xs text-[#64707E]">
              Top individual shooting round will appear once matches are scored.
            </div>
          )}
        </div>
      </section>

      {/* ==================== SECTION 1B: POINTS & SHOOTING BY TOURNAMENT ==================== */}
      {allStats.tournamentsBreakdown.length > 0 && (
        <section className="print-section bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] flex flex-wrap items-center justify-between gap-2 print:bg-slate-100 print:text-slate-950 print:border-b print:border-slate-400">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#C96A3B] print:text-slate-900" />
              <h2 className="text-base sm:text-lg font-bold tracking-tight">
                Points & Shooting Breakdown Across All Tournaments
              </h2>
            </div>
            <span className="font-mono text-xs text-[#4B5868] print:text-slate-600 tabular-nums">
              {allStats.totalTournaments}{' '}
              {allStats.totalTournaments === 1 ? 'Event' : 'Events'} ·{' '}
              {allStats.totalPointsScored.toLocaleString()} Total Pts
            </span>
          </div>

          <div className="overflow-x-auto print-overflow-visible">
            <table className="print-report-table w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E5E2D9] bg-[#FAF9F5] text-xs text-[#4B5868]">
                  <th className="text-left font-semibold py-2.5 px-4 sm:px-5">Tournament</th>
                  <th className="text-right font-semibold py-2.5 px-3">Teams</th>
                  <th className="text-right font-semibold py-2.5 px-3">Matches</th>
                  <th className="text-right font-semibold py-2.5 px-3">Total Pts</th>
                  <th className="hidden md:table-cell print-col text-left font-semibold py-2.5 px-3 w-40">
                    Points Share
                  </th>
                  <th className="text-right font-semibold py-2.5 px-3">Avg Pts/M</th>
                  <th className="text-right font-semibold py-2.5 px-3">Team Avg %</th>
                  <th className="hidden sm:table-cell print-col text-right font-semibold py-2.5 px-4 sm:px-5">
                    High Score
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAE2]">
                {allStats.tournamentsBreakdown.map((tr) => {
                  const pctWidth = Math.round((tr.totalPointsScored / maxTrnPoints) * 100);
                  const isSelected = scopeTournamentId === tr.tournamentId;
                  return (
                    <tr
                      key={tr.tournamentId}
                      className={`hover:bg-[#FAF9F5] transition-colors ${
                        isSelected ? 'bg-[#FBF1E8]/50' : ''
                      }`}
                    >
                      <td className="py-3 px-4 sm:px-5">
                        <div className="font-semibold text-[#26303D]">{tr.tournamentName}</div>
                        <div className="text-[11px] text-[#64707E] font-mono">
                          {tr.edition} · Max {tr.maxTeamPoints} pts/half
                          {tr.isKids ? ' (No 3PT)' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#4B5868]">
                        {tr.teamsCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#4B5868]">
                        {tr.matchesPlayed}
                        <span className="text-[#8A94A0]">/{tr.matchesScheduled}</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#22364D] tabular-nums">
                        {tr.totalPointsScored.toLocaleString()}
                      </td>
                      <td className="hidden md:table-cell print-col py-3 px-3">
                        <div className="w-full bg-[#ECEAE2] rounded-full h-2 overflow-hidden">
                          <div
                            className="bg-[#D98A5B] h-full rounded-full transition-all"
                            style={{ width: `${tr.totalPointsScored > 0 ? Math.max(4, pctWidth) : 0}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#4B5868]">
                        {tr.avgPointsPerMatch}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-[#2E624A] tabular-nums">
                        {tr.avgTeamShootingPct}%
                      </td>
                      <td className="hidden sm:table-cell print-col py-3 px-4 sm:px-5 text-right font-mono tabular-nums">
                        {tr.highestTeamScore > 0 ? (
                          <div>
                            <span className="font-bold text-[#22364D]">{tr.highestTeamScore}</span>
                            <span className="text-[11px] text-[#64707E] ml-1">
                              ({tr.highestTeamName})
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#8A94A0]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ==================== SECTION 2: AVERAGE SHOOTING PERCENTAGE PER TEAM ==================== */}
      <section className="print-section bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 bg-[#FAF9F5] border-b border-[#E5E2D9] flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:bg-slate-100 print:px-3 print:py-2 print:border-b print:border-slate-400">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#2D4561] print:hidden" />
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#22364D] print:text-sm print:uppercase">
                Average Shooting Percentage per Team
              </h2>
              <p className="text-xs text-[#64707E]">
                Shooting accuracy, total points scored, and average points per match across{' '}
                {scopeTournamentId === 'all' ? 'all tournaments' : 'the selected tournament'}
              </p>
            </div>
          </div>

          <div className="no-print flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-[#7B8694] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="Search team or event..."
                className="pl-8 pr-3 py-2 text-xs bg-white border border-[#DCD8CD] rounded-lg w-full sm:w-48 focus:outline-none focus:border-[#7B9BC2]"
              />
            </div>

            <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#F2F0EA] rounded-lg">
              {(
                [
                  ['shootingPct', 'Shooting %'],
                  ['totalPoints', 'Total Pts'],
                  ['avgPointsPerMatch', 'Avg Pts/M'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTeamSortBy(key)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    teamSortBy === key ? 'bg-white text-[#22364D] shadow-xs' : 'text-[#586573]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredTeamRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64707E]">
            No teams match your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto print-overflow-visible">
            <table className="print-report-table w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E5E2D9] bg-[#FAF9F5] text-xs text-[#4B5868]">
                  <th className="text-left font-semibold py-2.5 px-3 sm:px-5 w-9 sm:w-12">#</th>
                  <th className="text-left font-semibold py-2.5 px-2 sm:px-4">Team</th>
                  {scopeTournamentId === 'all' && (
                    <th className="hidden md:table-cell print-col text-left font-semibold py-2.5 px-3">
                      Tournament
                    </th>
                  )}
                  <th className="text-right font-semibold py-2.5 px-2 sm:px-3">Matches</th>
                  <th className="text-right font-semibold py-2.5 px-2 sm:px-3">Total Pts</th>
                  <th className="hidden sm:table-cell print-col text-right font-semibold py-2.5 px-3">
                    Avg Pts/M
                  </th>
                  <th className="hidden lg:table-cell print-col text-right font-semibold py-2.5 px-3">
                    Best Match
                  </th>
                  <th className="hidden sm:table-cell print-col text-right font-semibold py-2.5 px-3">
                    Made/Att
                  </th>
                  <th className="text-right font-semibold py-2.5 px-3 sm:px-5 min-w-[130px]">
                    Avg Shooting %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAE2]">
                {filteredTeamRows.map((row, idx) => (
                  <tr key={row.teamId} className="hover:bg-[#FAF9F5] transition-colors">
                    <td className="py-2.5 sm:py-3 px-3 sm:px-5 font-mono text-xs font-bold text-[#64707E] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 sm:py-3 px-2 sm:px-4">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: row.accentColor }}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#26303D] truncate max-w-[150px] sm:max-w-none">
                            {row.teamName}{' '}
                            <span className="font-mono text-xs font-normal text-[#7B8694]">
                              ({row.teamCode})
                            </span>
                          </div>
                          {scopeTournamentId === 'all' && (
                            <div className="md:hidden text-[11px] text-[#64707E] truncate">
                              {row.tournamentName}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    {scopeTournamentId === 'all' && (
                      <td className="hidden md:table-cell print-col py-3 px-3 text-xs text-[#586573]">
                        <span className="truncate block max-w-[200px]">{row.tournamentName}</span>
                      </td>
                    )}
                    <td className="py-2.5 sm:py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#3C4B5C]">
                      {row.matchesPlayed}
                    </td>
                    <td className="py-2.5 sm:py-3 px-2 sm:px-3 text-right font-mono font-bold text-[#2D4561] tabular-nums">
                      {row.totalPoints}
                    </td>
                    <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#3C4B5C]">
                      {row.matchesPlayed > 0 ? row.avgPointsPerMatch : '—'}
                    </td>
                    <td className="hidden lg:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#586573]">
                      {row.highestMatchScore > 0 ? `${row.highestMatchScore}/${row.maxTeamPoints}` : '—'}
                    </td>
                    <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-xs text-[#586573]">
                      {row.shotsAttempted > 0 ? `${row.shotsMade}/${row.shotsAttempted}` : '—'}
                    </td>
                    <td className="py-2.5 sm:py-3 px-3 sm:px-5">
                      {row.shotsAttempted > 0 ? (
                        <div className="flex items-center justify-end gap-2.5">
                          <div className="hidden sm:block w-20 bg-[#F2F0EA] rounded-full h-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.shootingPct >= 50
                                  ? 'bg-[#3B7A5E]'
                                  : row.shootingPct >= 35
                                  ? 'bg-[#C96A3B]'
                                  : 'bg-[#9AA5B2]'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(4, row.shootingPct))}%` }}
                            />
                          </div>
                          <span className="font-mono font-bold text-[#26303D] tabular-nums w-12 text-right">
                            {row.shootingPct}%
                          </span>
                        </div>
                      ) : (
                        <div className="text-right font-mono text-[#7B8694]">—</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ==================== SECTION 3: HIGH-SCORE LEADERBOARD ACROSS ALL TOURNAMENTS ==================== */}
      <section className="print-section bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:bg-slate-100 print:text-slate-950 print:px-3 print:py-2 print:border-b print:border-slate-400">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#C96A3B] shrink-0 print:text-slate-900" />
            <div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight print:text-sm print:uppercase">
                High-Score Leaderboard Across All Tournaments
              </h2>
              <p className="text-xs text-[#4B5868] print:text-slate-600">
                Top single-match team scores and highest-scoring players across every event
              </p>
            </div>
          </div>

          <div className="no-print flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7A8694] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={highScoreSearch}
                onChange={(e) => setHighScoreSearch(e.target.value)}
                placeholder="Search team, player, event..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D5E2F0] text-[#26303D] placeholder:text-[#8A94A0] rounded-lg w-full sm:w-48 focus:outline-none focus:border-[#2D4561]"
              />
            </div>

            <div className="inline-flex p-1 bg-[#DDE7F2] rounded-lg">
              {(
                [
                  ['teamMatch', 'Team Highs'],
                  ['playerMatch', 'Player (1 Match)'],
                  ['playerTotal', 'Player (Total)'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setHighScoreTab(tabKey)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    highScoreTab === tabKey
                      ? 'bg-white text-[#22364D] shadow-xs'
                      : 'text-[#4B5868] hover:text-[#22364D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sub-table A: Top Team Single-Match High Scores */}
        {highScoreTab === 'teamMatch' && (
          filteredTeamHighScores.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64707E]">
              No team match scores recorded yet across tournaments.
            </div>
          ) : (
            <div className="overflow-x-auto print-overflow-visible">
              <table className="print-report-table w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E5E2D9] bg-[#FAF9F5] text-xs text-[#4B5868]">
                    <th className="text-left font-semibold py-2.5 px-3 sm:px-5 w-10">#</th>
                    <th className="text-left font-semibold py-2.5 px-2 sm:px-4">Team</th>
                    <th className="text-left font-semibold py-2.5 px-2 sm:px-3">Tournament</th>
                    <th className="hidden sm:table-cell print-col text-left font-semibold py-2.5 px-3">
                      Match / Opponent
                    </th>
                    <th className="hidden md:table-cell print-col text-right font-semibold py-2.5 px-3">
                      Made/Att
                    </th>
                    <th className="text-right font-semibold py-2.5 px-2 sm:px-3">Shoot %</th>
                    <th className="text-right font-semibold py-2.5 px-3 sm:px-5">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE2]">
                  {filteredTeamHighScores.map((entry, idx) => {
                    const rank = idx + 1;
                    const canOpen = Boolean(
                      onOpenMatch && activeTournament && entry.tournamentId === activeTournament.id
                    );
                    return (
                      <tr
                        key={entry.key}
                        className={`hover:bg-[#FAF9F5] transition-colors ${
                          rank <= 3 ? 'bg-[#FBF1E8]/55' : ''
                        }`}
                      >
                        <td className="py-3 px-3 sm:px-5 font-mono text-xs font-bold tabular-nums">
                          <span
                            className={
                              rank === 1
                                ? 'text-[#C96A3B]'
                                : rank <= 3
                                ? 'text-[#2D4561]'
                                : 'text-[#64707E]'
                            }
                          >
                            #{rank}
                          </span>
                        </td>
                        <td className="py-3 px-2 sm:px-4">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: entry.accentColor }}
                            />
                            <span className="font-semibold text-[#26303D] truncate max-w-[140px] sm:max-w-none">
                              {entry.teamName}
                            </span>
                            <span className="hidden sm:inline font-mono text-xs text-[#7B8694]">
                              ({entry.teamCode})
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-2 sm:px-3 text-xs text-[#586573]">
                          <span className="truncate block max-w-[140px] sm:max-w-[200px]">
                            {entry.tournamentName}
                          </span>
                        </td>
                        <td className="hidden sm:table-cell print-col py-3 px-3 text-xs text-[#586573]">
                          <div className="flex items-center gap-1.5">
                            {canOpen ? (
                              <button
                                type="button"
                                onClick={() => onOpenMatch?.(entry.matchId)}
                                className="inline-flex items-center gap-1 font-mono font-semibold text-[#2D4561] hover:text-[#C96A3B] cursor-pointer"
                              >
                                {entry.matchNo}
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : (
                              <span className="font-mono font-semibold text-[#3C4B5C]">
                                {entry.matchNo}
                              </span>
                            )}
                            <span className="text-[#7B8694]">vs</span>
                            <span className="truncate max-w-[140px]">{entry.opponentName}</span>
                            <span className="font-mono text-[#7B8694]">
                              ({entry.opponentScore})
                            </span>
                          </div>
                        </td>
                        <td className="hidden md:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-xs text-[#586573]">
                          {entry.shotsMade}/{entry.shotsAttempted}
                        </td>
                        <td className="py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#3C4B5C]">
                          {entry.shootingPct}%
                        </td>
                        <td className="py-3 px-3 sm:px-5 text-right font-mono tabular-nums">
                          <span className="font-bold text-base text-[#2D4561]">
                            {entry.totalScore}
                          </span>
                          <span className="text-[11px] text-[#7B8694] ml-1">
                            /{entry.maxTeamPoints}
                          </span>
                          {entry.extraScore > 0 && (
                            <span className="block text-[10px] text-[#7F5E1E]">
                              +{entry.extraScore} TB
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* Sub-table B: Top Individual Single-Match High Scores */}
        {highScoreTab === 'playerMatch' && (
          filteredPlayerMatchHighs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64707E]">
              No individual match scores recorded yet across tournaments.
            </div>
          ) : (
            <div className="overflow-x-auto print-overflow-visible">
              <table className="print-report-table w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E5E2D9] bg-[#FAF9F5] text-xs text-[#4B5868]">
                    <th className="text-left font-semibold py-2.5 px-3 sm:px-5 w-10">#</th>
                    <th className="text-left font-semibold py-2.5 px-2 sm:px-4">Player</th>
                    <th className="text-left font-semibold py-2.5 px-2 sm:px-3">Team</th>
                    <th className="hidden md:table-cell print-col text-left font-semibold py-2.5 px-3">
                      Tournament
                    </th>
                    <th className="hidden sm:table-cell print-col text-left font-semibold py-2.5 px-3">
                      Match
                    </th>
                    <th className="hidden sm:table-cell print-col text-right font-semibold py-2.5 px-3">
                      Made/Att
                    </th>
                    <th className="text-right font-semibold py-2.5 px-2 sm:px-3">Shoot %</th>
                    <th className="text-right font-semibold py-2.5 px-3 sm:px-5">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE2]">
                  {filteredPlayerMatchHighs.map((entry, idx) => {
                    const rank = idx + 1;
                    const canOpen = Boolean(
                      onOpenMatch && activeTournament && entry.tournamentId === activeTournament.id
                    );
                    return (
                      <tr
                        key={entry.key}
                        className={`hover:bg-[#FAF9F5] transition-colors ${
                          rank <= 3 ? 'bg-[#FBF1E8]/55' : ''
                        }`}
                      >
                        <td className="py-3 px-3 sm:px-5 font-mono text-xs font-bold tabular-nums">
                          <span className={rank === 1 ? 'text-[#C96A3B]' : 'text-[#64707E]'}>
                            #{rank}
                          </span>
                        </td>
                        <td className="py-3 px-2 sm:px-4 font-semibold text-[#26303D]">
                          <div>{entry.playerName}</div>
                          <div className="md:hidden text-[11px] font-normal text-[#64707E] truncate max-w-[140px]">
                            {entry.tournamentName}
                          </div>
                        </td>
                        <td className="py-3 px-2 sm:px-3 text-xs text-[#586573]">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-xs shrink-0"
                              style={{ backgroundColor: entry.accentColor }}
                            />
                            <span className="truncate max-w-[120px] sm:max-w-none">
                              {entry.teamName}
                            </span>
                          </div>
                        </td>
                        <td className="hidden md:table-cell print-col py-3 px-3 text-xs text-[#586573]">
                          {entry.tournamentName}
                        </td>
                        <td className="hidden sm:table-cell print-col py-3 px-3 text-xs font-mono text-[#586573]">
                          {canOpen ? (
                            <button
                              type="button"
                              onClick={() => onOpenMatch?.(entry.matchId)}
                              className="inline-flex items-center gap-1 font-semibold text-[#2D4561] hover:text-[#C96A3B] cursor-pointer"
                            >
                              {entry.matchNo} vs {entry.opponentCode}
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          ) : (
                            <span>
                              {entry.matchNo} vs {entry.opponentCode}
                            </span>
                          )}
                        </td>
                        <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-xs text-[#586573]">
                          {entry.shotsMade}/{entry.attempts}
                        </td>
                        <td className="py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#3C4B5C]">
                          {entry.shootingPct}%
                        </td>
                        <td className="py-3 px-3 sm:px-5 text-right font-mono tabular-nums">
                          <span className="font-bold text-base text-[#2D4561]">{entry.points}</span>
                          <span className="text-[11px] text-[#7B8694] ml-1">
                            /{entry.maxPlayerPoints}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* Sub-table C: Top Cumulative Scorers Across All Tournaments */}
        {highScoreTab === 'playerTotal' && (
          filteredPlayerTotalHighs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64707E]">
              No cumulative player points recorded yet across tournaments.
            </div>
          ) : (
            <div className="overflow-x-auto print-overflow-visible">
              <table className="print-report-table w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E5E2D9] bg-[#FAF9F5] text-xs text-[#4B5868]">
                    <th className="text-left font-semibold py-2.5 px-3 sm:px-5 w-10">#</th>
                    <th className="text-left font-semibold py-2.5 px-2 sm:px-4">Player</th>
                    <th className="text-left font-semibold py-2.5 px-2 sm:px-3">Team</th>
                    <th className="hidden md:table-cell print-col text-left font-semibold py-2.5 px-3">
                      Tournament
                    </th>
                    <th className="text-right font-semibold py-2.5 px-2 sm:px-3">Matches</th>
                    <th className="hidden sm:table-cell print-col text-right font-semibold py-2.5 px-3">
                      Best Half
                    </th>
                    <th className="hidden sm:table-cell print-col text-right font-semibold py-2.5 px-3">
                      Avg/M
                    </th>
                    <th className="text-right font-semibold py-2.5 px-2 sm:px-3">Shoot %</th>
                    <th className="text-right font-semibold py-2.5 px-3 sm:px-5">Total Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE2]">
                  {filteredPlayerTotalHighs.map((entry, idx) => {
                    const rank = idx + 1;
                    return (
                      <tr
                        key={entry.key}
                        className={`hover:bg-[#FAF9F5] transition-colors ${
                          rank <= 3 ? 'bg-[#FBF1E8]/55' : ''
                        }`}
                      >
                        <td className="py-3 px-3 sm:px-5 font-mono text-xs font-bold tabular-nums">
                          <span className={rank === 1 ? 'text-[#C96A3B]' : 'text-[#64707E]'}>
                            #{rank}
                          </span>
                        </td>
                        <td className="py-3 px-2 sm:px-4 font-semibold text-[#26303D]">
                          <div>{entry.playerName}</div>
                          <div className="md:hidden text-[11px] font-normal text-[#64707E] truncate max-w-[140px]">
                            {entry.tournamentName}
                          </div>
                        </td>
                        <td className="py-3 px-2 sm:px-3 text-xs text-[#586573]">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-xs shrink-0"
                              style={{ backgroundColor: entry.accentColor }}
                            />
                            <span className="truncate max-w-[120px] sm:max-w-none">
                              {entry.teamName}
                            </span>
                          </div>
                        </td>
                        <td className="hidden md:table-cell print-col py-3 px-3 text-xs text-[#586573]">
                          {entry.tournamentName}
                        </td>
                        <td className="py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#3C4B5C]">
                          {entry.matchesPlayed}
                        </td>
                        <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#586573]">
                          {entry.bestSingleMatchPoints}
                        </td>
                        <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#586573]">
                          {entry.avgPointsPerMatch}
                        </td>
                        <td className="py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#3C4B5C]">
                          {entry.shootingPct}%
                        </td>
                        <td className="py-3 px-3 sm:px-5 text-right font-mono font-bold text-base text-[#2D4561] tabular-nums">
                          {entry.totalPoints}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>
    </div>
  );
};
