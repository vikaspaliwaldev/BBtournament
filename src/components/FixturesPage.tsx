import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Columns2,
  Dices,
  Download,
  GitBranch,
  Lock,
  Monitor,
  Play,
  Printer,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  Star,
  Trash2,
  Trophy,
  Upload,
  UserX,
  X,
} from 'lucide-react';
import { Group, Match, MatchStage, MatchStatus, Player, Team, Tournament } from '../types/tournament';
import {
  awardMatchWalkover,
  clearMatchWalkoverByPoints,
  createMatch,
  deleteMatch,
  disqualifyBothMatchTeams,
  resetEntireTournament,
  resetMatchData,
  resetTournamentRound,
  updateTournament,
} from '../lib/apiService';
import {
  buildEventDayTimetable,
  buildShareableMatchSummary,
  computeRoundSlotAssignments,
  computeStandings,
  formatMinutesTo12Hour,
  generateKnockoutFinals,
  generateKnockoutSemiFinals,
  generateRoundRobinPairs,
  generateSwissNextRoundPairs,
  isKnockoutStage,
  parseHHMMToMinutes,
  ParsedFixtureRow,
  parseFixturesCsv,
  seededShuffle,
} from '../lib/scoring';
import { exportFullTournamentCsv, exportSingleMatchCsv } from '../lib/csvExport';
import { exportSchedulePdf } from '../lib/pdfExport';
import { PrintReportFooter, PrintReportHeader } from './PrintReportChrome';

interface Props {
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
  isAdmin: boolean;
  activeMatchIds: string[];
  followedTeamId?: string;
  onOpenMatch: (matchId: string) => void;
  onAddMatchSideBySide: (matchId: string) => void;
  onOpenAllLiveMatches: () => void;
  onOpenBigScreen: (matchId: string) => void;
}

export const FixturesPage: React.FC<Props> = ({
  tournament,
  groups,
  teams,
  players,
  matches,
  isAdmin,
  activeMatchIds,
  followedTeamId = '',
  onOpenMatch,
  onAddMatchSideBySide,
  onOpenAllLiveMatches,
  onOpenBigScreen,
}) => {
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MatchStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyMyTeam, setOnlyMyTeam] = useState(false);
  const [adminPanel, setAdminPanel] = useState<
    'none' | 'manual' | 'upload' | 'roundrobin' | 'swiss' | 'knockout' | 'reset'
  >('none');

  // Manual fixture state
  const [matchNo, setMatchNo] = useState(`M-${String(matches.length + 1).padStart(2, '0')}`);
  const [fixtureGroupId, setFixtureGroupId] = useState('');
  const [fixtureStage, setFixtureStage] = useState<MatchStage>('group');
  const [fixtureStageLabel, setFixtureStageLabel] = useState('');
  const [team1Id, setTeam1Id] = useState('');
  const [team2Id, setTeam2Id] = useState('');
  const [scheduledAt, setScheduledAt] = useState(
    `${tournament?.startDate || '2026-12-05'} | 07:30 AM`
  );
  const [court, setCourt] = useState('Court 1 - Ring A');
  const [umpireName, setUmpireName] = useState('');
  const [judgeName, setJudgeName] = useState('');
  const [timekeeperName, setTimekeeperName] = useState('');

  // CSV Upload state
  const [csvText, setCsvText] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedFixtureRow[]>([]);

  // Round-robin / Swiss / Knockout schedule settings
  const [rrGroupId, setRrGroupId] = useState<string>(groups.length > 0 ? 'all_groups' : 'all_teams');
  const [rrCourt, setRrCourt] = useState('Court 1 - Ring A');
  const [rrDatePrefix, setRrDatePrefix] = useState(tournament?.startDate || '2026-12-05');
  const [rrSkipExisting, setRrSkipExisting] = useState(true);
  const [includeThirdPlace, setIncludeThirdPlace] = useState(true);

  // Swiss schedule & randomizer controls
  const [swissStartTime, setSwissStartTime] = useState(tournament?.dailyStartTime || '07:30');
  const [swissParallelCourts, setSwissParallelCourts] = useState(tournament?.parallelCourts || 2);
  const [swissSlotMinutes, setSwissSlotMinutes] = useState(tournament?.slotDurationMinutes || 15);
  const [swissBreakMinutes, setSwissBreakMinutes] = useState(tournament?.roundBreakMinutes ?? 10);
  const [swissTotalRounds, setSwissTotalRounds] = useState(tournament?.swissRounds || 3);
  const [swissSeed, setSwissSeed] = useState<number>(() => Date.now() % 1000000);
  const [shuffleCount, setShuffleCount] = useState(0);
  const [round1CustomOrderIds, setRound1CustomOrderIds] = useState<string[]>([]);
  const [absentTeamIds, setAbsentTeamIds] = useState<string[]>([]);
  const [showAbsentPicker, setShowAbsentPicker] = useState(false);

  // Forbidden pairs UI state
  const [forbidTeamA, setForbidTeamA] = useState('');
  const [forbidTeamB, setForbidTeamB] = useState('');

  // Timetable preview toggle
  const [showDayTimetable, setShowDayTimetable] = useState(false);

  // Test & Reset Center state
  const [resetRoundKey, setResetRoundKey] = useState<string>('round:1');
  const [resetIncludeLater, setResetIncludeLater] = useState(true);
  const [confirmResetAction, setConfirmResetAction] = useState<
    '' | 'round_scores' | 'round_delete' | 'tourney_scores' | 'tourney_clear'
  >('');

  // Per-match inline confirmation state
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>('');
  const [confirmResetId, setConfirmResetId] = useState<string>('');
  const [walkoverMatchId, setWalkoverMatchId] = useState<string>('');
  const [doubleDqReason, setDoubleDqReason] = useState<string>(
    'Both teams unavailable — Double Disqualification'
  );
  const [confirmDoubleDqMatchId, setConfirmDoubleDqMatchId] = useState<string>('');
  const [copiedMatchId, setCopiedMatchId] = useState<string>('');
  const [pdfDownloaded, setPdfDownloaded] = useState(false);

  // Sync schedule defaults cleanly whenever the active tournament changes
  useEffect(() => {
    if (!tournament) return;
    setRrDatePrefix(tournament.startDate || '2026-12-05');
    setSwissStartTime(tournament.dailyStartTime || '07:30');
    setSwissParallelCourts(tournament.parallelCourts || 2);
    setSwissSlotMinutes(tournament.slotDurationMinutes || 15);
    setSwissBreakMinutes(tournament.roundBreakMinutes ?? 10);
    setSwissTotalRounds(tournament.swissRounds || 3);
    setScheduledAt(
      `${tournament.startDate || '2026-12-05'} | ${formatMinutesTo12Hour(
        parseHHMMToMinutes(tournament.dailyStartTime, 450)
      )}`
    );
    setRound1CustomOrderIds([]);
    setAbsentTeamIds([]);
    setShuffleCount(0);
    setSwissSeed((Date.now() % 900000) + 1000);
    setConfirmResetAction('');
    setWalkoverMatchId('');
    setConfirmDoubleDqMatchId('');
  }, [
    tournament?.id,
    tournament?.startDate,
    tournament?.dailyStartTime,
    tournament?.parallelCourts,
    tournament?.slotDurationMinutes,
    tournament?.roundBreakMinutes,
    tournament?.swissRounds,
  ]);

  const isSwiss = tournament?.format === 'swiss';
  const forbiddenPairs = useMemo(
    () => tournament?.forbiddenPairs || [],
    [tournament?.forbiddenPairs]
  );

  // Keep selected round-robin scope valid whenever groups change
  const effectiveRrScope =
    rrGroupId === 'all_groups' && groups.length === 0
      ? 'all_teams'
      : rrGroupId !== 'all_groups' &&
        rrGroupId !== 'all_teams' &&
        !groups.some((g) => g.id === rrGroupId)
      ? groups.length > 0
        ? 'all_groups'
        : 'all_teams'
      : rrGroupId;

  const formatErr = (err: unknown, fallback: string) => {
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message);
        if (parsed?.error) {
          const ctx = parsed?.operationType && parsed?.path ? ` (${parsed.operationType} ${parsed.path})` : '';
          const diag = parsed?.diagnostic ? ` [${parsed.diagnostic}]` : '';
          return `${fallback}: ${parsed.error}${ctx}${diag}`;
        }
      } catch {
        return err.message;
      }
    }
    return fallback;
  };

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const playersByTeam = useMemo(() => {
    const map = new Map<string, Player[]>();
    for (const p of players) {
      const list = map.get(p.teamId) || [];
      list.push(p);
      map.set(p.teamId, list);
    }
    return map;
  }, [players]);

  const hasKnockoutMatches = useMemo(() => matches.some((m) => isKnockoutStage(m.stage)), [matches]);

  const swissRoundNumbers = useMemo(() => {
    const nums = new Set<number>();
    for (const m of matches) {
      if (!isKnockoutStage(m.stage)) {
        nums.add(m.roundNumber || 1);
      }
    }
    return Array.from(nums).sort((a, b) => a - b);
  }, [matches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (onlyMyTeam && followedTeamId) {
        if (m.team1Id !== followedTeamId && m.team2Id !== followedTeamId) return false;
      }
      if (groupFilter === 'knockout') {
        if (!isKnockoutStage(m.stage)) return false;
      } else if (groupFilter.startsWith('round:')) {
        const targetRound = Number(groupFilter.slice('round:'.length));
        if (isKnockoutStage(m.stage) || (m.roundNumber || 1) !== targetRound) return false;
      } else if (groupFilter !== 'all' && m.groupId !== groupFilter) {
        return false;
      }
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (q) {
        const t1 = teamById.get(m.team1Id);
        const t2 = teamById.get(m.team2Id);
        const hay = [
          m.matchNo,
          m.court,
          m.stageLabel || '',
          t1?.name || '',
          t1?.shortCode || '',
          t2?.name || '',
          t2?.shortCode || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matches, groupFilter, statusFilter, searchQuery, onlyMyTeam, followedTeamId, teamById]);

  const swissPlan = useMemo(
    () =>
      generateSwissNextRoundPairs(teams, matches, tournament, {
        seed: swissSeed,
        customTeamOrderIds: round1CustomOrderIds.length > 0 ? round1CustomOrderIds : undefined,
        forbiddenPairs,
        absentTeamIds,
      }),
    [teams, matches, tournament, swissSeed, round1CustomOrderIds, forbiddenPairs, absentTeamIds]
  );

  const swissNextRoundSlots = useMemo(
    () =>
      computeRoundSlotAssignments({
        dateStr: rrDatePrefix || tournament?.startDate || '2026-12-05',
        dailyStartTime: swissStartTime,
        roundNumber: swissPlan.nextRound,
        matchesPerRound: Math.max(1, swissPlan.pairs.length),
        parallelCourts: swissParallelCourts,
        slotDurationMinutes: swissSlotMinutes,
        roundBreakMinutes: swissBreakMinutes,
      }),
    [
      rrDatePrefix,
      tournament?.startDate,
      swissStartTime,
      swissPlan.nextRound,
      swissPlan.pairs.length,
      swissParallelCourts,
      swissSlotMinutes,
      swissBreakMinutes,
    ]
  );

  const activeTeamsCount = useMemo(
    () => teams.filter((t) => !t.isDisqualified).length,
    [teams]
  );

  const eventDayTimetable = useMemo(
    () =>
      buildEventDayTimetable({
        dateStr: rrDatePrefix || tournament?.startDate || '2026-12-05',
        dailyStartTime: swissStartTime,
        totalRounds: swissTotalRounds,
        teamCount: Math.max(2, activeTeamsCount - absentTeamIds.length),
        parallelCourts: swissParallelCourts,
        slotDurationMinutes: swissSlotMinutes,
        roundBreakMinutes: swissBreakMinutes,
      }),
    [
      rrDatePrefix,
      tournament?.startDate,
      swissStartTime,
      swissTotalRounds,
      activeTeamsCount,
      absentTeamIds.length,
      swissParallelCourts,
      swissSlotMinutes,
      swissBreakMinutes,
    ]
  );

  const semiPlan = useMemo(
    () => generateKnockoutSemiFinals(groups, teams, matches, tournament),
    [groups, teams, matches, tournament]
  );

  const finalPlan = useMemo(() => generateKnockoutFinals(matches, teams), [matches, teams]);

  const existingSemisCount = useMemo(
    () => matches.filter((m) => m.stage === 'semifinal').length,
    [matches]
  );
  const existingFinalExists = useMemo(
    () => matches.some((m) => m.stage === 'final'),
    [matches]
  );
  const liveMatchesCount = useMemo(
    () => matches.filter((m) => m.status === 'live' || m.status === 'tiebreak').length,
    [matches]
  );
  const activeMatchIdSet = useMemo(() => new Set(activeMatchIds), [activeMatchIds]);

  const resetScopeOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string; roundNumber: number; stage: 'swiss' | 'group' | 'knockout' | 'all'; count: number }> = [];
    for (const r of swissRoundNumbers) {
      const cnt = matches.filter((m) => !isKnockoutStage(m.stage) && (m.roundNumber || 1) === r).length;
      opts.push({
        key: `round:${r}`,
        label: `${isSwiss ? `Swiss Round ${r}` : `Round ${r}`} (${cnt} match${cnt === 1 ? '' : 'es'})`,
        roundNumber: r,
        stage: isSwiss ? 'swiss' : 'group',
        count: cnt,
      });
    }
    const koCount = matches.filter((m) => isKnockoutStage(m.stage)).length;
    if (koCount > 0) {
      opts.push({
        key: 'knockout',
        label: `Knockout Stage (${koCount} match${koCount === 1 ? '' : 'es'})`,
        roundNumber: 1,
        stage: 'knockout',
        count: koCount,
      });
    }
    return opts;
  }, [swissRoundNumbers, matches, isSwiss]);

  const effectiveResetKey = resetScopeOptions.some((o) => o.key === resetRoundKey)
    ? resetRoundKey
    : resetScopeOptions[resetScopeOptions.length - 1]?.key || '';

  // Grouped matches for clean Print / PDF Schedule tables
  const printGroupedSections = useMemo(() => {
    const sections: Array<{ title: string; subtitle: string; items: Match[] }> = [];
    if (isSwiss || groups.length === 0) {
      for (const r of swissRoundNumbers) {
        const items = filteredMatches.filter(
          (m) => !isKnockoutStage(m.stage) && (m.roundNumber || 1) === r
        );
        if (items.length > 0) {
          const plan = eventDayTimetable.find((p) => p.roundNumber === r);
          sections.push({
            title: isSwiss ? `Swiss Round ${r}` : `Round ${r}`,
            subtitle: plan
              ? `${plan.startTimeLabel} – ${plan.endTimeLabel} · ${items.length} fixture${items.length === 1 ? '' : 's'}`
              : `${items.length} fixture${items.length === 1 ? '' : 's'}`,
            items,
          });
        }
      }
    } else {
      for (const g of groups) {
        const items = filteredMatches.filter((m) => !isKnockoutStage(m.stage) && m.groupId === g.id);
        if (items.length > 0) {
          sections.push({
            title: g.name,
            subtitle: `${items.length} fixture${items.length === 1 ? '' : 's'}`,
            items,
          });
        }
      }
      const ungrouped = filteredMatches.filter((m) => !isKnockoutStage(m.stage) && !m.groupId);
      if (ungrouped.length > 0) {
        sections.push({
          title: 'League Fixtures',
          subtitle: `${ungrouped.length} fixture${ungrouped.length === 1 ? '' : 's'}`,
          items: ungrouped,
        });
      }
    }

    const koItems = filteredMatches.filter((m) => isKnockoutStage(m.stage));
    if (koItems.length > 0) {
      sections.push({
        title: 'Knockout & Championship Stage',
        subtitle: `${koItems.length} match${koItems.length === 1 ? '' : 'es'}`,
        items: koItems,
      });
    }
    return sections;
  }, [filteredMatches, isSwiss, groups, swissRoundNumbers, eventDayTimetable]);

  if (!tournament) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Create or select a tournament first to upload or view match fixtures.
      </div>
    );
  }

  const handleManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setNotice('');
    if (!team1Id || !team2Id) {
      setErrorMsg('Select both Team 1 and Team 2.');
      return;
    }
    if (team1Id === team2Id) {
      setErrorMsg('Team 1 and Team 2 must be different teams.');
      return;
    }
    const selectedTeam1 = teamById.get(team1Id);
    const selectedTeam2 = teamById.get(team2Id);
    if (selectedTeam1?.isDisqualified || selectedTeam2?.isDisqualified) {
      setErrorMsg(
        'Disqualified teams cannot be scheduled into new fixtures. Reinstate the team first if needed.'
      );
      return;
    }

    setBusy(true);
    try {
      const resolvedGroupId =
        isKnockoutStage(fixtureStage) ? '' : fixtureGroupId || teamById.get(team1Id)?.groupId || '';
      const defaultLabel =
        fixtureStage === 'semifinal'
          ? 'Semi-Final'
          : fixtureStage === 'final'
          ? 'Grand Final'
          : fixtureStage === 'third_place'
          ? '3rd Place Playoff'
          : fixtureStage === 'swiss'
          ? `Swiss R${swissPlan.nextRound}`
          : '';
      await createMatch({
        tournamentId: tournament.id,
        groupId: resolvedGroupId,
        matchNo: matchNo.trim() || `M-${String(matches.length + 1).padStart(2, '0')}`,
        stage: fixtureStage,
        roundNumber: fixtureStage === 'swiss' ? swissPlan.nextRound : 1,
        stageLabel: fixtureStageLabel.trim() || defaultLabel,
        scheduledAt: scheduledAt.trim() || '2026-11-21 | 10:00 AM',
        court: court.trim() || 'Court 1 - Ring A',
        team1Id,
        team2Id,
        umpireName,
        scoringJudgeName: judgeName,
        timekeeperName,
        halfDurationSeconds: tournament.halfDurationSeconds,
        team1Players: playersByTeam.get(team1Id) || [],
        team2Players: playersByTeam.get(team2Id) || [],
      });
      setMatchNo(`M-${String(matches.length + 2).padStart(2, '0')}`);
      setTeam1Id('');
      setTeam2Id('');
      setFixtureStageLabel('');
      setNotice('Fixture added to schedule.');
      setAdminPanel('none');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not save fixture'));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsvTemplate = () => {
    const sampleT1 = teams[0]?.name || 'Team Alpha';
    const sampleT2 = teams[1]?.name || 'Team Beta';
    const sampleGrp = groups[0]?.name || 'Group A';
    const header = 'Match No,Group,Team 1,Team 2,Date & Time,Court / Ring,Umpire,Scoring Judge,Timekeeper';
    const row1 = `M-01,${sampleGrp},${sampleT1},${sampleT2},2026-11-21 | 10:00 AM,Court 1 - Ring A,Referee 1,Judge 1,Timekeeper 1`;
    const blob = new Blob([`${header}\n${row1}\n`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '7pd_basketball_fixtures_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setCsvText(content);
      setParsedRows(parseFixturesCsv(content, teams, groups));
    };
    reader.readAsText(file);
  };

  const handleImportParsedFixtures = async () => {
    const validRows = parsedRows.filter(
      (r) =>
        !r.error &&
        r.team1Id &&
        r.team2Id &&
        !teamById.get(r.team1Id)?.isDisqualified &&
        !teamById.get(r.team2Id)?.isDisqualified
    );
    if (validRows.length === 0) {
      setErrorMsg(
        'No valid fixture rows with active (non-disqualified) teams to import. Ensure team names match active registered teams.'
      );
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      for (const row of validRows) {
        await createMatch({
          tournamentId: tournament.id,
          groupId: row.groupId || '',
          matchNo: row.matchNo,
          stage: isSwiss ? 'swiss' : 'group',
          roundNumber: 1,
          scheduledAt: row.scheduledAt,
          court: row.court,
          team1Id: row.team1Id!,
          team2Id: row.team2Id!,
          umpireName: row.umpireName,
          scoringJudgeName: row.scoringJudgeName,
          timekeeperName: row.timekeeperName,
          halfDurationSeconds: tournament.halfDurationSeconds,
          team1Players: playersByTeam.get(row.team1Id!) || [],
          team2Players: playersByTeam.get(row.team2Id!) || [],
        });
      }
      setNotice(`Imported ${validRows.length} fixture${validRows.length === 1 ? '' : 's'} from CSV.`);
      setCsvText('');
      setParsedRows([]);
      setAdminPanel('none');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not import CSV fixtures'));
    } finally {
      setBusy(false);
    }
  };

  const computeRoundRobinPlan = () => {
    const eligibleTeams = teams.filter((t) => !t.isDisqualified);
    const pools: Array<{ groupId: string; poolTeams: Team[] }> = [];
    if (effectiveRrScope === 'all_groups' && groups.length > 0) {
      for (const g of groups) {
        const gTeams = eligibleTeams.filter((t) => t.groupId === g.id);
        if (gTeams.length >= 2) pools.push({ groupId: g.id, poolTeams: gTeams });
      }
      const unassigned = eligibleTeams.filter((t) => !t.groupId);
      if (pools.length === 0 && unassigned.length >= 2) {
        pools.push({ groupId: '', poolTeams: unassigned });
      }
    } else if (effectiveRrScope === 'all_teams') {
      if (eligibleTeams.length >= 2) pools.push({ groupId: '', poolTeams: eligibleTeams });
    } else {
      const gTeams = eligibleTeams.filter((t) => t.groupId === effectiveRrScope);
      if (gTeams.length >= 2) pools.push({ groupId: effectiveRrScope, poolTeams: gTeams });
    }

    const existingPairKeys = new Set(
      matches
        .filter((m) => !isKnockoutStage(m.stage))
        .map((m) => [m.team1Id, m.team2Id].sort().join('::'))
    );

    const planned: Array<{ groupId: string; round: number; team1: Team; team2: Team }> = [];
    for (const pool of pools) {
      const pairs = generateRoundRobinPairs(pool.poolTeams);
      for (const pair of pairs) {
        const key = [pair.team1.id, pair.team2.id].sort().join('::');
        if (rrSkipExisting && existingPairKeys.has(key)) continue;
        planned.push({
          groupId: pool.groupId,
          round: pair.round,
          team1: pair.team1,
          team2: pair.team2,
        });
      }
    }
    return { pools, planned };
  };

  const rrPlan = computeRoundRobinPlan();

  const handleGenerateRoundRobin = async () => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      const { pools, planned } = computeRoundRobinPlan();

      if (pools.length === 0) {
        setErrorMsg(
          'At least 2 teams must be assigned to the selected group (or choose "All Teams Combined") to generate round-robin fixtures.'
        );
        return;
      }

      if (planned.length === 0) {
        setErrorMsg(
          'All round-robin pairings for this scope are already scheduled. Uncheck "Skip already scheduled pairs" to generate an additional round.'
        );
        return;
      }

      let counter = matches.length + 1;
      for (const item of planned) {
        const slotHour = 9 + Math.floor((counter - 1) / 3);
        const slotMin = ((counter - 1) % 3) * 20;
        const timeLabel = `${String(slotHour).padStart(2, '0')}:${String(slotMin).padStart(2, '0')}`;
        await createMatch({
          tournamentId: tournament.id,
          groupId: item.groupId,
          matchNo: `M-${String(counter).padStart(2, '0')}`,
          stage: 'group',
          roundNumber: item.round,
          stageLabel: `Round ${item.round}`,
          scheduledAt: `${rrDatePrefix} | ${timeLabel} · R${item.round}`,
          court: rrCourt.trim() || 'Court 1 - Ring A',
          team1Id: item.team1.id,
          team2Id: item.team2.id,
          halfDurationSeconds: tournament.halfDurationSeconds,
          team1Players: playersByTeam.get(item.team1.id) || [],
          team2Players: playersByTeam.get(item.team2.id) || [],
        });
        counter += 1;
      }
      setNotice(`Generated ${planned.length} round-robin fixture${planned.length === 1 ? '' : 's'}.`);
      setAdminPanel('none');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not generate round-robin fixtures'));
    } finally {
      setBusy(false);
    }
  };

  const handleJumbleTeams = () => {
    const nextSeed = ((swissSeed * 1664525 + 1013904223 + Date.now()) >>> 0) % 10000000;
    setSwissSeed(nextSeed);
    setShuffleCount((c) => c + 1);
    if (swissPlan.nextRound === 1) {
      const activePool = teams.filter((t) => !t.isDisqualified && !absentTeamIds.includes(t.id));
      const shuffled = seededShuffle(activePool, nextSeed);
      setRound1CustomOrderIds(shuffled.map((t) => t.id));
    }
  };

  const handleSaveSwissScheduleDefaults = async () => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      await updateTournament(tournament.id, {
        startDate: rrDatePrefix || tournament.startDate,
        endDate: rrDatePrefix || tournament.endDate,
        dailyStartTime: swissStartTime,
        parallelCourts: swissParallelCourts,
        slotDurationMinutes: swissSlotMinutes,
        roundBreakMinutes: swissBreakMinutes,
        swissRounds: swissTotalRounds,
      });
      setNotice('Event schedule defaults saved for this tournament.');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not save schedule defaults'));
    } finally {
      setBusy(false);
    }
  };

  const handleAddForbiddenPair = async () => {
    setErrorMsg('');
    setNotice('');
    if (!forbidTeamA || !forbidTeamB) {
      setErrorMsg('Select both teams to add a forbidden pair.');
      return;
    }
    if (forbidTeamA === forbidTeamB) {
      setErrorMsg('Choose two different teams for a forbidden pair.');
      return;
    }
    const sortedNewKey = [forbidTeamA, forbidTeamB].sort().join('::');
    const exists = forbiddenPairs.some(
      (p) => [p[0], p[1]].sort().join('::') === sortedNewKey
    );
    if (exists) {
      setErrorMsg('That team pair is already in the forbidden list.');
      return;
    }

    setBusy(true);
    try {
      const updated: Array<[string, string]> = [...forbiddenPairs, [forbidTeamA, forbidTeamB]];
      await updateTournament(tournament.id, { forbiddenPairs: updated });
      setForbidTeamA('');
      setForbidTeamB('');
      setNotice('Forbidden pair saved. Swiss pairing will strictly avoid this matchup.');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not save forbidden pair'));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveForbiddenPair = async (idxToRemove: number) => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      const updated = forbiddenPairs.filter((_, idx) => idx !== idxToRemove);
      await updateTournament(tournament.id, { forbiddenPairs: updated });
      setNotice('Forbidden pair removed.');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not remove forbidden pair'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAbsentTeam = (teamId: string) => {
    setAbsentTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const handleAwardWalkover = async (m: Match, winnerId: string) => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      const loserId = winnerId === m.team1Id ? m.team2Id : m.team1Id;
      const winnerName = teamById.get(winnerId)?.name || 'Winner';
      const loserName = teamById.get(loserId)?.name || 'Opponent';
      await awardMatchWalkover(m.id, winnerId, `${loserName} failed to report (Bye/Walkover)`);
      setWalkoverMatchId('');
      setNotice(
        `Match ${m.matchNo}: Bye / Walkover awarded to ${winnerName} (${loserName} no-show).`
      );
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not award bye / walkover'));
    } finally {
      setBusy(false);
    }
  };

  const handleClearWalkoverByPoints = async (m: Match) => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      const updated = await clearMatchWalkoverByPoints(m.id);
      setWalkoverMatchId('');
      if (updated.winnerTeamId) {
        const winName = teamById.get(updated.winnerTeamId)?.name || 'Winner';
        setNotice(
          `Match ${m.matchNo}: Walkover cleared — ${winName} declared winner by points (${updated.team1TotalScore}–${updated.team2TotalScore}).`
        );
      } else if (updated.status === 'tiebreak') {
        setNotice(
          `Match ${m.matchNo}: Walkover cleared (${updated.team1TotalScore}–${updated.team2TotalScore} tie). Open the scoresheet to resolve the tie-breaker.`
        );
      } else {
        setNotice(`Match ${m.matchNo}: Walkover cleared and match reopened as Scheduled.`);
      }
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not clear walkover'));
    } finally {
      setBusy(false);
    }
  };

  const handleDisqualifyBothTeams = async (m: Match, customReason?: string) => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      const t1Name = teamById.get(m.team1Id)?.name || 'Team 1';
      const t2Name = teamById.get(m.team2Id)?.name || 'Team 2';
      const reason =
        (customReason ?? doubleDqReason).trim() ||
        'Both teams unavailable — Double Disqualification';
      await disqualifyBothMatchTeams(m.id, reason);
      setWalkoverMatchId('');
      setConfirmDoubleDqMatchId('');
      setNotice(
        `Match ${m.matchNo}: Both ${t1Name} and ${t2Name} disqualified (0 pts). Neither team will appear in upcoming round fixtures.`
      );
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not disqualify both teams'));
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteResetAction = async (
    action: 'round_scores' | 'round_delete' | 'tourney_scores' | 'tourney_clear'
  ) => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      if (action === 'round_scores' || action === 'round_delete') {
        const selected = resetScopeOptions.find((o) => o.key === effectiveResetKey);
        if (!selected) {
          setErrorMsg('No rounds exist to reset yet.');
          return;
        }
        const res = await resetTournamentRound(tournament.id, {
          roundNumber: selected.roundNumber,
          mode: action === 'round_scores' ? 'scores' : 'delete',
          includeLaterRounds: selected.stage === 'knockout' ? false : resetIncludeLater,
          stage: selected.stage,
        });
        setNotice(
          action === 'round_scores'
            ? `Reset ${res.affected} match${res.affected === 1 ? '' : 'es'} to 0–0 (${selected.label}).`
            : `Deleted ${res.affected} fixture${res.affected === 1 ? '' : 's'} (${selected.label}${
                resetIncludeLater && selected.stage !== 'knockout' ? ' + later rounds' : ''
              }).`
        );
      } else {
        const mode = action === 'tourney_scores' ? 'reset_scores' : 'clear_fixtures';
        const res = await resetEntireTournament(tournament.id, mode);
        setNotice(
          mode === 'reset_scores'
            ? `Tournament dry-run reset: ${res.affected} match${res.affected === 1 ? '' : 'es'} reset to 0–0.`
            : `Tournament cleared: ${res.affected} fixture${res.affected === 1 ? '' : 's'} removed. All teams, rosters, and forbidden pairs are intact.`
        );
      }
      setConfirmResetAction('');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Reset operation failed'));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSwissRound = async () => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      if (swissPlan.isBlockedByUnfinished) {
        setErrorMsg(
          `Complete all ${swissPlan.unfinishedCount} unfinished match${
            swissPlan.unfinishedCount === 1 ? '' : 'es'
          } from the previous round (or award a Bye/Walkover for no-shows) before generating Swiss Round ${
            swissPlan.nextRound
          }.`
        );
        return;
      }
      if (swissPlan.pairs.length === 0) {
        setErrorMsg('At least 2 active teams are required to generate a Swiss round.');
        return;
      }

      // Persist updated schedule defaults if changed
      if (
        rrDatePrefix !== tournament.startDate ||
        swissStartTime !== (tournament.dailyStartTime || '07:30') ||
        swissParallelCourts !== (tournament.parallelCourts || 2) ||
        swissSlotMinutes !== (tournament.slotDurationMinutes || 15) ||
        swissBreakMinutes !== (tournament.roundBreakMinutes ?? 10) ||
        swissTotalRounds !== (tournament.swissRounds || 3)
      ) {
        await updateTournament(tournament.id, {
          startDate: rrDatePrefix || tournament.startDate,
          endDate: rrDatePrefix || tournament.endDate,
          dailyStartTime: swissStartTime,
          parallelCourts: swissParallelCourts,
          slotDurationMinutes: swissSlotMinutes,
          roundBreakMinutes: swissBreakMinutes,
          swissRounds: swissTotalRounds,
        });
      }

      const slots = swissNextRoundSlots.slots;
      for (let i = 0; i < swissPlan.pairs.length; i++) {
        const pair = swissPlan.pairs[i];
        const slot = slots[i];
        await createMatch({
          tournamentId: tournament.id,
          groupId: '',
          matchNo: `R${swissPlan.nextRound}-M${String(i + 1).padStart(2, '0')}`,
          stage: 'swiss',
          roundNumber: swissPlan.nextRound,
          stageLabel: `Swiss Round ${swissPlan.nextRound}`,
          scheduledAt: slot?.scheduledAt || `${rrDatePrefix} | ${formatMinutesTo12Hour(parseHHMMToMinutes(swissStartTime, 450))}`,
          court: slot?.courtName || 'Court 1 - Ring A',
          team1Id: pair.team1.id,
          team2Id: pair.team2.id,
          halfDurationSeconds: tournament.halfDurationSeconds,
          team1Players: playersByTeam.get(pair.team1.id) || [],
          team2Players: playersByTeam.get(pair.team2.id) || [],
        });
      }

      // Create official completed Bye record when team count is odd (or a team was marked absent)
      if (swissPlan.byeTeam) {
        const roundStartLabel = formatMinutesTo12Hour(swissNextRoundSlots.roundStartMin);
        await createMatch({
          tournamentId: tournament.id,
          groupId: '',
          matchNo: `R${swissPlan.nextRound}-BYE`,
          stage: 'swiss',
          roundNumber: swissPlan.nextRound,
          stageLabel: `Swiss Round ${swissPlan.nextRound} · Bye`,
          scheduledAt: `${rrDatePrefix} | ${roundStartLabel}`,
          court: 'Official Bye',
          team1Id: swissPlan.byeTeam.id,
          team2Id: '__BYE__',
          isBye: true,
          walkoverReason:
            absentTeamIds.length > 0
              ? 'Official Swiss Bye (opponent unavailable / odd pool)'
              : 'Official Swiss Odd-Team Bye',
          halfDurationSeconds: tournament.halfDurationSeconds,
          team1Players: playersByTeam.get(swissPlan.byeTeam.id) || [],
          team2Players: [],
        });
      }

      setNotice(
        `Generated Swiss Round ${swissPlan.nextRound} (${swissPlan.pairs.length} match${
          swissPlan.pairs.length === 1 ? '' : 'es'
        } across ${swissParallelCourts} parallel ring${swissParallelCourts === 1 ? '' : 's'}${
          swissPlan.byeTeam ? `, Official Bye (+${tournament.winPoints} pts): ${swissPlan.byeTeam.name}` : ''
        }).`
      );
      setAbsentTeamIds([]);
      setRound1CustomOrderIds([]);
      setAdminPanel('none');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not generate Swiss round'));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSemiFinals = async () => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      if (semiPlan.mode === 'insufficient' || semiPlan.fixtures.length < 2) {
        setErrorMsg(semiPlan.reason || 'Not enough teams to generate Semi-Finals.');
        return;
      }
      for (let i = 0; i < semiPlan.fixtures.length; i++) {
        const sf = semiPlan.fixtures[i];
        await createMatch({
          tournamentId: tournament.id,
          groupId: '',
          matchNo: `SF-${i + 1}`,
          stage: 'semifinal',
          roundNumber: 1,
          stageLabel: sf.stageLabel,
          scheduledAt: `${rrDatePrefix} | Knockout`,
          court: rrCourt.trim() || 'Court 1 - Ring A',
          team1Id: sf.team1.id,
          team2Id: sf.team2.id,
          halfDurationSeconds: tournament.halfDurationSeconds,
          team1Players: playersByTeam.get(sf.team1.id) || [],
          team2Players: playersByTeam.get(sf.team2.id) || [],
        });
      }
      setNotice('Semi-Finals generated! View the Knockout Bracket in Standings & MVP.');
      setAdminPanel('none');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not generate Semi-Finals'));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateFinals = async () => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      if (!finalPlan.ready || !finalPlan.finalMatch) {
        setErrorMsg(finalPlan.reason || 'Complete both Semi-Finals first.');
        return;
      }
      if (includeThirdPlace && finalPlan.thirdPlaceMatch) {
        await createMatch({
          tournamentId: tournament.id,
          groupId: '',
          matchNo: '3RD-01',
          stage: 'third_place',
          roundNumber: 2,
          stageLabel: '3rd Place Playoff',
          scheduledAt: `${rrDatePrefix} | Playoffs`,
          court: rrCourt.trim() || 'Court 1 - Ring A',
          team1Id: finalPlan.thirdPlaceMatch.team1.id,
          team2Id: finalPlan.thirdPlaceMatch.team2.id,
          halfDurationSeconds: tournament.halfDurationSeconds,
          team1Players: playersByTeam.get(finalPlan.thirdPlaceMatch.team1.id) || [],
          team2Players: playersByTeam.get(finalPlan.thirdPlaceMatch.team2.id) || [],
        });
      }
      await createMatch({
        tournamentId: tournament.id,
        groupId: '',
        matchNo: 'FINAL',
        stage: 'final',
        roundNumber: 2,
        stageLabel: 'Grand Final',
        scheduledAt: `${rrDatePrefix} | Championship`,
        court: rrCourt.trim() || 'Court 1 - Ring A',
        team1Id: finalPlan.finalMatch.team1.id,
        team2Id: finalPlan.finalMatch.team2.id,
        halfDurationSeconds: tournament.halfDurationSeconds,
        team1Players: playersByTeam.get(finalPlan.finalMatch.team1.id) || [],
        team2Players: playersByTeam.get(finalPlan.finalMatch.team2.id) || [],
      });
      setNotice('Championship Final generated! Ready for live scoring and Big Screen display.');
      setAdminPanel('none');
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not generate Grand Final'));
    } finally {
      setBusy(false);
    }
  };

  const handleResetMatch = async (m: Match) => {
    setBusy(true);
    setErrorMsg('');
    setNotice('');
    try {
      await resetMatchData(m.id, true);
      setConfirmResetId('');
      setNotice(`Match ${m.matchNo} has been reset to 0–0 and returned to Scheduled status.`);
    } catch (err) {
      setErrorMsg(formatErr(err, 'Could not reset match'));
    } finally {
      setBusy(false);
    }
  };

  const handleCopySummary = async (m: Match) => {
    const grp = groupById.get(m.groupId) || null;
    const poolTeams = grp ? teams.filter((t) => t.groupId === grp.id) : teams;
    const poolMatches = grp ? matches.filter((x) => x.groupId === grp.id) : matches;
    const standings = computeStandings(poolTeams, poolMatches, tournament, false);
    const text = buildShareableMatchSummary({
      tournament,
      match: m,
      group: grp,
      team1: teamById.get(m.team1Id),
      team2: teamById.get(m.team2Id),
      standings,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMatchId(m.id);
      window.setTimeout(() => setCopiedMatchId((prev) => (prev === m.id ? '' : prev)), 2200);
    } catch {
      setErrorMsg('Clipboard unavailable. Open the match sheet to view and copy the summary.');
    }
  };

  return (
    <div className="space-y-6">
      {/* ==================== SCREEN-ONLY HEADER & ADMIN TOOLBAR ==================== */}
      <div className="no-print flex flex-col lg:flex-row lg:items-end justify-between gap-3 sm:gap-4 border-b border-[#E5E2D9] pb-4 sm:pb-5">
        <div>
          <div className="text-xs text-[#64707E] mb-1">
            {tournament.name} · {isSwiss ? `Swiss System (${swissTotalRounds} Rounds · ${swissParallelCourts} Parallel Rings)` : 'Round-Robin & Knockout'} · {tournament.startDate}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#22364D] tracking-tight">
            Match Fixtures & Live Court Center
          </h1>
        </div>

        {isAdmin && (
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAdminPanel(adminPanel === 'swiss' ? 'none' : 'swiss')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                adminPanel === 'swiss'
                  ? 'bg-[#2D4561] text-white border-[#2D4561]'
                  : 'bg-white text-[#26303D] border-[#DFDDD4] hover:bg-[#F2F0EA]'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5 text-[#C96A3B]" />
              Swiss Round
            </button>
            <button
              type="button"
              onClick={() => setAdminPanel(adminPanel === 'roundrobin' ? 'none' : 'roundrobin')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                adminPanel === 'roundrobin'
                  ? 'bg-[#2D4561] text-white border-[#2D4561]'
                  : 'bg-white text-[#26303D] border-[#DFDDD4] hover:bg-[#F2F0EA]'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Round-Robin
            </button>
            <button
              type="button"
              onClick={() => setAdminPanel(adminPanel === 'knockout' ? 'none' : 'knockout')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                adminPanel === 'knockout'
                  ? 'bg-[#2D4561] text-white border-[#2D4561]'
                  : 'bg-white text-[#26303D] border-[#DFDDD4] hover:bg-[#F2F0EA]'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5 text-[#3B7A5E]" />
              Knockout
            </button>
            <button
              type="button"
              onClick={() => setAdminPanel(adminPanel === 'upload' ? 'none' : 'upload')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                adminPanel === 'upload'
                  ? 'bg-[#2D4561] text-white border-[#2D4561]'
                  : 'bg-white text-[#26303D] border-[#DFDDD4] hover:bg-[#F2F0EA]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmResetAction('');
                setAdminPanel(adminPanel === 'reset' ? 'none' : 'reset');
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                adminPanel === 'reset'
                  ? 'bg-[#B88635] text-white border-[#B88635]'
                  : 'bg-[#FCF6E6] text-[#7F5E1E] border-[#EBDCBA] hover:bg-[#F7ECCF]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Test & Reset
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setNotice('');
                setMatchNo(`M-${String(matches.length + 1).padStart(2, '0')}`);
                setFixtureStage(isSwiss ? 'swiss' : 'group');
                setAdminPanel(adminPanel === 'manual' ? 'none' : 'manual');
              }}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C96A3B] hover:bg-[#B2592E] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Add Fixture
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="no-print px-4 py-2.5 bg-[#EAF3EE] border border-[#CCE0D4] rounded-lg text-xs font-medium text-[#2E624A]">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="no-print px-4 py-2.5 bg-[#FAEDEE] border border-[#EACCD0] rounded-lg text-xs font-medium text-[#8E3C45]">
          {errorMsg}
        </div>
      )}

      {/* ==================== ADMIN PANEL: TEST & RESET CENTER (DRY-RUN TOOLKIT) ==================== */}
      {isAdmin && adminPanel === 'reset' && (
        <div className="no-print bg-white border border-[#EBDCBA] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#22364D] flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-[#B88635]" />
                Dry-Run Reset Center (Match · Round · Tournament)
              </h2>
              <p className="text-xs text-[#64707E] mt-0.5">
                Run full end-to-end tournament rehearsals before event day, then reset any round or the entire event cleanly without losing teams, players, or forbidden pairs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmResetAction('');
                setAdminPanel('none');
              }}
              className="p-1.5 text-[#64707E] hover:text-[#22364D] rounded-lg cursor-pointer"
              aria-label="Close reset panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Reset Specific Round */}
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">1. Reset or Clear a Specific Round</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Re-run a single round&apos;s scores or delete its fixtures to re-draw pairings.
                </p>
              </div>

              {resetScopeOptions.length === 0 ? (
                <div className="text-xs text-slate-500 py-2">
                  No rounds have been scheduled yet for this tournament.
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Target Round / Stage</label>
                    <select
                      value={effectiveResetKey}
                      onChange={(e) => {
                        setResetRoundKey(e.target.value);
                        setConfirmResetAction('');
                      }}
                      className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                    >
                      {resetScopeOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {effectiveResetKey !== 'knockout' && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resetIncludeLater}
                        onChange={(e) => setResetIncludeLater(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Also reset / clear all later rounds &amp; knockouts
                    </label>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {confirmResetAction === 'round_scores' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleExecuteResetAction('round_scores')}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
                      >
                        {busy ? 'Resetting...' : 'Confirm Reset Scores to 0–0'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmResetAction('round_scores')}
                        className="px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg cursor-pointer"
                      >
                        Reset Round Scores (0–0)
                      </button>
                    )}

                    {confirmResetAction === 'round_delete' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleExecuteResetAction('round_delete')}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                      >
                        {busy ? 'Deleting...' : 'Confirm Delete Round Fixtures'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmResetAction('round_delete')}
                        className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                      >
                        Delete Round Fixtures
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Reset Entire Tournament */}
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">2. Reset Entire Tournament</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Start clean for event day. Registered teams ({teams.length}), player rosters ({players.length}), and forbidden pairs ({forbiddenPairs.length}) are always preserved.
                </p>
              </div>

              <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono tabular-nums">
                Current Fixtures: <strong>{matches.length}</strong> ({matches.filter((m) => m.status === 'completed').length} completed · {liveMatchesCount} live · {matches.filter((m) => m.status === 'scheduled').length} scheduled)
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {confirmResetAction === 'tourney_scores' ? (
                  <button
                    type="button"
                    disabled={busy || matches.length === 0}
                    onClick={() => void handleExecuteResetAction('tourney_scores')}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer disabled:opacity-45"
                  >
                    {busy ? 'Resetting...' : 'Confirm Reset ALL Scores to 0–0'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || matches.length === 0}
                    onClick={() => setConfirmResetAction('tourney_scores')}
                    className="px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg cursor-pointer disabled:opacity-45"
                  >
                    Reset All Scores (Keep Fixtures)
                  </button>
                )}

                {confirmResetAction === 'tourney_clear' ? (
                  <button
                    type="button"
                    disabled={busy || matches.length === 0}
                    onClick={() => void handleExecuteResetAction('tourney_clear')}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-45"
                  >
                    {busy ? 'Clearing...' : 'Confirm Clear All Fixtures'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || matches.length === 0}
                    onClick={() => setConfirmResetAction('tourney_clear')}
                    className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer disabled:opacity-45"
                  >
                    Clear All Fixtures &amp; Start Fresh
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== ADMIN PANEL: SWISS NEXT ROUND GENERATOR ==================== */}
      {isAdmin && adminPanel === 'swiss' && (
        <div className="no-print bg-white border border-[#E5E2D9] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#22364D]">
                Swiss-System Draw · Round {swissPlan.nextRound} of {swissTotalRounds}
              </h2>
              <p className="text-xs text-[#64707E] mt-0.5">
                {swissPlan.nextRound === 1
                  ? 'Round 1 uses a true random draw. Jumble teams as many times as you like before locking Round 1.'
                  : 'Teams are grouped by equal Tournament Points and randomly paired inside each point bracket while avoiding rematches and forbidden pairs.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-[#EDF3F9] text-xs font-mono font-bold text-[#22364D] tabular-nums">
                {swissPlan.orderedTeams.length} Active Teams · {swissPlan.pairs.length} Matches
                {swissPlan.byeTeam ? ' + 1 Bye' : ''}
              </span>
              {swissPlan.disqualifiedTeams.length > 0 && (
                <span className="px-2.5 py-1 rounded-md bg-[#FAEDEE] border border-[#EACCD0] text-xs font-mono font-bold text-[#8E3C45] tabular-nums">
                  {swissPlan.disqualifiedTeams.length} DQ Excluded
                </span>
              )}
            </div>
          </div>

          {/* AUTOMATIC EXCLUSION NOTICE FOR DISQUALIFIED TEAMS */}
          {swissPlan.disqualifiedTeams.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#FAEDEE]/80 border border-[#EACCD0] flex items-start gap-2.5 text-xs text-[#8E3C45]">
              <Ban className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">
                  {swissPlan.disqualifiedTeams.length} Disqualified Team
                  {swissPlan.disqualifiedTeams.length === 1 ? '' : 's'} Automatically Excluded from Round {swissPlan.nextRound}:
                </strong>{' '}
                {swissPlan.disqualifiedTeams.map((t) => `${t.name} (${t.shortCode})`).join(', ')}.
                {' '}Reinstate any team from the <strong>Teams &amp; Players</strong> tab if needed.
              </div>
            </div>
          )}

          {/* STRICT PREVIOUS-ROUND COMPLETION GATE */}
          {swissPlan.isBlockedByUnfinished && (
            <div className="p-4 rounded-xl bg-[#FAEDEE] border border-[#EACCD0] space-y-3">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#B4535C] mt-0.5 shrink-0" />
                <div className="text-xs text-[#8E3C45]">
                  <strong className="font-bold">
                    Swiss Round {swissPlan.nextRound} Locked: {swissPlan.unfinishedCount} previous round match
                    {swissPlan.unfinishedCount === 1 ? ' is' : 'es are'} still unfinished.
                  </strong>{' '}
                  Complete every match from Round {swissPlan.nextRound - 1} — award a Bye / Walkover if one team failed to report, or use <strong>DQ Both</strong> if neither team is available — before generating the next round.
                </div>
              </div>
              <div className="divide-y divide-[#EACCD0]/70 bg-white border border-[#EACCD0] rounded-lg overflow-hidden">
                {swissPlan.unfinishedMatches.map((um) => {
                  const u1 = teamById.get(um.team1Id);
                  const u2 = teamById.get(um.team2Id);
                  return (
                    <div
                      key={um.id}
                      className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="font-semibold text-[#26303D]">
                        <span className="font-mono text-[#64707E] mr-2">{um.matchNo}</span>
                        {u1?.name || 'Team 1'} vs {u2?.name || 'Team 2'}
                        <span className="ml-2 text-[11px] font-mono text-[#64707E] uppercase">
                          ({um.status})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenMatch(um.id)}
                          className="px-2.5 py-1 bg-[#2D4561] hover:bg-[#22364D] text-white rounded-md font-semibold cursor-pointer"
                        >
                          Open Sheet
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAwardWalkover(um, um.team1Id)}
                          className="px-2.5 py-1 bg-[#FCF6E6] hover:bg-[#F5E8C8] text-[#7F5E1E] border border-[#EBDCBA] rounded-md font-semibold cursor-pointer"
                          title={`Award Bye/Walkover to ${u1?.name || 'Team 1'}`}
                        >
                          Bye → {u1?.shortCode || 'T1'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAwardWalkover(um, um.team2Id)}
                          className="px-2.5 py-1 bg-[#FCF6E6] hover:bg-[#F5E8C8] text-[#7F5E1E] border border-[#EBDCBA] rounded-md font-semibold cursor-pointer"
                          title={`Award Bye/Walkover to ${u2?.name || 'Team 2'}`}
                        >
                          Bye → {u2?.shortCode || 'T2'}
                        </button>
                        {confirmDoubleDqMatchId === um.id ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleDisqualifyBothTeams(
                                um,
                                'Both teams unavailable — Double Disqualification'
                              )
                            }
                            className="px-2.5 py-1 bg-[#A6444E] hover:bg-[#8E3C45] text-white rounded-md font-semibold cursor-pointer"
                          >
                            Confirm DQ Both?
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDoubleDqMatchId(um.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FAEDEE] hover:bg-[#F4DDE0] text-[#8E3C45] border border-[#EACCD0] rounded-md font-semibold cursor-pointer"
                            title="Disqualify both teams if neither team is available (0 pts, excluded from next rounds)"
                          >
                            <Ban className="w-3 h-3" />
                            DQ Both
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PARALLEL 2-RING COURT & DAY SCHEDULE CONFIGURATION */}
          <div className="border border-[#E5E2D9] rounded-xl p-4 bg-[#FAF9F5] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#22364D] flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-[#C96A3B]" />
                Parallel Court Day Schedule (1 Full Court = 2 Parallel Rings)
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveSwissScheduleDefaults()}
                className="text-xs font-semibold text-[#2D4561] hover:underline cursor-pointer"
              >
                Save Schedule Defaults
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Match Date</label>
                <input
                  type="date"
                  value={rrDatePrefix}
                  onChange={(e) => setRrDatePrefix(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Start Time</label>
                <input
                  type="time"
                  value={swissStartTime}
                  onChange={(e) => setSwissStartTime(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Parallel Rings</label>
                <select
                  value={swissParallelCourts}
                  onChange={(e) => setSwissParallelCourts(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value={1}>1 Ring</option>
                  <option value={2}>2 Rings (Parallel)</option>
                  <option value={3}>3 Rings</option>
                  <option value={4}>4 Rings</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Planned Rounds</label>
                <select
                  value={swissTotalRounds}
                  onChange={(e) => setSwissTotalRounds(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {[2, 3, 4, 5, 6, 7].map((r) => (
                    <option key={r} value={r}>
                      {r} Rounds
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Slot (mins)</label>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={swissSlotMinutes}
                  onChange={(e) => setSwissSlotMinutes(Math.max(5, Number(e.target.value) || 15))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Round Break (m)</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={swissBreakMinutes}
                  onChange={(e) => setSwissBreakMinutes(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* RANDOMIZER / JUMBLE + ABSENT TEAMS + FORBIDDEN PAIRS CONTROLS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left: Randomizer & Absent Teams */}
            <div className="border border-[#E5E2D9] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#22364D]">
                    {swissPlan.nextRound === 1
                      ? 'Round 1 Randomizer (Jumble Draw)'
                      : `Round ${swissPlan.nextRound} Same-Points Randomizer`}
                  </h3>
                  <p className="text-[11px] text-[#64707E]">
                    {swissPlan.nextRound === 1
                      ? 'Shuffle teams randomly as many times as needed before locking Round 1.'
                      : 'Re-shuffle random matchups inside equal-point groups while avoiding rematches.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleJumbleTeams}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#2D4561] hover:bg-[#22364D] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Dices className="w-3.5 h-3.5 text-[#F6C4A6]" />
                  {swissPlan.nextRound === 1 ? 'Randomize / Jumble Teams' : 'Re-Shuffle Point Brackets'}
                  {shuffleCount > 0 ? ` (#${shuffleCount})` : ''}
                </button>
              </div>

              {swissPlan.nextRound === 1 && swissPlan.orderedTeams.length > 0 && (
                <div className="bg-[#FAF9F5] border border-[#E5E2D9] rounded-lg p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#64707E] mb-1.5">
                    Current Jumbled Draw Order ({swissPlan.orderedTeams.length} Teams)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {swissPlan.orderedTeams.map((t, i) => (
                      <span
                        key={t.id}
                        className="px-2 py-0.5 bg-white border border-[#E5E2D9] rounded text-[11px] font-medium text-[#26303D]"
                      >
                        <span className="font-mono text-[#7B8694] mr-1">{i + 1}.</span>
                        {t.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Pre-Draw Absent / No-Show Team Exclusions */}
              <div className="pt-1 border-t border-[#ECEAE2]">
                <button
                  type="button"
                  onClick={() => setShowAbsentPicker((v) => !v)}
                  className="flex items-center justify-between w-full text-xs font-semibold text-[#3C4B5C] hover:text-[#22364D] cursor-pointer py-1"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <UserX className="w-3.5 h-3.5 text-[#B88635]" />
                    Mark Team Absent / No-Show Before Draw
                    {absentTeamIds.length > 0 ? ` (${absentTeamIds.length} excluded)` : ''}
                  </span>
                  {showAbsentPicker ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                {showAbsentPicker && (
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto p-2 bg-[#FAF9F5] border border-[#E5E2D9] rounded-lg">
                    {teams
                      .filter((t) => !t.isDisqualified)
                      .map((t) => {
                        const isAbsent = absentTeamIds.includes(t.id);
                        return (
                          <label
                            key={t.id}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] cursor-pointer border ${
                              isAbsent
                                ? 'bg-[#FAEDEE] border-[#EACCD0] text-[#8E3C45] font-semibold'
                                : 'bg-white border-[#E5E2D9] text-[#3C4B5C]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isAbsent}
                              onChange={() => handleToggleAbsentTeam(t.id)}
                              className="rounded border-[#DCD8CD]"
                            />
                            <span className="truncate">{t.name}</span>
                          </label>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Forbidden Pairs Manager */}
            <div className="border border-[#E5E2D9] rounded-xl p-4 space-y-3">
              <div>
                <h3 className="text-xs font-bold text-[#22364D] flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-[#8E3C45]" />
                  Forbidden Pairs ({forbiddenPairs.length})
                </h3>
                <p className="text-[11px] text-[#64707E]">
                  Prevent specific teams (e.g. same-wing teams A1 &amp; A2) from being paired together.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <select
                  value={forbidTeamA}
                  onChange={(e) => setForbidTeamA(e.target.value)}
                  className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CD] rounded-lg"
                >
                  <option value="">Select Team A...</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  value={forbidTeamB}
                  onChange={(e) => setForbidTeamB(e.target.value)}
                  className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CD] rounded-lg"
                >
                  <option value="">Select Team B...</option>
                  {teams
                    .filter((t) => t.id !== forbidTeamA)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !forbidTeamA || !forbidTeamB}
                  onClick={() => void handleAddForbiddenPair()}
                  className="sm:col-span-2 px-3 py-1.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  Add
                </button>
              </div>

              {forbiddenPairs.length === 0 ? (
                <div className="text-[11px] text-[#7B8694]">
                  No forbidden pairs configured. All matchups allowed.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {forbiddenPairs.map((pair, idx) => {
                    const a = teamById.get(pair[0]);
                    const b = teamById.get(pair[1]);
                    return (
                      <span
                        key={`${pair[0]}-${pair[1]}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#FAEDEE] border border-[#EACCD0] rounded-md text-[11px] font-semibold text-[#8E3C45]"
                      >
                        {a?.name || 'Team'} × {b?.name || 'Team'}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRemoveForbiddenPair(idx)}
                          className="text-[#8E3C45]/75 hover:text-[#8E3C45] cursor-pointer"
                          aria-label="Remove forbidden pair"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* PROPOSED PAIRINGS WITH EXACT PARALLEL RING & TIME SLOTS */}
          {swissPlan.pairs.length > 0 ? (
            <div className="border border-[#E5E2D9] rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 bg-[#FAF9F5] border-b border-[#E5E2D9] text-xs font-semibold text-[#3C4B5C] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Proposed Swiss Round {swissPlan.nextRound} Matchups ({formatMinutesTo12Hour(swissNextRoundSlots.roundStartMin)} – {formatMinutesTo12Hour(swissNextRoundSlots.roundEndMin)})
                </span>
                <span className="font-mono text-[11px] text-[#64707E]">
                  {rrDatePrefix} · {swissParallelCourts} Parallel Ring{swissParallelCourts === 1 ? '' : 's'}
                </span>
              </div>
              <div className="divide-y divide-[#ECEAE2] text-xs">
                {swissPlan.pairs.map((p, idx) => {
                  const slot = swissNextRoundSlots.slots[idx];
                  return (
                    <div
                      key={`${p.team1.id}-${p.team2.id}`}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] font-bold text-[#64707E] tabular-nums">
                          R{swissPlan.nextRound}-M{String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-mono text-[11px] text-[#2D4561] bg-[#EDF3F9] border border-[#D5E2F0] px-2 py-0.5 rounded tabular-nums">
                          {slot?.timeLabel} · {slot?.courtName}
                        </span>
                        <span className="font-semibold text-[#26303D]">
                          {p.team1.name}{' '}
                          <span className="text-[#7B8694] font-mono text-[11px]">
                            ({p.team1Points} pts)
                          </span>
                          <span className="mx-1.5 text-[#7B8694]">vs</span>
                          {p.team2.name}{' '}
                          <span className="text-[#7B8694] font-mono text-[11px]">
                            ({p.team2Points} pts)
                          </span>
                        </span>
                      </div>
                      <div className="shrink-0">
                        {p.isForbidden ? (
                          <span className="text-[#8E3C45] font-semibold inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Forbidden Fallback
                          </span>
                        ) : p.isRematch ? (
                          <span className="text-[#7F5E1E] font-semibold">Rematch Fallback</span>
                        ) : (
                          <span className="text-[#2E624A] font-semibold">Fresh Matchup</span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {swissPlan.byeTeam && (
                  <div className="px-4 py-2.5 bg-[#FCF6E6] text-[#7F5E1E] flex items-center justify-between gap-2">
                    <div>
                      <strong>Official Bye (+{tournament.winPoints} pts):</strong>{' '}
                      {swissPlan.byeTeam.name} ({swissPlan.byeTeam.shortCode}) — automatically recorded as a Bye win for Round {swissPlan.nextRound}.
                    </div>
                    <span className="font-mono text-[11px] font-bold">R{swissPlan.nextRound}-BYE</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500">Add at least 2 active teams to generate Swiss pairings.</div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {swissPlan.nextRound > swissTotalRounds
                ? `Note: ${swissTotalRounds} planned Swiss rounds are already complete. You can still generate an extra round or proceed to Knockout.`
                : `Generating Round ${swissPlan.nextRound} of ${swissTotalRounds} planned Swiss rounds.`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAdminPanel('none')}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGenerateSwissRound}
                disabled={busy || swissPlan.pairs.length === 0 || swissPlan.isBlockedByUnfinished}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#C96A3B] hover:bg-[#B2592E] rounded-lg disabled:opacity-45 cursor-pointer"
              >
                {busy
                  ? 'Generating...'
                  : swissPlan.isBlockedByUnfinished
                  ? `Complete Round ${swissPlan.nextRound - 1} First`
                  : `Lock & Generate Swiss Round ${swissPlan.nextRound}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== ADMIN PANEL: KNOCKOUT SEMI-FINALS & FINAL ==================== */}
      {isAdmin && adminPanel === 'knockout' && (
        <div className="no-print bg-white border border-[#E5E2D9] rounded-xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-xl font-bold text-[#22364D] flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#C96A3B]" />
              Knockout Stage Generator (Semi-Finals & Grand Final)
            </h2>
            <p className="text-xs text-[#586573] mt-0.5">
              Seed Top 4 teams automatically from live standings into Semi-Finals, then generate the Championship Final & 3rd Place Playoff.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1">Knockout Date</label>
              <input
                type="date"
                value={rrDatePrefix}
                onChange={(e) => setRrDatePrefix(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DCD8CD] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1">Court / Ring</label>
              <input
                type="text"
                value={rrCourt}
                onChange={(e) => setRrCourt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DCD8CD] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Stage 1: Semi-Finals */}
            <div className="border border-[#E5E2D9] rounded-xl p-4 space-y-3 bg-[#FAF9F5]">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#22364D]">1. Semi-Finals</h3>
                {existingSemisCount > 0 && (
                  <span className="text-[11px] font-mono font-bold text-[#2E624A]">
                    {existingSemisCount} Scheduled
                  </span>
                )}
              </div>

              {semiPlan.mode === 'insufficient' ? (
                <p className="text-xs text-[#64707E]">{semiPlan.reason}</p>
              ) : (
                <div className="space-y-2">
                  {semiPlan.fixtures.map((sf) => (
                    <div
                      key={sf.stageLabel}
                      className="bg-white border border-[#E5E2D9] rounded-lg px-3 py-2 text-xs"
                    >
                      <div className="font-mono text-[10px] font-bold text-[#C96A3B] uppercase">
                        {sf.stageLabel}
                      </div>
                      <div className="font-semibold text-[#26303D] mt-0.5">
                        {sf.team1.name}{' '}
                        <span className="text-[#7B8694] font-normal">({sf.seed1Label})</span>
                        <span className="mx-1.5 text-[#7B8694]">vs</span>
                        {sf.team2.name}{' '}
                        <span className="text-[#7B8694] font-normal">({sf.seed2Label})</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {semiPlan.excludedDisqualifiedTeams.length > 0 && (
                <div className="px-3 py-2 rounded-lg bg-[#FAEDEE] border border-[#EACCD0] text-[11px] text-[#8E3C45]">
                  <span className="font-semibold">Excluded (DQ):</span>{' '}
                  {semiPlan.excludedDisqualifiedTeams.map((t) => t.name).join(', ')}
                </div>
              )}

              <button
                type="button"
                onClick={handleGenerateSemiFinals}
                disabled={busy || semiPlan.mode === 'insufficient' || existingSemisCount >= 2}
                className="w-full py-2 px-4 bg-[#2D4561] hover:bg-[#22364D] text-white text-xs font-semibold rounded-lg disabled:opacity-45 cursor-pointer"
              >
                {existingSemisCount >= 2 ? 'Semi-Finals Already Generated' : 'Generate Semi-Finals'}
              </button>
            </div>

            {/* Stage 2: Grand Final & 3rd Place */}
            <div className="border border-[#E5E2D9] rounded-xl p-4 space-y-3 bg-[#FAF9F5]">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#22364D]">2. Grand Final & 3rd Place</h3>
                {existingFinalExists && (
                  <span className="text-[11px] font-mono font-bold text-[#2E624A]">Scheduled</span>
                )}
              </div>

              {finalPlan.ready && finalPlan.finalMatch ? (
                <div className="space-y-2 text-xs">
                  {finalPlan.note && (
                    <div className="px-3 py-2 rounded-lg bg-[#FAEDEE] border border-[#EACCD0] text-[11px] text-[#8E3C45]">
                      {finalPlan.note}
                    </div>
                  )}
                  <div className="bg-white border border-[#E5E2D9] rounded-lg px-3 py-2">
                    <div className="font-mono text-[10px] font-bold text-[#C96A3B] uppercase">
                      Grand Final
                    </div>
                    <div className="font-semibold text-[#26303D] mt-0.5">
                      {finalPlan.finalMatch.team1.name} vs {finalPlan.finalMatch.team2.name}
                    </div>
                  </div>
                  {finalPlan.thirdPlaceMatch && (
                    <label className="flex items-center gap-2 text-xs text-[#4B5868] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={includeThirdPlace}
                        onChange={(e) => setIncludeThirdPlace(e.target.checked)}
                        className="rounded border-[#DFDDD4]"
                      />
                      Also create 3rd Place Playoff ({finalPlan.thirdPlaceMatch.team1.shortCode} vs{' '}
                      {finalPlan.thirdPlaceMatch.team2.shortCode})
                    </label>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#64707E]">{finalPlan.reason}</p>
              )}

              <button
                type="button"
                onClick={handleGenerateFinals}
                disabled={busy || !finalPlan.ready || existingFinalExists}
                className="w-full py-2 px-4 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-xs font-semibold rounded-lg disabled:opacity-45 cursor-pointer"
              >
                {existingFinalExists ? 'Grand Final Already Generated' : 'Generate Grand Final'}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setAdminPanel('none')}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Admin Panel: Upload CSV Fixtures */}
      {isAdmin && adminPanel === 'upload' && (
        <div className="no-print bg-white border border-[#E5E2D9] rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#22364D]">Upload Match Fixtures (CSV)</h2>
              <p className="text-xs text-[#64707E] mt-0.5">
                Upload a CSV file or paste rows below. Columns: Match No, Group, Team 1, Team 2, Date & Time, Court, Umpire, Judge, Timekeeper.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadCsvTemplate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#2D4561] bg-[#EDF3F9] hover:bg-[#E0EAF5] border border-[#D5E2F0] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV Template
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 border border-dashed border-[#DCD8CD] rounded-lg text-xs font-semibold text-[#3C4B5C] hover:bg-[#FAF9F5] cursor-pointer">
              <Upload className="w-4 h-4 text-[#C96A3B]" />
              Choose .CSV File
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={handleCsvFileUpload}
                className="hidden"
              />
            </label>
            <span className="text-xs text-[#7B8694]">or paste CSV lines directly below</span>
          </div>

          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setParsedRows(parseFixturesCsv(e.target.value, teams, groups));
            }}
            placeholder="M-05,Group A,Team Alpha,Team Beta,2026-11-21 | 11:30 AM,Court 1 - Ring A,Referee 1,Judge 1,TK 1"
            className="w-full px-3.5 py-2.5 text-xs font-mono border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
          />

          {parsedRows.length > 0 && (
            <div className="border border-[#E5E2D9] rounded-lg overflow-hidden">
              <div className="px-4 py-2 bg-[#FAF9F5] border-b border-[#E5E2D9] text-xs font-semibold text-[#3C4B5C] flex items-center justify-between">
                <span>Preview ({parsedRows.filter((r) => !r.error).length} valid / {parsedRows.length} total)</span>
                <button
                  type="button"
                  onClick={handleImportParsedFixtures}
                  disabled={busy || parsedRows.every((r) => Boolean(r.error))}
                  className="px-4 py-1.5 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-xs font-semibold rounded-md disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Importing...' : 'Import Valid Fixtures'}
                </button>
              </div>
              <div className="divide-y divide-[#ECEAE2] max-h-56 overflow-y-auto text-xs">
                {parsedRows.map((r, i) => (
                  <div key={i} className="px-4 py-2 flex items-center justify-between gap-4">
                    <div className="truncate">
                      <span className="font-mono font-bold mr-2">{r.matchNo}</span>
                      <span className="font-semibold">{r.team1Name} vs {r.team2Name}</span>
                      <span className="text-[#64707E] ml-2">· {r.scheduledAt} · {r.court}</span>
                    </div>
                    {r.error ? (
                      <span className="text-[#8E3C45] font-medium shrink-0">{r.error}</span>
                    ) : (
                      <span className="text-[#2E624A] font-semibold shrink-0">Ready</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Admin Panel: Auto-Generate Round-Robin */}
      {isAdmin && adminPanel === 'roundrobin' && (
        <div className="no-print bg-white border border-[#E5E2D9] rounded-xl p-6 space-y-4">
          <h2 className="text-xl font-bold text-[#22364D]">Generate Round-Robin Fixtures</h2>
          <p className="text-xs text-[#586573]">
            Automatically pairs every team against every other team in its group using the standard round-robin schedule.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1">Target Scope</label>
              <select
                value={effectiveRrScope}
                onChange={(e) => setRrGroupId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DCD8CD] rounded-lg bg-white"
              >
                {groups.length > 0 && <option value="all_groups">All Groups Separately</option>}
                <option value="all_teams">All Teams Combined (Single Pool)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Only {g.name} ({teams.filter((t) => t.groupId === g.id && !t.isDisqualified).length} active teams)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1">Match Date</label>
              <input
                type="date"
                value={rrDatePrefix}
                onChange={(e) => setRrDatePrefix(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DCD8CD] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1">Default Court / Ring</label>
              <input
                type="text"
                value={rrCourt}
                onChange={(e) => setRrCourt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#DCD8CD] rounded-lg"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[#3C4B5C] cursor-pointer">
              <input
                type="checkbox"
                checked={rrSkipExisting}
                onChange={(e) => setRrSkipExisting(e.target.checked)}
                className="rounded border-[#DCD8CD]"
              />
              Skip already scheduled team pairs
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAdminPanel('none')}
                className="px-4 py-2 text-xs font-medium text-[#586573] hover:bg-[#F2F0EA] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGenerateRoundRobin}
                disabled={busy}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#C96A3B] hover:bg-[#B2592E] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {busy
                  ? 'Generating...'
                  : `Generate ${rrPlan.planned.length} Match${rrPlan.planned.length === 1 ? '' : 'es'}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Panel: Manual Single Fixture */}
      {isAdmin && adminPanel === 'manual' && (
        <form onSubmit={handleManualCreate} className="no-print bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-xl font-bold text-slate-900">Schedule New Match Fixture</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Match No.</label>
              <input
                type="text"
                required
                maxLength={24}
                value={matchNo}
                onChange={(e) => setMatchNo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                placeholder="M-01"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stage</label>
              <select
                value={fixtureStage}
                onChange={(e) => setFixtureStage(e.target.value as MatchStage)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="group">Group / League</option>
                <option value="swiss">Swiss Round</option>
                <option value="semifinal">Semi-Final</option>
                <option value="third_place">3rd Place Playoff</option>
                <option value="final">Grand Final</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Group</label>
              <select
                value={fixtureGroupId}
                disabled={isKnockoutStage(fixtureStage)}
                onChange={(e) => setFixtureGroupId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:opacity-50"
              >
                <option value="">Auto / None</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date & Time</label>
              <input
                type="text"
                required
                maxLength={64}
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="2026-11-21 | 10:00 AM"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Court / Ring</label>
              <input
                type="text"
                required
                maxLength={80}
                value={court}
                onChange={(e) => setCourt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Court 1 - Ring A"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Team 1 (1st Half)</label>
              <select
                required
                value={team1Id}
                onChange={(e) => setTeam1Id(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Team 1...</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id} disabled={Boolean(t.isDisqualified)}>
                    {t.name} ({t.shortCode}){t.isDisqualified ? ' [DQ - Excluded]' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Team 2 (2nd Half)</label>
              <select
                required
                value={team2Id}
                onChange={(e) => setTeam2Id(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Team 2...</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id} disabled={Boolean(t.isDisqualified)}>
                    {t.name} ({t.shortCode}){t.isDisqualified ? ' [DQ - Excluded]' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stage Label (Optional)</label>
              <input
                type="text"
                maxLength={60}
                value={fixtureStageLabel}
                onChange={(e) => setFixtureStageLabel(e.target.value)}
                placeholder="e.g., Semi-Final 1"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input
              type="text"
              maxLength={80}
              value={umpireName}
              onChange={(e) => setUmpireName(e.target.value)}
              placeholder="Umpire (Whistle)"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              maxLength={80}
              value={judgeName}
              onChange={(e) => setJudgeName(e.target.value)}
              placeholder="Scoring Judge"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              maxLength={80}
              value={timekeeperName}
              onChange={(e) => setTimekeeperName(e.target.value)}
              placeholder="Timekeeper"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdminPanel('none')}
              className="px-4 py-2 text-xs font-medium text-[#586573] hover:bg-[#F2F0EA] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#C96A3B] hover:bg-[#B2592E] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Creating...' : 'Save Fixture'}
            </button>
          </div>
        </form>
      )}

      {/* ==================== EVENT DAY PARALLEL TIMETABLE STRIP (SCREEN PREVIEW) ==================== */}
      {isSwiss && (
        <div className="no-print bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-[#EDF3F9]/65">
            <button
              type="button"
              onClick={() => setShowDayTimetable((v) => !v)}
              className="flex items-center gap-2 text-left cursor-pointer"
            >
              <CalendarClock className="w-4 h-4 text-[#C96A3B] shrink-0" />
              <div className="text-xs">
                <span className="font-bold text-[#22364D]">
                  Match-Day Parallel Timetable ({rrDatePrefix})
                </span>
                <span className="text-[#4B5868] ml-2 font-mono tabular-nums">
                  {formatMinutesTo12Hour(parseHHMMToMinutes(swissStartTime, 450))} Start · {swissTotalRounds} Swiss Rounds · {swissParallelCourts} Parallel Rings
                </span>
              </div>
              {showDayTimetable ? (
                <ChevronUp className="w-4 h-4 text-[#64707E]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#64707E]" />
              )}
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  try {
                    exportSchedulePdf({
                      tournament,
                      groups,
                      teams,
                      matches: filteredMatches,
                      scheduleOverrides: {
                        dateStr: rrDatePrefix || tournament.startDate,
                        dailyStartTime: swissStartTime,
                        totalRounds: swissTotalRounds,
                        parallelCourts: swissParallelCourts,
                        slotDurationMinutes: swissSlotMinutes,
                        roundBreakMinutes: swissBreakMinutes,
                      },
                    });
                    setPdfDownloaded(true);
                    setNotice('Schedule PDF downloaded! Ready to print or share with teams.');
                    window.setTimeout(() => setPdfDownloaded(false), 2600);
                  } catch (err) {
                    setErrorMsg(formatErr(err, 'Could not generate Schedule PDF'));
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  pdfDownloaded
                    ? 'bg-[#3B7A5E] text-white'
                    : 'text-white bg-[#2D4561] hover:bg-[#22364D]'
                }`}
              >
                {pdfDownloaded ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    PDF Downloaded
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 text-[#F6C4A6]" />
                    Download Schedule PDF
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                title="Direct browser print (for standalone desktop/mobile tabs)"
                aria-label="Direct browser print"
                className="p-1.5 text-[#4B5868] bg-white hover:bg-[#F2F0EA] border border-[#DFDDD4] rounded-lg transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showDayTimetable && (
            <div className="p-4 border-t border-[#E5E2D9] overflow-x-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {eventDayTimetable.map((plan) => (
                  <div
                    key={plan.roundNumber}
                    className="border border-[#E5E2D9] rounded-lg p-3 bg-[#FAF9F5] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#E5E2D9] pb-1.5">
                      <span className="text-xs font-bold text-[#22364D]">
                        Swiss Round {plan.roundNumber}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#C96A3B] tabular-nums">
                        {plan.startTimeLabel} – {plan.endTimeLabel}
                      </span>
                    </div>
                    <div className="space-y-1 text-[11px]">
                      {plan.waves.map((w) => (
                        <div key={w.waveNumber} className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[#26303D] tabular-nums">
                            {w.timeLabel}
                          </span>
                          <span className="text-[#4B5868] truncate">
                            {w.courts.map((c) => c.replace('Court 1 - ', '')).join(' & ')}
                          </span>
                        </div>
                      ))}
                      {plan.hasBye && (
                        <div className="text-[10px] text-[#7F5E1E] pt-1">
                          + 1 Official Bye (odd team count)
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== FILTER BAR (SCREEN ONLY) ==================== */}
      <div className="no-print flex flex-col gap-2.5 sm:gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#ECEAE2] rounded-lg overflow-x-auto no-scrollbar">
              {(['all', 'live', 'scheduled', 'completed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] ${
                    statusFilter === st
                      ? 'bg-white text-[#22364D] shadow-xs'
                      : 'text-[#64707E] hover:text-[#22364D]'
                  }`}
                >
                  {st === 'all' ? 'All' : st === 'live' ? 'Live' : st === 'scheduled' ? 'Upcoming' : 'Completed'}
                </button>
              ))}
            </div>

            {followedTeamId && teamById.has(followedTeamId) && (
              <button
                type="button"
                onClick={() => setOnlyMyTeam((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] ${
                  onlyMyTeam
                    ? 'bg-[#2D4561] text-white border-[#2D4561]'
                    : 'bg-[#FBF1E8] text-[#A85932] border-[#EFD9C4] hover:bg-[#F7E5D5]'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${onlyMyTeam ? 'fill-[#F6C4A6] text-[#F6C4A6]' : 'fill-[#C96A3B] text-[#C96A3B]'}`} />
                My Team ({teamById.get(followedTeamId)?.shortCode})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none min-w-[175px]">
              <Search className="w-3.5 h-3.5 text-[#7A8694] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search team, match, court..."
                aria-label="Search fixtures by team, match number, or court"
                className="w-full sm:w-52 pl-8 pr-7 py-2 text-xs bg-white border border-[#DFDDD4] rounded-lg text-[#26303D] placeholder:text-[#8A94A0] focus:outline-none focus:border-[#2D4561]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear fixture search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7A8694] hover:text-[#22364D] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                try {
                  exportSchedulePdf({
                    tournament,
                    groups,
                    teams,
                    matches: filteredMatches,
                    scheduleOverrides: {
                      dateStr: rrDatePrefix || tournament.startDate,
                      dailyStartTime: swissStartTime,
                      totalRounds: swissTotalRounds,
                      parallelCourts: swissParallelCourts,
                      slotDurationMinutes: swissSlotMinutes,
                      roundBreakMinutes: swissBreakMinutes,
                    },
                  });
                  setPdfDownloaded(true);
                  setNotice('Schedule PDF downloaded! Ready to print or share with teams.');
                  window.setTimeout(() => setPdfDownloaded(false), 2600);
                } catch (err) {
                  setErrorMsg(formatErr(err, 'Could not generate Schedule PDF'));
                }
              }}
              title="Download printable official event-day schedule & fixtures as PDF"
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                pdfDownloaded
                  ? 'bg-[#3B7A5E] text-white border-[#3B7A5E]'
                  : 'text-[#26303D] bg-white hover:bg-[#F2F0EA] border-[#DFDDD4]'
              }`}
            >
              {pdfDownloaded ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  PDF Saved
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 text-[#2D4561]" />
                  Download PDF
                </>
              )}
            </button>

            {matches.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportFullTournamentCsv({ tournament, groups, teams, players, matches })
                }
                title="Export full tournament standings, results, and match shot statistics as CSV"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#26303D] bg-white hover:bg-[#F2F0EA] border border-[#DFDDD4] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#C96A3B]" />
                Export CSV
              </button>
            )}

            {liveMatchesCount >= 2 && (
              <button
                type="button"
                onClick={onOpenAllLiveMatches}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 text-[#F6C4A6]" />
                Open All {liveMatchesCount} Live Side-by-Side
              </button>
            )}

            {(groups.length > 0 || hasKnockoutMatches || swissRoundNumbers.length > 1) && (
              <select
                aria-label="Filter by round, group, or stage"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="w-full sm:w-auto px-3 py-2 text-xs font-medium bg-white border border-[#DFDDD4] rounded-lg text-[#26303D]"
              >
                <option value="all">All Matches</option>
                {isSwiss &&
                  swissRoundNumbers.map((r) => (
                    <option key={`round:${r}`} value={`round:${r}`}>
                      Swiss Round {r}
                    </option>
                  ))}
                {hasKnockoutMatches && <option value="knockout">Knockout Stage Only</option>}
                {!isSwiss &&
                  groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
        </div>
      </div>

      {/* ==================== SCREEN-ONLY INTERACTIVE MATCH CARDS ==================== */}
      <div className="no-print">
        {filteredMatches.length === 0 ? (
          <div className="bg-white border border-[#E5E2D9] rounded-xl p-12 text-center">
            <ClipboardList className="w-8 h-8 text-[#B8B4A8] mx-auto mb-3" />
            <h3 className="text-lg font-bold text-[#22364D] mb-1">No Fixtures Match Filter</h3>
            <p className="text-xs text-[#64707E]">
              {searchQuery || onlyMyTeam
                ? 'Try clearing your search or turning off the My Team filter to see all fixtures.'
                : isAdmin
                ? 'Open "Swiss Round" above to randomize & draw Round 1, or click "Download Schedule PDF" to share the parallel court day timetable.'
                : 'No matches scheduled in this category yet.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredMatches.map((m) => {
              const isBye = Boolean(m.isBye || m.team2Id === '__BYE__');
              const isDoubleDq = Boolean(m.isDoubleDisqualification);
              const t1 = teamById.get(m.team1Id);
              const t2 = isBye ? undefined : teamById.get(m.team2Id);
              const grp = groupById.get(m.groupId);
              const isLive = m.status === 'live' || m.status === 'tiebreak';
              const isCompleted = m.status === 'completed';
              const knockout = isKnockoutStage(m.stage);
              const metaLabel =
                m.stageLabel || grp?.name || (m.stage === 'swiss' ? `Swiss R${m.roundNumber}` : '');

              const effectiveWinnerId = isCompleted && !isDoubleDq
                ? m.winnerTeamId ||
                  (m.team1TotalScore > m.team2TotalScore
                    ? m.team1Id
                    : m.team2TotalScore > m.team1TotalScore
                    ? m.team2Id
                    : '')
                : '';
              const t1Won = Boolean(effectiveWinnerId && effectiveWinnerId === m.team1Id);
              const t2Won = Boolean(effectiveWinnerId && effectiveWinnerId === m.team2Id);
              const hasOutcome = isCompleted && !isBye && !isDoubleDq && (t1Won || t2Won);

              const cardSurface = isBye
                ? 'bg-[#FCF6E6]/65 border-[#EBDCBA]'
                : isDoubleDq
                ? 'bg-[#FAEDEE]/70 border-[#EACCD0]'
                : isLive
                ? 'bg-[#FBF1E8] border-[#EFD9C4] hover:border-[#E2C2A6]'
                : isCompleted
                ? 'bg-[#EAF3EE]/60 border-[#CCE0D4] hover:border-[#B6D3C2]'
                : knockout
                ? 'bg-[#EDF3F9]/55 border-[#C4D7EA]'
                : 'bg-white border-[#E5E2D9] hover:border-[#CFCBBF]';

              const footerBorder = isDoubleDq
                ? 'border-[#EACCD0]'
                : isLive
                ? 'border-[#EFD9C4]'
                : isCompleted
                ? 'border-[#CCE0D4]'
                : 'border-[#ECEAE2]';

              return (
                <div
                  key={m.id}
                  className={`border rounded-xl p-4 sm:p-5 transition-colors flex flex-col justify-between gap-3 sm:gap-4 ${cardSurface}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-2.5">
                      <span className="font-mono font-semibold text-slate-700 truncate">
                        {m.matchNo}
                        {metaLabel ? ` · ${metaLabel}` : ''}
                      </span>
                      <span
                        className={`font-semibold shrink-0 ${
                          isBye
                            ? 'text-[#8F6B3E]'
                            : isDoubleDq
                            ? 'text-[#8E3C45]'
                            : m.walkoverReason
                            ? 'text-[#8F6B3E]'
                            : isLive
                            ? 'text-[#B45B2A]'
                            : isCompleted
                            ? 'text-[#3B6A56]'
                            : 'text-slate-500'
                        }`}
                      >
                        {isBye
                          ? 'OFFICIAL BYE'
                          : isDoubleDq
                          ? 'BOTH DQ'
                          : m.walkoverReason
                          ? 'BYE / WALKOVER'
                          : m.status === 'live'
                          ? `LIVE · H${m.activeHalf}`
                          : m.status === 'tiebreak'
                          ? 'TIE-BREAK'
                          : isCompleted
                          ? 'FINAL'
                          : 'SCHEDULED'}
                      </span>
                    </div>

                    <div className="grid grid-cols-11 items-center gap-1.5 sm:gap-2 py-1.5">
                      <div
                        className={`col-span-4 min-w-0 rounded-lg transition-colors ${
                          isDoubleDq
                            ? 'bg-[#F5E0E3]/70 px-2.5 py-1.5'
                            : hasOutcome
                            ? t1Won
                              ? 'bg-[#E3EEE8] px-2.5 py-1.5'
                              : 'bg-[#ECEFF1] px-2.5 py-1.5'
                            : ''
                        }`}
                      >
                        <div
                          className={`font-display text-lg sm:text-xl font-bold truncate ${
                            isDoubleDq || t1?.isDisqualified
                              ? 'text-[#8E3C45] line-through'
                              : hasOutcome
                              ? t1Won
                                ? 'text-[#1F4736]'
                                : 'text-[#7A848C]'
                              : 'text-slate-900'
                          }`}
                        >
                          {t1?.name || 'Team 1'}
                        </div>
                        <div
                          className={`text-[11px] sm:text-xs font-mono truncate ${
                            isDoubleDq || t1?.isDisqualified
                              ? 'text-[#8E3C45] font-semibold'
                              : hasOutcome
                              ? t1Won
                                ? 'text-[#3B6A56] font-semibold'
                                : 'text-[#949DA6]'
                              : 'text-slate-500'
                          }`}
                        >
                          {t1?.shortCode || 'T1'}
                          {isDoubleDq || t1?.isDisqualified
                            ? ' · DQ'
                            : t1Won
                            ? isBye
                              ? ' · BYE WIN'
                              : ' · WIN'
                            : ''}
                        </div>
                      </div>

                      <div className="col-span-3 text-center">
                        <div
                          className={`font-mono text-xl sm:text-2xl font-bold tabular-nums ${
                            isDoubleDq
                              ? 'text-[#8E3C45]'
                              : isLive
                              ? 'text-[#9A4E24]'
                              : 'text-slate-900'
                          }`}
                        >
                          {isBye ? (
                            'BYE'
                          ) : isDoubleDq ? (
                            'DQ'
                          ) : m.walkoverReason ? (
                            'W/O'
                          ) : m.status === 'scheduled' ? (
                            'vs'
                          ) : hasOutcome ? (
                            <span className="inline-flex items-center justify-center gap-1">
                              <span
                                className={
                                  t1Won ? 'text-[#1F4736] font-bold' : 'text-[#8D969E] font-medium'
                                }
                              >
                                {m.team1TotalScore}
                              </span>
                              <span className="text-slate-300">-</span>
                              <span
                                className={
                                  t2Won ? 'text-[#1F4736] font-bold' : 'text-[#8D969E] font-medium'
                                }
                              >
                                {m.team2TotalScore}
                              </span>
                            </span>
                          ) : (
                            `${m.team1TotalScore} - ${m.team2TotalScore}`
                          )}
                        </div>
                        {isDoubleDq && (
                          <div className="text-[10px] font-mono font-semibold text-[#8E3C45] tabular-nums">
                            0 PTS EACH
                          </div>
                        )}
                        {!isDoubleDq && (m.team1ExtraScore > 0 || m.team2ExtraScore > 0) && (
                          <div className="text-[10px] sm:text-[11px] font-mono text-[#B45B2A] tabular-nums">
                            TB +{m.team1ExtraScore}/+{m.team2ExtraScore}
                          </div>
                        )}
                      </div>

                      <div
                        className={`col-span-4 text-right min-w-0 rounded-lg transition-colors ${
                          isDoubleDq
                            ? 'bg-[#F5E0E3]/70 px-2.5 py-1.5'
                            : hasOutcome
                            ? t2Won
                              ? 'bg-[#E3EEE8] px-2.5 py-1.5'
                              : 'bg-[#ECEFF1] px-2.5 py-1.5'
                            : ''
                        }`}
                      >
                        <div
                          className={`font-display text-lg sm:text-xl font-bold truncate ${
                            isDoubleDq || (!isBye && t2?.isDisqualified)
                              ? 'text-[#8E3C45] line-through'
                              : hasOutcome
                              ? t2Won
                                ? 'text-[#1F4736]'
                                : 'text-[#7A848C]'
                              : 'text-slate-900'
                          }`}
                        >
                          {isBye ? 'No Opponent' : t2?.name || 'Team 2'}
                        </div>
                        <div
                          className={`text-[11px] sm:text-xs font-mono truncate ${
                            isDoubleDq || (!isBye && t2?.isDisqualified)
                              ? 'text-[#8E3C45] font-semibold'
                              : hasOutcome
                              ? t2Won
                                ? 'text-[#3B6A56] font-semibold'
                                : 'text-[#949DA6]'
                              : 'text-slate-500'
                          }`}
                        >
                          {isDoubleDq || (!isBye && t2?.isDisqualified)
                            ? 'DQ · '
                            : t2Won
                            ? 'WIN · '
                            : ''}
                          {isBye ? `+${tournament.winPoints} PTS` : t2?.shortCode || 'T2'}
                        </div>
                      </div>
                    </div>

                    {m.walkoverReason && (
                      <div
                        className={`mt-1.5 px-2.5 py-1.5 rounded text-[11px] border flex flex-wrap items-center justify-between gap-2 ${
                          isDoubleDq
                            ? 'bg-[#FAEDEE] border-[#EACCD0] text-[#8E3C45]'
                            : 'bg-[#F7F2E8] border-[#E5D9C5] text-[#6E5434]'
                        }`}
                      >
                        <span>{m.walkoverReason}</span>
                        {isAdmin && !isBye && !isDoubleDq && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleClearWalkoverByPoints(m)}
                            className="px-2 py-1 bg-[#3B7A5E] hover:bg-[#2F664D] text-white text-[10px] font-semibold rounded cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            {m.team1TotalScore > 0 || m.team2TotalScore > 0
                              ? `Use Score Winner (${m.team1TotalScore}–${m.team2TotalScore})`
                              : 'Clear Walkover'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* INLINE NO-SHOW / AWARD BYE / DOUBLE-DISQUALIFICATION BAR */}
                    {isAdmin && walkoverMatchId === m.id && !isBye && (
                      <div className="mt-2.5 rounded-lg border border-[#EBDCBA] overflow-hidden">
                        <div className="p-2.5 bg-[#FCF6E6] space-y-2">
                          <div className="text-[11px] font-semibold text-[#7F5E1E]">
                            One team absent? Award Bye / Walkover win to the present team:
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAwardWalkover(m, m.team1Id)}
                              className="px-2.5 py-1.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-[11px] font-semibold rounded-md cursor-pointer"
                            >
                              Award Bye to {t1?.name || 'Team 1'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAwardWalkover(m, m.team2Id)}
                              className="px-2.5 py-1.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-[11px] font-semibold rounded-md cursor-pointer"
                            >
                              Award Bye to {t2?.name || 'Team 2'}
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 bg-[#FAEDEE] border-t border-[#EACCD0] space-y-2">
                          <div className="text-[11px] font-semibold text-[#8E3C45] flex items-center gap-1.5">
                            <Ban className="w-3.5 h-3.5 shrink-0" />
                            Both teams unavailable? Disqualify both teams (0 pts each; excluded from next rounds):
                          </div>
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                            <input
                              type="text"
                              maxLength={160}
                              value={doubleDqReason}
                              onChange={(e) => setDoubleDqReason(e.target.value)}
                              placeholder="Reason for double disqualification..."
                              aria-label="Double disqualification reason"
                              className="flex-1 px-2.5 py-1.5 text-[11px] bg-white border border-[#EACCD0] rounded-md text-[#26303D] focus:outline-none focus:border-[#A6444E]"
                            />
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDisqualifyBothTeams(m, doubleDqReason)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#A6444E] hover:bg-[#8E3C45] text-white text-[11px] font-semibold rounded-md cursor-pointer disabled:opacity-50"
                              >
                                <Ban className="w-3 h-3" />
                                {busy ? 'Saving...' : 'Disqualify Both'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setWalkoverMatchId('')}
                                className="px-2.5 py-1.5 text-[11px] font-medium text-[#586573] bg-white border border-[#E5E2D9] hover:bg-[#F2F0EA] rounded-md cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className={`flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-xs text-[#64707E] ${footerBorder}`}>
                    <span className="truncate min-w-0 flex-1">
                      {m.scheduledAt} · {m.court}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isBye && (
                        <>
                          {/* Big Screen Courtside Display */}
                          <button
                            type="button"
                            onClick={() => onOpenBigScreen(m.id)}
                            title="Open Courtside Big-Screen Scoreboard"
                            aria-label={`Open big screen for ${m.matchNo}`}
                            className="p-2 rounded-lg bg-[#F2F0EA] hover:bg-[#E7E4DC] text-[#3C4B5C] transition-colors cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                          >
                            <Monitor className="w-4 h-4" />
                          </button>

                          {/* Download Individual Match Statistics CSV */}
                          <button
                            type="button"
                            onClick={() =>
                              exportSingleMatchCsv({
                                tournament,
                                match: m,
                                group: grp || null,
                                teams,
                              })
                            }
                            title={`Export ${m.matchNo} Statistics CSV`}
                            aria-label={`Export CSV statistics for ${m.matchNo}`}
                            className="p-2 rounded-lg bg-[#F2F0EA] hover:bg-[#E7E4DC] text-[#3C4B5C] transition-colors cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </>
                      )}

                      {/* Admin No-Show / Award Bye / Double-DQ trigger on unfinished matches */}
                      {isAdmin && !isBye && m.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId('');
                            setConfirmResetId('');
                            setDoubleDqReason('Both teams unavailable — Double Disqualification');
                            setWalkoverMatchId((prev) => (prev === m.id ? '' : m.id));
                          }}
                          title="Award Bye / Walkover or Disqualify Both teams if unavailable"
                          className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer min-h-[38px] ${
                            walkoverMatchId === m.id
                              ? 'bg-[#B88635] text-white'
                              : 'bg-[#FCF6E6] hover:bg-[#F5E8C8] text-[#7F5E1E] border border-[#EBDCBA]'
                          }`}
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Bye / DQ</span>
                        </button>
                      )}

                      {/* Copy WhatsApp Summary for Completed Matches */}
                      {m.status === 'completed' && !isBye && (
                        <button
                          type="button"
                          onClick={() => void handleCopySummary(m)}
                          title="Copy WhatsApp Match Summary"
                          className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer min-h-[38px] ${
                            copiedMatchId === m.id
                              ? 'bg-[#EAF3EE] text-[#2E624A]'
                              : 'bg-[#F2F0EA] hover:bg-[#E7E4DC] text-[#3C4B5C]'
                          }`}
                        >
                          {copiedMatchId === m.id ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Share2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Share</span>
                            </>
                          )}
                        </button>
                      )}

                      {/* Add Side-by-Side when another match is already open */}
                      {!isBye && activeMatchIds.length > 0 && !activeMatchIdSet.has(m.id) && (
                        <button
                          type="button"
                          onClick={() => onAddMatchSideBySide(m.id)}
                          title="Open this match side-by-side with your currently active score sheet"
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#EDF3F9] hover:bg-[#E0EAF5] border border-[#D5E2F0] text-[#2D4561] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
                        >
                          <Columns2 className="w-3.5 h-3.5 text-[#C96A3B]" />
                          <span className="hidden sm:inline">Split</span>
                        </button>
                      )}

                      {/* Open Match / Live Scoring */}
                      {!isBye && (
                        <button
                          type="button"
                          onClick={() => onOpenMatch(m.id)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] ${
                            isAdmin && m.status !== 'completed'
                              ? 'bg-[#C96A3B] hover:bg-[#B2592E] text-white'
                              : 'bg-[#2D4561] hover:bg-[#22364D] text-white'
                          }`}
                        >
                          <Play className="w-3 h-3" />
                          {activeMatchIdSet.has(m.id)
                            ? 'Open Court'
                            : isAdmin
                            ? m.status === 'scheduled'
                              ? 'Start Match'
                              : m.status === 'completed'
                              ? 'Review / Edit'
                              : 'Resume Scoring'
                            : isLive
                            ? 'Watch Live'
                            : 'View Sheet'}
                        </button>
                      )}

                      {/* Admin Reset / Restart Match */}
                      {isAdmin && !isBye && m.status !== 'scheduled' && (
                        confirmResetId === m.id ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResetMatch(m)}
                            className="px-2.5 py-1.5 text-[11px] font-semibold bg-[#B88635] hover:bg-[#9F722B] text-white rounded-lg cursor-pointer whitespace-nowrap min-h-[34px]"
                          >
                            Reset 0-0?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId('');
                              setWalkoverMatchId('');
                              setConfirmResetId(m.id);
                            }}
                            title={`Reset / Restart match ${m.matchNo}`}
                            aria-label={`Reset match ${m.matchNo}`}
                            className="p-1.5 text-[#7A8694] hover:text-[#B88635] transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )
                      )}

                      {/* Admin Delete Fixture */}
                      {isAdmin && (
                        confirmDeleteId === m.id ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteMatch(m.id);
                              setConfirmDeleteId('');
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-semibold bg-[#B4535C] hover:bg-[#9C444C] text-white rounded-lg cursor-pointer whitespace-nowrap min-h-[34px]"
                          >
                            Confirm?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmResetId('');
                              setWalkoverMatchId('');
                              setConfirmDeleteId(m.id);
                            }}
                            aria-label={`Delete match ${m.matchNo}`}
                            className="p-1.5 text-[#7A8694] hover:text-[#B4535C] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ==================== PRINT-ONLY PROFESSIONAL SCHEDULE & FIXTURES REPORT ==================== */}
      <div className="hidden print:block space-y-5">
        <PrintReportHeader
          tournament={tournament}
          reportTitle="Official Match Schedule & Fixtures"
          reportSubtitle={
            isSwiss
              ? `${swissTotalRounds}-Round Swiss Format · ${swissParallelCourts} Parallel Rings`
              : 'Tournament Fixtures & Results'
          }
          metaItems={[
            { label: 'Event Date', value: rrDatePrefix || tournament.startDate },
            {
              label: 'Start Time',
              value: formatMinutesTo12Hour(parseHHMMToMinutes(swissStartTime, 450)),
            },
            { label: 'Venue', value: tournament.venue || 'Main Basketball Court' },
            {
              label: 'Court Setup',
              value: `${swissParallelCourts} Parallel Rings (${swissSlotMinutes}m slots · ${swissBreakMinutes}m break)`,
            },
            { label: 'Teams', value: String(teams.length) },
            { label: 'Fixtures Scheduled', value: String(filteredMatches.length) },
          ]}
        />

        {/* Planned Parallel-Ring Event Day Timetable (Shareable with all teams) */}
        {isSwiss && (
          <section className="print-section print-avoid-break">
            <h2 className="font-display text-[13pt] font-bold text-[#0F172A] mb-1.5 print-keep-with-next">
              Official Event-Day Court Timetable ({rrDatePrefix} · Reporting Time: {formatMinutesTo12Hour(parseHHMMToMinutes(swissStartTime, 450) - 15)})
            </h2>
            <p className="text-[8.5pt] text-slate-600 mb-2">
              All {swissTotalRounds} Swiss rounds run consecutively on 1 full-size basketball court using {swissParallelCourts} parallel shooting rings (Court 1 - Ring A &amp; Court 1 - Ring B). Round 2+ pairings are drawn immediately after the previous round finishes based on equal points.
            </p>
            <table className="print-report-table w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-[#0F172A] text-[8.5pt] font-bold uppercase tracking-wide border-y border-slate-400">
                  <th className="px-2.5 py-1.5">Swiss Round</th>
                  <th className="px-2.5 py-1.5">Time Window</th>
                  <th className="px-2.5 py-1.5">Parallel Waves (Ring A &amp; Ring B)</th>
                  <th className="px-2.5 py-1.5 text-center">Matches</th>
                  <th className="px-2.5 py-1.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[8.5pt]">
                {eventDayTimetable.map((plan) => (
                  <tr key={plan.roundNumber}>
                    <td className="px-2.5 py-1.5 font-bold text-[#0F172A] whitespace-nowrap">
                      Round {plan.roundNumber}
                    </td>
                    <td className="px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap font-semibold">
                      {plan.startTimeLabel} – {plan.endTimeLabel}
                    </td>
                    <td className="px-2.5 py-1.5 font-mono text-[8pt]">
                      {plan.waves
                        .map(
                          (w) =>
                            `Wave ${w.waveNumber} (${w.timeLabel}): ${w.courts
                              .map((c) => c.replace('Court 1 - ', ''))
                              .join(' + ')}`
                        )
                        .join('  |  ')}
                    </td>
                    <td className="px-2.5 py-1.5 text-center font-mono tabular-nums font-semibold">
                      {plan.matchesCount}
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-600">
                      {plan.roundNumber === 1
                        ? 'Random Draw'
                        : 'Same-Points Random Draw'}
                      {plan.hasBye ? ' · 1 Team Bye' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Registered Participating Teams List (Handy for handout when Round 1 isn't drawn yet) */}
        {filteredMatches.length === 0 && teams.length > 0 && (
          <section className="print-section print-avoid-break">
            <h2 className="font-display text-[13pt] font-bold text-[#0F172A] mb-1.5">
              Registered Participating Teams ({teams.length})
            </h2>
            <div className="grid grid-cols-3 gap-2 text-[9pt]">
              {teams.map((t, idx) => (
                <div
                  key={t.id}
                  className="px-2.5 py-1.5 border border-slate-300 rounded flex items-center justify-between"
                >
                  <span className="font-semibold text-[#0F172A]">
                    {idx + 1}. {t.name}
                  </span>
                  <span className="font-mono text-[8pt] text-slate-500">{t.shortCode}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Actual Scheduled / Completed Match Fixtures Grouped by Round or Group */}
        {printGroupedSections.map((sec) => (
          <section key={sec.title} className="print-section">
            <div className="flex items-baseline justify-between border-b border-slate-400 pb-1 mb-1.5 print-keep-with-next">
              <h2 className="font-display text-[13pt] font-bold text-[#0F172A]">{sec.title}</h2>
              <span className="text-[8.5pt] font-mono text-slate-600">{sec.subtitle}</span>
            </div>

            <table className="print-report-table w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-[#0F172A] text-[8pt] font-bold uppercase tracking-wide border-y border-slate-400">
                  <th className="px-2 py-1.5">Match</th>
                  <th className="px-2 py-1.5">Date &amp; Time</th>
                  <th className="px-2 py-1.5">Court / Ring</th>
                  <th className="px-2 py-1.5">Team 1 (1st Half)</th>
                  <th className="px-2 py-1.5 text-center">Score</th>
                  <th className="px-2 py-1.5">Team 2 (2nd Half)</th>
                  <th className="px-2 py-1.5 text-center">Status</th>
                  <th className="px-2 py-1.5">Notes / Officials</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[8.5pt]">
                {sec.items.map((m) => {
                  const isBye = Boolean(m.isBye || m.team2Id === '__BYE__');
                  const isDoubleDq = Boolean(m.isDoubleDisqualification);
                  const t1 = teamById.get(m.team1Id);
                  const t2 = isBye ? undefined : teamById.get(m.team2Id);
                  const t1Won = m.status === 'completed' && !isDoubleDq && m.winnerTeamId === m.team1Id;
                  const t2Won = m.status === 'completed' && !isDoubleDq && m.winnerTeamId === m.team2Id;
                  const officials = [m.umpireName, m.scoringJudgeName].filter(Boolean).join(' / ');
                  return (
                    <tr key={m.id}>
                      <td className="px-2 py-1.5 font-mono font-bold text-[#0F172A] whitespace-nowrap">
                        {m.matchNo}
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[8pt] whitespace-nowrap tabular-nums">
                        {m.scheduledAt}
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{m.court}</td>
                      <td className={`px-2 py-1.5 ${t1Won ? 'font-bold text-[#0F172A]' : 'text-slate-800'}`}>
                        {t1?.name || 'Team 1'}
                        {t1Won ? ' (W)' : isDoubleDq || t1?.isDisqualified ? ' (DQ)' : ''}
                      </td>
                      <td className="px-2 py-1.5 text-center font-mono font-bold tabular-nums whitespace-nowrap">
                        {isBye
                          ? 'BYE'
                          : isDoubleDq
                          ? 'DQ'
                          : m.walkoverReason
                          ? 'W/O'
                          : m.status === 'scheduled'
                          ? '____ – ____'
                          : `${m.team1TotalScore} – ${m.team2TotalScore}`}
                      </td>
                      <td className={`px-2 py-1.5 ${t2Won ? 'font-bold text-[#0F172A]' : 'text-slate-800'}`}>
                        {isBye ? 'BYE' : t2?.name || 'Team 2'}
                        {t2Won ? ' (W)' : isDoubleDq || (!isBye && t2?.isDisqualified) ? ' (DQ)' : ''}
                      </td>
                      <td className="px-2 py-1.5 text-center font-mono text-[7.5pt] font-bold uppercase whitespace-nowrap">
                        {isBye
                          ? 'BYE'
                          : isDoubleDq
                          ? 'DOUBLE DQ'
                          : m.walkoverReason
                          ? 'WALKOVER'
                          : m.status === 'completed'
                          ? 'FINAL'
                          : m.status === 'live'
                          ? 'LIVE'
                          : 'SCHED'}
                      </td>
                      <td className="px-2 py-1.5 text-[8pt] text-slate-600">
                        {m.walkoverReason || officials || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}

        <PrintReportFooter
          footnote={`Reporting Rule: Teams must report courtside 15 minutes before their scheduled wave. Failure to report on time results in an official Bye/Walkover (+${tournament.winPoints} pts) awarded to the present opponent. Standings order: Match Winning Points → Point Difference → Accuracy %.`}
        />
      </div>
    </div>
  );
};
