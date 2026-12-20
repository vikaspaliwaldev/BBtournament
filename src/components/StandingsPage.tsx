import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Award, Ban, BarChart3, Check, ChevronDown, Download, FileSpreadsheet, Flame, Printer, RotateCcw, Search, Target, Trophy, Zap } from 'lucide-react';
import { getMaxPointsPerTeam, Group, isKidsTournament, Match, Player, Team, Tournament } from '../types/tournament';
import {
  computePlayerLeaderboard,
  computeStandings,
  computeTournamentAwards,
} from '../lib/scoring';
import { toggleTeamDisqualification } from '../lib/apiService';
import { runAsAdmin } from '../lib/adminGuard';
import {
  exportAllMatchResultsCsv,
  exportDetailedShotStatsCsv,
  exportFullTournamentCsv,
  exportStandingsCsv,
} from '../lib/csvExport';
import { exportStandingsPdf } from '../lib/pdfExport';
import { PrintReportFooter, PrintReportHeader } from './PrintReportChrome';
import { TournamentStatisticsView } from './TournamentStatisticsView';

interface Props {
  tournament: Tournament | null;
  tournaments: Tournament[];
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
  isAdmin?: boolean;
  onOpenMatch?: (matchId: string) => void;
}

export const StandingsPage: React.FC<Props> = ({
  tournament,
  tournaments,
  groups,
  teams,
  players,
  matches,
  isAdmin = false,
  onOpenMatch,
}) => {
  const [activeView, setActiveView] = useState<'tables' | 'awards' | 'statistics'>('tables');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'points' | 'accuracy' | 'threePt'>('points');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportedLabel, setExportedLabel] = useState('');
  const [togglingTeamId, setTogglingTeamId] = useState('');
  const [dqActionError, setDqActionError] = useState('');
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const handleToggleTeamDq = async (team: Team) => {
    setDqActionError('');
    setTogglingTeamId(team.id);
    try {
      await runAsAdmin(
        isAdmin,
        team.isDisqualified ? `reinstating ${team.name}` : `disqualifying ${team.name}`,
        () => toggleTeamDisqualification(team.id, !team.isDisqualified)
      );
    } catch (err) {
      setDqActionError(
        err instanceof Error ? err.message : 'Could not update team disqualification status.'
      );
    } finally {
      setTogglingTeamId('');
    }
  };

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [exportMenuOpen]);

  const isSwiss = tournament?.format === 'swiss';
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const tables = useMemo(() => {
    if (isSwiss || groups.length === 0) {
      return [
        {
          id: 'overall',
          name: isSwiss ? 'Swiss Tournament Standings' : 'Overall Round-Robin Table',
          rows: computeStandings(teams, matches, tournament, false),
        },
      ];
    }

    const result = groups.map((g) => ({
      id: g.id,
      name: g.name,
      rows: computeStandings(
        teams.filter((t) => t.groupId === g.id),
        matches.filter((m) => m.groupId === g.id),
        tournament,
        false
      ),
    }));

    const unassigned = teams.filter((t) => !t.groupId);
    if (unassigned.length > 0) {
      result.push({
        id: 'unassigned',
        name: 'Unassigned Teams',
        rows: computeStandings(unassigned, matches, tournament, false),
      });
    }
    return result;
  }, [groups, teams, matches, tournament, isSwiss]);

  const isKids = isKidsTournament(tournament);
  const maxTeamPoints = getMaxPointsPerTeam(tournament);

  const awards = useMemo(
    () => computeTournamentAwards(players, teams, matches, tournament),
    [players, teams, matches, tournament]
  );

  const knockoutSemis = useMemo(
    () => matches.filter((m) => m.stage === 'semifinal'),
    [matches]
  );
  const knockoutFinal = useMemo(
    () => matches.find((m) => m.stage === 'final') || null,
    [matches]
  );
  const knockoutThird = useMemo(
    () => matches.find((m) => m.stage === 'third_place') || null,
    [matches]
  );
  const hasKnockout = knockoutSemis.length > 0 || Boolean(knockoutFinal) || Boolean(knockoutThird);

  const rawLeaderboard = useMemo(
    () => computePlayerLeaderboard(players, teams, matches, tournament),
    [players, teams, matches, tournament]
  );

  // Top 3 MVP Award candidates ranked by total points scored (ties broken by accuracy %, then 2PT/3PT made)
  const mvpCandidates = useMemo(
    () => rawLeaderboard.filter((p) => p.points > 0).slice(0, 3),
    [rawLeaderboard]
  );

  const leaderboard = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? rawLeaderboard.filter(
          (r) =>
            r.playerName.toLowerCase().includes(q) ||
            r.teamName.toLowerCase().includes(q) ||
            r.teamCode.toLowerCase().includes(q)
        )
      : rawLeaderboard;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'accuracy') {
        if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
        return b.points - a.points;
      }
      if (sortBy === 'threePt') {
        if (isKids) {
          if (b.twoPointersMade !== a.twoPointersMade) return b.twoPointersMade - a.twoPointersMade;
          return b.points - a.points;
        }
        if (b.threePointersMade !== a.threePointersMade) return b.threePointersMade - a.threePointersMade;
        return b.points - a.points;
      }
      return b.points - a.points;
    });
  }, [rawLeaderboard, search, sortBy, isKids]);

  if (!tournament) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Select a tournament to view standings, knockout bracket, and MVP leaderboard.
      </div>
    );
  }

  const renderBracketMatchCard = (m: Match, highlightFinal = false) => {
    const t1 = teamById.get(m.team1Id);
    const t2 = teamById.get(m.team2Id);
    const isCompleted = m.status === 'completed';
    const isLive = m.status === 'live' || m.status === 'tiebreak';
    const isDoubleDq = Boolean(m.isDoubleDisqualification);
    const effectiveWinnerId = isCompleted && !isDoubleDq
      ? m.winnerTeamId ||
        (m.team1TotalScore > m.team2TotalScore
          ? m.team1Id
          : m.team2TotalScore > m.team1TotalScore
          ? m.team2Id
          : '')
      : '';
    return (
      <button
        key={m.id}
        type="button"
        onClick={() => onOpenMatch?.(m.id)}
        className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer print:rounded print:p-2.5 ${
          isDoubleDq
            ? 'bg-[#FAEDEE]/80 text-[#8E3C45] border-[#EACCD0] hover:border-[#DFB3BA] print:bg-white print:border-slate-400'
            : highlightFinal
            ? 'bg-[#FCF6E6] text-[#22364D] border-[#EBDCBA] hover:border-[#DEC696] print:bg-slate-50 print:text-slate-950 print:border-2 print:border-slate-900'
            : isLive
            ? 'bg-[#FBF1E8] text-[#26303D] border-[#EFD9C4] hover:border-[#E2C2A6] print:bg-white print:border-slate-400'
            : isCompleted
            ? 'bg-[#EAF3EE]/65 text-[#26303D] border-[#CCE0D4] hover:border-[#B6D3C2] print:bg-white print:border-slate-400'
            : 'bg-white text-[#26303D] border-[#E5E2D9] hover:border-[#CFCBBF] print:border-slate-400'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-mono mb-2 print:mb-1.5 print:text-[8.5pt]">
          <span
            className={
              isDoubleDq
                ? 'text-[#8E3C45] font-bold'
                : highlightFinal
                ? 'text-[#A85932] font-bold print:text-slate-900'
                : 'text-[#64707E] font-semibold print:text-slate-700'
            }
          >
            {m.stageLabel || m.matchNo} · {m.matchNo}
          </span>
          <span
            className={
              isDoubleDq
                ? 'text-[#8E3C45] font-bold'
                : isLive
                ? 'text-[#A85932] font-bold print:text-slate-900'
                : isCompleted
                ? 'text-[#2E624A] font-bold'
                : 'text-[#64707E] print:text-slate-600'
            }
          >
            {isDoubleDq ? 'DOUBLE DQ' : isLive ? 'LIVE' : isCompleted ? 'FINAL' : 'SCHEDULED'}
          </span>
        </div>

        <div className="space-y-1.5 print:space-y-1">
          {[
            { id: m.team1Id, team: t1, score: m.team1TotalScore },
            { id: m.team2Id, team: t2, score: m.team2TotalScore },
          ].map((entry) => {
            const isTeamDq = isDoubleDq || Boolean(entry.team?.isDisqualified);
            const won = !isTeamDq && Boolean(effectiveWinnerId && effectiveWinnerId === entry.id);
            const lost = !isTeamDq && Boolean(effectiveWinnerId && effectiveWinnerId !== entry.id);
            return (
              <div
                key={entry.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-sm print:rounded print:px-2 print:py-1 print:text-[9pt] ${
                  isTeamDq
                    ? 'bg-[#FAEDEE] text-[#8E3C45] font-medium border border-[#EACCD0]/80 print:bg-white print:text-slate-600 print:border print:border-slate-300'
                    : won
                    ? 'bg-[#DFF0E6] text-[#1F4736] font-bold print:bg-slate-200 print:text-slate-950'
                    : lost
                    ? 'bg-[#F1F3F5] text-[#7A848C] font-medium print:bg-white print:text-slate-600 print:border print:border-slate-200'
                    : highlightFinal
                    ? 'bg-white/80 text-[#22364D] border border-[#EBDCBA]/70 print:bg-white print:text-slate-800 print:border-slate-200'
                    : 'bg-[#FAF9F5] text-[#26303D] print:bg-white print:border print:border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-xs shrink-0 ${lost || isTeamDq ? 'opacity-45 grayscale' : ''}`}
                    style={{ backgroundColor: entry.team?.accentColor || '#C96A3B' }}
                  />
                  <span className={`truncate print:whitespace-normal ${isTeamDq ? 'line-through' : ''}`}>
                    {entry.team?.name || 'TBD'}
                    {won ? <span className="hidden print:inline font-mono text-[7.5pt] ml-1">(W)</span> : null}
                  </span>
                  {isTeamDq && (
                    <span className="px-1.5 py-0.5 rounded bg-white/80 border border-[#EACCD0] text-[9px] font-mono font-bold text-[#8E3C45] shrink-0">
                      DQ
                    </span>
                  )}
                </div>
                <span
                  className={`font-mono tabular-nums shrink-0 ${
                    lost || isTeamDq ? 'font-medium' : 'font-bold'
                  }`}
                >
                  {isDoubleDq ? 'DQ' : m.status === 'scheduled' ? '—' : entry.score}
                </span>
              </div>
            );
          })}
        </div>
      </button>
    );
  };

  const completedMatchesCount = matches.filter((m) => m.status === 'completed').length;
  const tieBreakerText = 'Match Winning Points → Point Difference → Accuracy %';

  return (
    <div className="space-y-8 print:space-y-4">
      {/* Official Print-Only Report Masthead */}
      <PrintReportHeader
        tournament={tournament}
        reportTitle={
          activeView === 'tables'
            ? 'Official Standings & Knockout Report'
            : activeView === 'awards'
            ? 'Official Tournament Awards & Player Leaderboard'
            : 'Official Tournament Statistics & High-Score Report'
        }
        reportSubtitle={
          activeView === 'tables'
            ? 'Points Table & Qualification Standings'
            : activeView === 'awards'
            ? 'Individual Shooting Statistics'
            : 'Total Points, Team Shooting % & All-Tournament High Scores'
        }
        metaItems={[
          { label: 'Venue', value: tournament.venue || 'Main Court' },
          { label: 'Date', value: tournament.startDate },
          { label: 'Teams', value: String(teams.length) },
          { label: 'Matches Completed', value: `${completedMatchesCount} / ${matches.length}` },
          { label: 'Scoring', value: `Win ${tournament.winPoints} pts · Loss ${tournament.lossPoints} pts` },
        ]}
      />

      {/* Page Header & Tab Switcher (Screen Only) */}
      <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E5E2D9] pb-5">
        <div>
          <div className="text-xs text-[#64707E] mb-1">
            {tournament.name} · {isSwiss ? 'Swiss System' : 'Round-Robin'} · Win = {tournament.winPoints} pts · Loss = {tournament.lossPoints} pts
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#22364D] tracking-tight">
            Standings, Knockout Bracket &amp; Statistics
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <div className="inline-flex flex-wrap p-1 bg-[#ECEAE2] rounded-lg gap-0.5">
            <button
              type="button"
              onClick={() => setActiveView('tables')}
              className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'tables'
                  ? 'bg-white text-[#22364D] shadow-xs'
                  : 'text-[#64707E] hover:text-[#22364D]'
              }`}
            >
              Tables &amp; Bracket
            </button>
            <button
              type="button"
              onClick={() => setActiveView('awards')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'awards'
                  ? 'bg-white text-[#22364D] shadow-xs'
                  : 'text-[#64707E] hover:text-[#22364D]'
              }`}
            >
              <Award className="w-3.5 h-3.5 text-[#C96A3B]" />
              Awards &amp; MVP
            </button>
            <button
              type="button"
              onClick={() => setActiveView('statistics')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'statistics'
                  ? 'bg-white text-[#22364D] shadow-xs'
                  : 'text-[#64707E] hover:text-[#22364D]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#2D4561]" />
              Tournament Statistics
            </button>
          </div>

          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                exportStandingsPdf({ tournament, groups, teams, players, matches });
                setExportedLabel('PDF Downloaded');
                window.setTimeout(() => setExportedLabel(''), 2500);
              }}
              title="Download official tournament standings & MVP report as PDF"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border border-[#DFDDD4] bg-white hover:bg-[#F2F0EA] text-[#26303D] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#2D4561]" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              title="Direct browser print (for standalone desktop/mobile tabs)"
              aria-label="Direct browser print"
              className="p-2.5 rounded-lg border border-[#DFDDD4] bg-white hover:bg-[#F2F0EA] text-[#4B5868] transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
          </div>

          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                exportedLabel
                  ? 'bg-[#3B7A5E] text-white border-[#3B7A5E]'
                  : 'bg-[#2D4561] hover:bg-[#22364D] text-white border-[#2D4561]'
              }`}
            >
              {exportedLabel ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  {exportedLabel}
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 text-[#F6C4A6]" />
                  Export CSV
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </>
              )}
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-72 bg-white border border-[#E5E2D9] rounded-xl shadow-lg py-1.5 z-40">
                <div className="px-3 py-1.5 border-b border-[#ECEAE2] text-[11px] font-semibold uppercase tracking-wider text-[#64707E] flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#C96A3B]" />
                  Spreadsheet Exports (Excel / Sheets)
                </div>
                {(
                  [
                    {
                      label: 'Full Tournament Report',
                      desc: 'Standings, awards, all matches & shot-by-shot stats',
                      run: () =>
                        exportFullTournamentCsv({ tournament, groups, teams, players, matches }),
                    },
                    {
                      label: 'Standings Table Only',
                      desc: 'Rankings, W-L, point diff, accuracy & tournament pts',
                      run: () =>
                        exportStandingsCsv({ tournament, groups, teams, players, matches }),
                    },
                    {
                      label: 'All Match Results',
                      desc: 'One row per fixture with scores, winners & officials',
                      run: () =>
                        exportAllMatchResultsCsv({ tournament, groups, teams, players, matches }),
                    },
                    {
                      label: 'Player & Shot-by-Shot Log',
                      desc: 'Every player row & all 10 shot columns across matches',
                      run: () =>
                        exportDetailedShotStatsCsv({ tournament, groups, teams, players, matches }),
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      item.run();
                      setExportMenuOpen(false);
                      setExportedLabel('Downloaded CSV');
                      window.setTimeout(() => setExportedLabel(''), 2200);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                    <div className="text-[11px] text-slate-500 leading-snug">{item.desc}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ==================== TAB 1: STANDINGS TABLES + KNOCKOUT BRACKET ==================== */}
      {activeView === 'tables' && (
        <div className="space-y-8 print:space-y-5">
          {/* Visual Knockout Bracket Tree when Semi-Finals / Final exist */}
          {hasKnockout && (
            <section className="print-section print-avoid-break bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] flex items-center justify-between gap-2 print:bg-slate-100 print:text-slate-950 print:border-b-2 print:border-slate-900 print:px-3 print:py-2">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#C96A3B] print:text-slate-900" />
                  <h2 className="text-lg font-bold tracking-tight print:text-sm print:uppercase print:tracking-wide">
                    Knockout Stage Bracket
                  </h2>
                </div>
                <span className="no-print text-xs text-[#4B5868] font-mono">
                  Click any match to open scoresheet
                </span>
              </div>

              <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 print:grid-cols-12 gap-6 print:gap-4 print:p-3 items-center">
                {/* Semi-Finals Column */}
                <div className="lg:col-span-5 print:col-span-5 space-y-3 print:space-y-2">
                  <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#64707E] print:text-slate-700">
                    Semi-Finals
                  </div>
                  {knockoutSemis.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-[#DCD8CD] text-xs text-[#64707E] text-center">
                      Semi-Finals not generated yet.
                    </div>
                  ) : (
                    knockoutSemis.map((m) => renderBracketMatchCard(m))
                  )}
                </div>

                {/* Connector Arrow */}
                <div className="hidden lg:flex print:flex lg:col-span-1 print:col-span-1 justify-center text-[#B8C0CA] print:text-slate-500 font-mono text-2xl">
                  →
                </div>

                {/* Grand Final & 3rd Place Column */}
                <div className="lg:col-span-6 print:col-span-6 space-y-4 print:space-y-2.5">
                  <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#C96A3B] print:text-slate-900">
                    Championship Final
                  </div>
                  {knockoutFinal ? (
                    <>
                      {renderBracketMatchCard(knockoutFinal, true)}
                      {knockoutFinal.status === 'completed' &&
                        !knockoutFinal.isDoubleDisqualification &&
                        knockoutFinal.winnerTeamId &&
                        !teamById.get(knockoutFinal.winnerTeamId)?.isDisqualified && (
                        <div className="p-3.5 rounded-xl bg-[#FCF6E6] border border-[#EBDCBA] flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Trophy className="w-5 h-5 text-[#C96A3B] shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[11px] font-mono font-bold uppercase text-[#7F5E1E]">
                                Tournament Champion
                              </div>
                              <div className="font-display text-xl font-bold text-[#22364D] truncate">
                                {teamById.get(knockoutFinal.winnerTeamId)?.name || 'Champion'}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-sm font-bold text-[#2D4561] tabular-nums shrink-0">
                            {knockoutFinal.team1TotalScore} - {knockoutFinal.team2TotalScore}
                          </span>
                        </div>
                      )}
                      {knockoutFinal.status === 'completed' &&
                        (knockoutFinal.isDoubleDisqualification ||
                          Boolean(teamById.get(knockoutFinal.winnerTeamId)?.isDisqualified)) && (
                        <div className="p-3 rounded-xl bg-[#FAEDEE] border border-[#EACCD0] text-xs text-[#8E3C45] font-medium">
                          Championship title vacated / pending review due to team disqualification.
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-5 rounded-xl border border-dashed border-[#DCD8CD] text-xs text-[#64707E] text-center">
                      Complete both Semi-Finals, then generate the Grand Final from the Fixtures page.
                    </div>
                  )}

                  {knockoutThird && (
                    <div className="pt-2 space-y-2">
                      <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#64707E]">
                        3rd Place Playoff
                      </div>
                      {renderBracketMatchCard(knockoutThird)}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Dedicated MVP Award Candidates Card (Top 3 Players by Points Scored) */}
          <section className="print-section print-avoid-break bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:bg-slate-100 print:text-slate-950 print:px-3 print:py-2 print:border-b print:border-slate-400">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-[#C96A3B] shrink-0 print:text-slate-900" />
                <div>
                  <h2 className="text-lg font-bold tracking-tight print:text-sm print:uppercase print:tracking-wide">
                    MVP Award Candidates
                  </h2>
                  <p className="text-xs text-[#4B5868] print:text-slate-600">
                    Top 3 scorers by total points · Tie-breaker: Accuracy % then {isKids ? '2-Pointers' : '3-Pointers'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('awards')}
                className="no-print inline-flex items-center gap-1.5 text-xs font-semibold text-[#C96A3B] hover:text-[#A85932] transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
              >
                Full MVP Leaderboard
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {mvpCandidates.length === 0 ? (
              <div className="px-6 py-7 text-center text-sm text-[#64707E]">
                No individual points recorded yet. Once live matches are scored, the top 3 MVP Award
                candidates will appear here automatically.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#ECEAE2]">
                {mvpCandidates.map((candidate, idx) => {
                  const rank = idx + 1;
                  const isLeader = rank === 1;
                  const teamColor = teamById.get(candidate.teamId)?.accentColor || '#2D4561';
                  const rankLabel = rank === 1 ? '1st · MVP Leader' : rank === 2 ? '2nd · Contender' : '3rd · Contender';
                  return (
                    <div
                      key={candidate.playerId}
                      className={`p-5 flex flex-col justify-between gap-4 print:p-3 ${
                        isLeader ? 'bg-[#FBF1E8]/60 print:bg-slate-50' : 'bg-white'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              isLeader ? 'text-[#C96A3B]' : 'text-[#64707E]'
                            }`}
                          >
                            {rankLabel}
                          </span>
                          <span className="font-mono text-[#64707E] tabular-nums">
                            {candidate.matchesPlayed} {candidate.matchesPlayed === 1 ? 'match' : 'matches'}
                          </span>
                        </div>

                        <div className="font-display text-xl sm:text-2xl font-bold text-[#22364D] truncate print:text-base">
                          {candidate.playerName}
                        </div>

                        <div className="flex items-center gap-2 text-xs text-[#4B5868] min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: teamColor }}
                            aria-hidden="true"
                          />
                          <span className="font-medium text-[#3C4B5C] truncate">
                            {candidate.teamName}
                          </span>
                          <span className="font-mono text-[#7B8694] shrink-0">
                            ({candidate.teamCode})
                          </span>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#ECEAE2] flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1">
                          <span
                            className={`font-mono text-3xl font-bold tabular-nums print:text-xl ${
                              isLeader ? 'text-[#C96A3B]' : 'text-[#2D4561]'
                            }`}
                          >
                            {candidate.points}
                          </span>
                          <span className="text-xs font-semibold text-[#64707E]">pts</span>
                        </div>
                        <div className="text-right font-mono text-xs text-[#64707E] tabular-nums">
                          {candidate.shotsMade}/{candidate.attempts} · {candidate.accuracyPct}%
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Standings Tie-Breaker Note */}
          <div className="text-xs text-[#64707E] print:text-[8.5pt] print:text-slate-700">
            <span className="font-semibold text-[#3C4B5C]">Tie-Breaker Order:</span> {tieBreakerText}
          </div>

          {dqActionError && (
            <div className="no-print px-4 py-2.5 rounded-lg bg-[#FAEDEE] border border-[#EACCD0] text-xs text-[#8E3C45] flex items-center justify-between gap-2">
              <span>{dqActionError}</span>
              <button
                type="button"
                onClick={() => setDqActionError('')}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Group / Swiss Tables */}
          <section className="space-y-6 print:space-y-5">
            {tables.map((tbl) => (
              <div
                key={tbl.id}
                className="print-section bg-white border border-[#E5E2D9] rounded-xl overflow-hidden"
              >
                <div className="print-keep-with-next px-5 sm:px-6 py-4 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] flex items-center justify-between print:bg-slate-100 print:text-slate-950 print:px-3 print:py-2 print:border-b print:border-slate-400">
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight print:text-sm print:uppercase print:tracking-wide">
                    {tbl.name}
                  </h2>
                  <span className="text-xs text-[#4B5868] font-mono tabular-nums print:text-slate-600 print:text-[8.5pt]">
                    {(() => {
                      const dqCount = tbl.rows.filter((r) => r.team.isDisqualified).length;
                      if (dqCount > 0) {
                        const activeCount = tbl.rows.length - dqCount;
                        return `${activeCount} Active · ${dqCount} DQ`;
                      }
                      return `${tbl.rows.length} Team${tbl.rows.length === 1 ? '' : 's'}`;
                    })()}
                  </span>
                </div>

                {tbl.rows.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#64707E]">
                    No teams assigned to {tbl.name}.
                  </div>
                ) : (
                  <div className="overflow-x-auto print-overflow-visible">
                    <table className="print-report-table w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#E5E2D9] bg-[#FAF9F5] text-xs text-[#4B5868]">
                          <th className="text-left font-semibold py-2.5 sm:py-3 px-2.5 sm:px-5 w-9 sm:w-12 print:w-7">#</th>
                          <th className="text-left font-semibold py-2.5 sm:py-3 px-2 sm:px-4">Team</th>
                          <th className="text-right font-semibold py-2.5 sm:py-3 px-2 sm:px-3">P</th>
                          <th className="text-right font-semibold py-2.5 sm:py-3 px-2 sm:px-3">W</th>
                          <th className="text-right font-semibold py-2.5 sm:py-3 px-2 sm:px-3">L</th>
                          {isSwiss && (
                            <th
                              className="text-right font-semibold py-2.5 sm:py-3 px-2 sm:px-3"
                              title="Buchholz Tiebreaker (sum of opponents' tournament points)"
                            >
                              BH
                            </th>
                          )}
                          <th className="hidden md:table-cell print-col text-right font-semibold py-3 px-3">TB W</th>
                          <th className="hidden sm:table-cell print-col text-right font-semibold py-3 px-3">PF</th>
                          <th className="hidden md:table-cell print-col text-right font-semibold py-3 px-3">PA</th>
                          <th className="text-right font-semibold py-2.5 sm:py-3 px-2 sm:px-3">Diff</th>
                          <th className="hidden lg:table-cell print-col text-right font-semibold py-3 px-3">Shots</th>
                          <th className="hidden sm:table-cell print-col text-right font-semibold py-3 px-3">Acc %</th>
                          <th className="text-right font-semibold py-2.5 sm:py-3 px-2.5 sm:px-5">Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECEAE2]">
                        {tbl.rows.map((row, idx) => {
                          const isDq = Boolean(row.team.isDisqualified);
                          return (
                          <tr
                            key={row.team.id}
                            className={
                              isDq
                                ? 'bg-[#FAEDEE]/45 hover:bg-[#FAEDEE]/70 transition-colors'
                                : 'hover:bg-[#FAF9F5] transition-colors'
                            }
                          >
                            <td
                              className={`py-3 px-2.5 sm:px-5 font-mono text-xs font-bold tabular-nums print:text-slate-800 ${
                                isDq ? 'text-[#8E3C45]' : 'text-[#64707E]'
                              }`}
                            >
                              {isDq ? 'DQ' : idx + 1}
                            </td>
                            <td className="py-3 px-2 sm:px-4">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-2.5 h-2.5 rounded-xs shrink-0 print:w-2 print:h-2 ${
                                    isDq ? 'opacity-45 grayscale' : ''
                                  }`}
                                  style={{ backgroundColor: row.team.accentColor || '#3A5A7C' }}
                                />
                                <span
                                  className={`font-semibold truncate max-w-[130px] sm:max-w-none print:max-w-none print:whitespace-normal ${
                                    isDq ? 'text-[#8E3C45] line-through' : 'text-[#26303D]'
                                  }`}
                                >
                                  {row.team.name}
                                </span>
                                <span className="hidden sm:inline print:inline text-xs font-mono text-[#7B8694] print:text-slate-600 print:text-[8pt]">
                                  ({row.team.shortCode})
                                </span>
                                {isDq && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#FAEDEE] border border-[#EACCD0] text-[10px] font-mono font-bold text-[#8E3C45] shrink-0">
                                    DISQUALIFIED
                                  </span>
                                )}
                                {isAdmin && (
                                  <button
                                    type="button"
                                    disabled={togglingTeamId === row.team.id}
                                    onClick={() => handleToggleTeamDq(row.team)}
                                    title={
                                      isDq
                                        ? `Reinstate ${row.team.name}`
                                        : `Disqualify ${row.team.name}`
                                    }
                                    className={`no-print ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer disabled:opacity-45 shrink-0 ${
                                      isDq
                                        ? 'bg-white border-[#CCE0D4] text-[#2E624A] hover:bg-[#EAF3EE]'
                                        : 'bg-white border-[#EACCD0] text-[#8E3C45] hover:bg-[#FAEDEE]'
                                    }`}
                                  >
                                    {isDq ? (
                                      <>
                                        <RotateCcw className="w-2.5 h-2.5" />
                                        Reinstate
                                      </>
                                    ) : (
                                      <>
                                        <Ban className="w-2.5 h-2.5" />
                                        DQ
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                              {isDq && row.team.disqualificationReason && (
                                <div className="text-[11px] text-[#8E3C45]/90 mt-0.5 pl-4.5 truncate max-w-[220px] sm:max-w-md print:max-w-none print:whitespace-normal">
                                  {row.team.disqualificationReason}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#3C4B5C]">{row.played}</td>
                            <td className="py-3 px-2 sm:px-3 text-right font-mono tabular-nums font-semibold text-[#2E624A]">{row.won}</td>
                            <td className="py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#586573]">{row.lost}</td>
                            {isSwiss && (
                              <td className="py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#4F4278] font-semibold print:text-slate-900">
                                {row.buchholz}
                              </td>
                            )}
                            <td className="hidden md:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#586573]">{row.tieBreakWins}</td>
                            <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#26303D]">{row.pointsFor}</td>
                            <td className="hidden md:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#586573]">{row.pointsAgainst}</td>
                            <td
                              className={`py-3 px-2 sm:px-3 text-right font-mono tabular-nums font-semibold ${
                                row.pointDiff > 0
                                  ? 'text-[#2E624A]'
                                  : row.pointDiff < 0
                                  ? 'text-[#8E3C45]'
                                  : 'text-[#64707E]'
                              }`}
                            >
                              {row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff}
                            </td>
                            <td className="hidden lg:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-xs text-[#586573]">
                              {row.shotsMade}/{row.shotsAttempted}
                            </td>
                            <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#3C4B5C]">
                              {row.accuracyPct}%
                            </td>
                            <td className="py-3 px-2.5 sm:px-5 text-right font-mono font-bold text-sm sm:text-base text-[#2D4561] tabular-nums print:text-[9.5pt] print:text-slate-950">
                              {row.tournamentPoints}
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </section>
        </div>
      )}

      {/* ==================== TAB 2: TOURNAMENT AWARDS SPOTLIGHT & MVP LEADERBOARD ==================== */}
      {activeView === 'awards' && (
        <div className="space-y-8 print:space-y-4">
          {/* 4-Card Tournament Awards Spotlight */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2 gap-4 print:gap-3 print-avoid-break">
            {/* Golden Arm — Top Scorer */}
            <div className="bg-[#EDF3F9] text-[#22364D] rounded-xl p-5 flex flex-col justify-between border border-[#D5E2F0] print:bg-slate-50 print:text-slate-950 print:border-2 print:border-slate-900 print:rounded print:p-3">
              <div className="flex items-center justify-between text-xs text-[#2D4561] font-mono uppercase tracking-wider mb-3 print:mb-1.5 print:text-slate-800 print:font-bold">
                <span>Golden Arm · MVP</span>
                <Trophy className="w-4 h-4 text-[#C96A3B] print:text-slate-800" />
              </div>
              {awards.goldenArm ? (
                <div>
                  <div className="font-display text-2xl font-bold truncate print:text-lg print:text-slate-950">
                    {awards.goldenArm.playerName}
                  </div>
                  <div className="text-xs text-[#4B5868] mt-0.5 truncate print:text-slate-600">
                    {awards.goldenArm.teamName} ({awards.goldenArm.teamCode})
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#D5E2F0] print:border-slate-300 print:mt-2 print:pt-2 flex items-baseline justify-between">
                    <span className="font-mono text-3xl font-bold text-[#C96A3B] tabular-nums print:text-lg print:text-slate-950">
                      {awards.goldenArm.points} pts
                    </span>
                    <span className="font-mono text-xs text-[#4B5868] tabular-nums print:text-slate-700">
                      {awards.goldenArm.shotsMade}/{awards.goldenArm.attempts} ({awards.goldenArm.accuracyPct}%)
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#64707E] py-4 print:text-slate-600">
                  Score live matches to crown the Top Scorer.
                </div>
              )}
            </div>

            {/* 3-Point Leader (Standard) / 2-Point Leader (Kids) */}
            <div className={`rounded-xl p-5 flex flex-col justify-between border print:bg-white print:border-slate-400 print:rounded print:p-3 ${isKids ? 'bg-[#FBF1E8] border-[#EFD9C4]' : 'bg-[#F2EFFA] border-[#DDD6F0]'}`}>
              <div className={`flex items-center justify-between text-xs font-mono uppercase tracking-wider mb-3 print:mb-1.5 print:text-slate-800 print:font-bold ${isKids ? 'text-[#A85932]' : 'text-[#4F4278]'}`}>
                <span>{isKids ? '2-Point Leader' : '3-Point Leader'}</span>
                <Flame className={`w-4 h-4 print:text-slate-800 ${isKids ? 'text-[#C96A3B]' : 'text-[#6D5B9E]'}`} />
              </div>
              {(isKids ? awards.twoPointKing : awards.threePointKing) ? (
                (() => {
                  const leader = (isKids ? awards.twoPointKing : awards.threePointKing)!;
                  return (
                    <div>
                      <div className="font-display text-2xl font-bold text-[#22364D] truncate print:text-lg">
                        {leader.playerName}
                      </div>
                      <div className="text-xs text-[#4B5868] mt-0.5 truncate">
                        {leader.teamName} ({leader.teamCode})
                      </div>
                      <div className={`mt-4 pt-3 border-t print:border-slate-300 print:mt-2 print:pt-2 flex items-baseline justify-between ${isKids ? 'border-[#EFD9C4]' : 'border-[#DDD6F0]'}`}>
                        <span className={`font-mono text-3xl font-bold tabular-nums print:text-lg print:text-slate-950 ${isKids ? 'text-[#A85932]' : 'text-[#4F4278]'}`}>
                          {isKids ? `${leader.twoPointersMade} × 2PT` : `${leader.threePointersMade} × 3PT`}
                        </span>
                        <span className="font-mono text-xs text-[#4B5868] tabular-nums">
                          {leader.points} total pts
                        </span>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="text-xs text-[#64707E] py-4">
                  {isKids ? 'No 2-pointers recorded yet.' : 'No 3-pointers recorded yet.'}
                </div>
              )}
            </div>

            {/* Sharpshooter — Highest Accuracy % */}
            <div className="bg-[#EAF3EE] rounded-xl p-5 flex flex-col justify-between border border-[#CCE0D4] print:bg-white print:border-slate-400 print:rounded print:p-3">
              <div className="flex items-center justify-between text-xs text-[#2E624A] font-mono uppercase tracking-wider mb-3 print:mb-1.5 print:text-slate-800 print:font-bold">
                <span>Sharpshooter · Acc %</span>
                <Target className="w-4 h-4 text-[#3B7A5E] print:text-slate-800" />
              </div>
              {awards.sharpShooter ? (
                <div>
                  <div className="font-display text-2xl font-bold text-[#22364D] truncate print:text-lg">
                    {awards.sharpShooter.playerName}
                  </div>
                  <div className="text-xs text-[#4B5868] mt-0.5 truncate">
                    {awards.sharpShooter.teamName} ({awards.sharpShooter.teamCode})
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#CCE0D4] print:border-slate-300 print:mt-2 print:pt-2 flex items-baseline justify-between">
                    <span className="font-mono text-3xl font-bold text-[#2E624A] tabular-nums print:text-lg print:text-slate-950">
                      {awards.sharpShooter.accuracyPct}%
                    </span>
                    <span className="font-mono text-xs text-[#4B5868] tabular-nums">
                      {awards.sharpShooter.shotsMade}/{awards.sharpShooter.attempts} made
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#64707E] py-4">
                  Requires at least 5 shots attempted.
                </div>
              )}
            </div>

            {/* Best Team Half Score */}
            <div className="bg-[#FCF6E6] rounded-xl p-5 flex flex-col justify-between border border-[#EBDCBA] print:bg-white print:border-slate-400 print:rounded print:p-3">
              <div className="flex items-center justify-between text-xs text-[#7F5E1E] font-mono uppercase tracking-wider mb-3 print:mb-1.5 print:text-slate-800 print:font-bold">
                <span>Best Team Half</span>
                <Zap className="w-4 h-4 text-[#B88635] print:text-slate-800" />
              </div>
              {awards.bestTeamHalf ? (
                <div>
                  <div className="font-display text-2xl font-bold text-[#22364D] truncate print:text-lg">
                    {awards.bestTeamHalf.teamName}
                  </div>
                  <div className="text-xs text-[#4B5868] mt-0.5 truncate">
                    {awards.bestTeamHalf.matchNo} vs {awards.bestTeamHalf.opponentName}
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#EBDCBA] print:border-slate-300 print:mt-2 print:pt-2 flex items-baseline justify-between">
                    <span className="font-mono text-3xl font-bold text-[#A85932] tabular-nums print:text-lg print:text-slate-950">
                      {awards.bestTeamHalf.score} <span className="text-sm font-normal text-[#64707E]">/ {maxTeamPoints}</span>
                    </span>
                    <span className="font-mono text-xs text-[#4B5868] tabular-nums">
                      {awards.bestTeamHalf.shotsMade}/{awards.bestTeamHalf.shotsAttempted}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#64707E] py-4">
                  Highest single 5-min team score will appear here.
                </div>
              )}
            </div>
          </section>

          {/* Full Player Shooting Leaderboard */}
          <section className="print-section bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
            <div className="print-keep-with-next px-4 sm:px-6 py-4 bg-[#FAF9F5] border-b border-[#E5E2D9] flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:bg-slate-100 print:px-3 print:py-2 print:border-b print:border-slate-400">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-[#C96A3B] print:hidden" />
                <h2 className="text-lg sm:text-xl font-bold text-[#22364D] print:text-sm print:uppercase print:tracking-wide">
                  Complete Player Leaderboard
                </h2>
              </div>

              <div className="hidden print:block text-[8.5pt] font-mono text-slate-600">
                Sorted by {sortBy === 'points' ? 'Total Points' : sortBy === 'accuracy' ? 'Accuracy %' : isKids ? '2-Pointers Made' : '3-Pointers Made'}
                {search.trim() ? ` · Filter: "${search.trim()}"` : ''} · {leaderboard.length} Players
              </div>

              <div className="no-print flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:flex-none">
                  <Search className="w-3.5 h-3.5 text-[#7B8694] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search player or team..."
                    className="pl-8 pr-3 py-2 text-xs bg-white border border-[#DCD8CD] rounded-lg w-full sm:w-48 focus:outline-none focus:border-[#7B9BC2]"
                  />
                </div>

                <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#F2F0EA] rounded-lg">
                  {(
                    [
                      ['points', 'Total Pts'],
                      ['accuracy', 'Accuracy'],
                      ['threePt', isKids ? '2-Pointers' : '3-Pointers'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSortBy(key)}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        sortBy === key ? 'bg-white text-[#22364D] shadow-xs' : 'text-[#586573]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {leaderboard.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64707E]">
                No registered players match your search.
              </div>
            ) : (
              <div className="overflow-x-auto print-overflow-visible">
                <table className="print-report-table w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E2D9] bg-[#FAF9F5] text-xs text-[#4B5868]">
                      <th className="text-left font-semibold py-2.5 px-3 sm:px-5 w-9 sm:w-12 print:w-7">#</th>
                      <th className="text-left font-semibold py-2.5 px-2 sm:px-4">Player</th>
                      <th className="text-left font-semibold py-2.5 px-2 sm:px-4">Team</th>
                      <th className="hidden md:table-cell print-col text-right font-semibold py-2.5 px-3">Matches</th>
                      <th className="hidden lg:table-cell print-col text-right font-semibold py-2.5 px-3">FT (1p)</th>
                      <th className="hidden lg:table-cell print-col text-right font-semibold py-2.5 px-3">Key (1p)</th>
                      <th className="hidden md:table-cell print-col text-right font-semibold py-2.5 px-3">Mid (2p)</th>
                      {!isKids && (
                        <th className="hidden sm:table-cell print-col text-right font-semibold py-2.5 px-3">3PT</th>
                      )}
                      <th className="hidden sm:table-cell print-col text-right font-semibold py-2.5 px-3">Made/Att</th>
                      <th className="text-right font-semibold py-2.5 px-2 sm:px-3">Acc</th>
                      <th className="text-right font-semibold py-2.5 px-3 sm:px-5">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEAE2]">
                    {leaderboard.map((p, idx) => (
                      <tr key={p.playerId} className="hover:bg-[#FAF9F5]">
                        <td className="py-2.5 sm:py-3 px-3 sm:px-5 font-mono text-xs text-[#64707E] tabular-nums">{idx + 1}</td>
                        <td className="py-2.5 sm:py-3 px-2 sm:px-4 font-semibold text-[#26303D]">{p.playerName}</td>
                        <td className="py-2.5 sm:py-3 px-2 sm:px-4 text-xs text-[#586573]">
                          <span className="sm:hidden print:hidden font-mono font-semibold">{p.teamCode}</span>
                          <span className="hidden sm:inline print:inline">
                            {p.teamName} <span className="font-mono text-[#7B8694] print:text-slate-600">({p.teamCode})</span>
                          </span>
                        </td>
                        <td className="hidden md:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#586573]">{p.matchesPlayed}</td>
                        <td className="hidden lg:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#2D4561] print:text-slate-800">{p.freeThrowsMade}</td>
                        <td className="hidden lg:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#2E624A] print:text-slate-800">{p.onePointersMade}</td>
                        <td className="hidden md:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#A85932] print:text-slate-800">{p.twoPointersMade}</td>
                        {!isKids && (
                          <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-[#4F4278] print:text-slate-800">{p.threePointersMade}</td>
                        )}
                        <td className="hidden sm:table-cell print-col py-3 px-3 text-right font-mono tabular-nums text-xs text-[#586573]">
                          {p.shotsMade}/{p.attempts}
                        </td>
                        <td className="py-2.5 sm:py-3 px-2 sm:px-3 text-right font-mono tabular-nums text-[#3C4B5C]">{p.accuracyPct}%</td>
                        <td className="py-2.5 sm:py-3 px-3 sm:px-5 text-right font-mono font-bold text-[#2D4561] tabular-nums print:text-slate-950">
                          {p.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 3: TOURNAMENT STATISTICS (ALL EVENTS) ==================== */}
      {activeView === 'statistics' && (
        <TournamentStatisticsView
          tournaments={tournaments}
          activeTournament={tournament}
          activeTeams={teams}
          activePlayers={players}
          activeMatches={matches}
          onOpenMatch={onOpenMatch}
        />
      )}

      {/* Official Print-Only Report Sign-Off Footer */}
      <PrintReportFooter
        footnote={`Legend: P = Played · W = Won · L = Lost${
          isSwiss ? ' · BH = Buchholz (Opponents’ Tournament Points)' : ''
        } · TB W = Tie-Break Wins · PF/PA = Points For/Against · Diff = Point Differential · Acc % = Shooting Accuracy. Tie-Breaker Order: ${tieBreakerText}.`}
      />
    </div>
  );
};
