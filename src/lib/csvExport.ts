import {
  getMaxPointsPerTeam,
  getShotColumns,
  Group,
  isKidsTournament,
  Match,
  Player,
  ScoreRow,
  SHOT_COLUMNS,
  ShotColumnMeta,
  ShotMark,
  Team,
  TieBreakRow,
  Tournament,
} from '../types/tournament';
import {
  computePlayerLeaderboard,
  computeRowStats,
  computeStandings,
  computeTeamTableTotals,
  computeTournamentAwards,
} from './scoring';

type CsvCell = string | number | boolean | null | undefined;

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

/**
 * RFC 4180 CSV cell serializer with spreadsheet formula-injection neutralization
 * while preserving numeric values (e.g. negative point differentials) as numbers.
 */
function formatCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  let str = String(value);
  if (FORMULA_TRIGGER_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsv(rows: CsvCell[][]): string {
  return rows.map((row) => row.map(formatCsvCell).join(',')).join('\r\n');
}

function slugifyFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'tournament'
  );
}

function todayStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatShotMark(mark: ShotMark): string {
  return mark === 1 ? '1' : '0';
}

function resolveStageLabel(match: Match, groupById: Map<string, Group>): string {
  if (match.stageLabel) return match.stageLabel;
  const grp = groupById.get(match.groupId);
  if (grp) return grp.name;
  if (match.stage === 'swiss') return `Swiss Round ${match.roundNumber || 1}`;
  if (match.stage === 'semifinal') return 'Semi-Final';
  if (match.stage === 'final') return 'Grand Final';
  if (match.stage === 'third_place') return '3rd Place Playoff';
  return 'Group Stage';
}

function resolveWinnerName(match: Match, teamById: Map<string, Team>): string {
  if (match.winnerTeamId) {
    return teamById.get(match.winnerTeamId)?.name || 'Winner';
  }
  if (match.status === 'completed') {
    if (match.team1TotalScore > match.team2TotalScore) {
      return teamById.get(match.team1Id)?.name || 'Team 1';
    }
    if (match.team2TotalScore > match.team1TotalScore) {
      return teamById.get(match.team2Id)?.name || 'Team 2';
    }
    return 'Tie';
  }
  return '';
}

function buildSideShootingRows(params: {
  match: Match;
  stageLabel: string;
  team: Team | undefined;
  opponent: Team | undefined;
  halfLabel: string;
  rows: ScoreRow[];
  tieBreak: TieBreakRow[];
  includeMatchCols: boolean;
  shotColumns?: ShotColumnMeta[];
}): CsvCell[][] {
  const {
    match,
    stageLabel,
    team,
    opponent,
    halfLabel,
    rows,
    tieBreak,
    includeMatchCols,
    shotColumns = SHOT_COLUMNS,
  } = params;
  const out: CsvCell[][] = [];

  rows.forEach((row, idx) => {
    const stats = computeRowStats(row, shotColumns);
    const acc = stats.attempts > 0 ? `${Math.round((stats.shotsMade / stats.attempts) * 100)}%` : '0%';
    const tb = tieBreak[idx];
    const tbPts = tb && tb.points >= 0 ? tb.points : '';

    const prefix: CsvCell[] = includeMatchCols
      ? [
          match.matchNo,
          stageLabel,
          match.status.toUpperCase(),
          match.court,
          match.scheduledAt,
        ]
      : [];

    out.push([
      ...prefix,
      halfLabel,
      team?.name || 'Team',
      team?.shortCode || '',
      opponent?.shortCode || '',
      row.order,
      row.shooterName || `Player ${row.order}`,
      row.feederName || '',
      ...row.shots.map(formatShotMark),
      stats.attempts,
      stats.shotsMade,
      acc,
      stats.points,
      tbPts,
    ]);
  });

  return out;
}

export interface TournamentExportContext {
  tournament: Tournament;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
}

// ==================== 1. INDIVIDUAL MATCH STATISTICS CSV ====================

export function exportSingleMatchCsv(params: {
  tournament: Tournament | null;
  match: Match;
  group: Group | null;
  teams: Team[];
}): void {
  const { tournament, match, group, teams } = params;
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const groupById = new Map<string, Group>(group ? [[group.id, group]] : []);

  const t1 = teamById.get(match.team1Id);
  const t2 = teamById.get(match.team2Id);
  const firstSide: 'team1' | 'team2' = match.shootingFirst === 'team2' ? 'team2' : 'team1';
  const secondSide: 'team1' | 'team2' = firstSide === 'team1' ? 'team2' : 'team1';

  const shotColumns = getShotColumns(tournament);
  const t1Totals = computeTeamTableTotals(match.team1Rows, shotColumns);
  const t2Totals = computeTeamTableTotals(match.team2Rows, shotColumns);
  const stageLabel = resolveStageLabel(match, groupById);
  const winnerName = resolveWinnerName(match, teamById);

  const shotHeaders = shotColumns.map((c) => `${c.label} (${c.points}p)`);

  const rows: CsvCell[][] = [
    ['MATCH SUMMARY'],
    ['Tournament', tournament?.name || 'Basketball Shooting Challenge'],
    ['Match No', match.matchNo],
    ['Stage / Group', stageLabel],
    ['Status', match.status.toUpperCase()],
    ['Scheduled At', match.scheduledAt],
    ['Court / Ring', match.court],
    [
      'Toss Winner',
      match.tossWinner === 'team1'
        ? t1?.name || 'Team 1'
        : match.tossWinner === 'team2'
        ? t2?.name || 'Team 2'
        : 'Not Recorded',
    ],
    [
      'Shooting First',
      match.shootingFirst === 'team1'
        ? t1?.name || 'Team 1'
        : match.shootingFirst === 'team2'
        ? t2?.name || 'Team 2'
        : 'Not Recorded',
    ],
    ['Half Duration (mins)', Math.round(match.halfDurationSeconds / 60)],
    ['Umpire', match.umpireName],
    ['Scoring Judge', match.scoringJudgeName],
    ['Timekeeper', match.timekeeperName],
    ['Umpire Signature', match.umpireSignature],
    ['Scoring Judge Signature', match.judgeSignature],
    ['Team 1 Captain Signature', match.team1CaptainSignature],
    ['Team 2 Captain Signature', match.team2CaptainSignature],
    ['Official Winner', winnerName || 'Pending'],
    [],
    ['TEAM SCOREBOARD'],
    [
      'Team',
      'Code',
      'Half',
      'Shots Made',
      'Shots Attempted',
      'Accuracy %',
      'Base Points',
      'Tie-Break Points',
      'Total Score',
    ],
    [
      t1?.name || 'Team 1',
      t1?.shortCode || 'T1',
      firstSide === 'team1' ? '1st Half' : '2nd Half',
      t1Totals.totalMade,
      t1Totals.totalAttempts,
      t1Totals.totalAttempts > 0
        ? `${Math.round((t1Totals.totalMade / t1Totals.totalAttempts) * 100)}%`
        : '0%',
      match.team1BaseScore,
      match.team1ExtraScore,
      match.team1TotalScore,
    ],
    [
      match.isBye || match.team2Id === '__BYE__' ? 'BYE (No Opponent)' : t2?.name || 'Team 2',
      match.isBye || match.team2Id === '__BYE__' ? 'BYE' : t2?.shortCode || 'T2',
      firstSide === 'team2' ? '1st Half' : '2nd Half',
      t2Totals.totalMade,
      t2Totals.totalAttempts,
      t2Totals.totalAttempts > 0
        ? `${Math.round((t2Totals.totalMade / t2Totals.totalAttempts) * 100)}%`
        : '0%',
      match.team2BaseScore,
      match.team2ExtraScore,
      match.team2TotalScore,
    ],
    [],
    ['INDIVIDUAL PLAYER SHOOTING SHEET (1 = Made, 0 = Miss / Default)'],
    [
      'Half',
      'Team',
      'Team Code',
      'Opponent',
      'Order',
      'Shooter',
      'Feeder',
      ...shotHeaders,
      'Attempts',
      'Made',
      'Accuracy %',
      'Base Points',
      'Tie-Break Points',
    ],
  ];

  const orderedSides: Array<{ side: 'team1' | 'team2'; halfLabel: string }> = [
    { side: firstSide, halfLabel: '1st Half' },
    { side: secondSide, halfLabel: '2nd Half' },
  ];

  for (const item of orderedSides) {
    const isT1 = item.side === 'team1';
    const sideTeam = isT1 ? t1 : t2;
    const oppTeam = isT1 ? t2 : t1;
    const sideRows = isT1 ? match.team1Rows : match.team2Rows;
    const sideTB = isT1 ? match.team1TieBreak : match.team2TieBreak;
    const sideTotals = isT1 ? t1Totals : t2Totals;

    rows.push(
      ...buildSideShootingRows({
        match,
        stageLabel,
        team: sideTeam,
        opponent: oppTeam,
        halfLabel: item.halfLabel,
        rows: sideRows,
        tieBreak: sideTB,
        includeMatchCols: false,
        shotColumns,
      })
    );

    rows.push([
      item.halfLabel,
      `${sideTeam?.name || 'Team'} TOTAL`,
      sideTeam?.shortCode || '',
      oppTeam?.shortCode || '',
      '',
      '',
      '',
      ...sideTotals.columnMade,
      sideTotals.totalAttempts,
      sideTotals.totalMade,
      sideTotals.totalAttempts > 0
        ? `${Math.round((sideTotals.totalMade / sideTotals.totalAttempts) * 100)}%`
        : '0%',
      sideTotals.totalPoints,
      isT1 ? match.team1ExtraScore : match.team2ExtraScore,
    ]);
  }

  const slug = slugifyFilename(
    `${match.matchNo}_${t1?.shortCode || 'T1'}_vs_${t2?.shortCode || 'T2'}`
  );
  triggerCsvDownload(`${slug}_stats_${todayStamp()}.csv`, rowsToCsv(rows));
}

// ==================== 2. STANDINGS TABLE CSV ====================

export function exportStandingsCsv(ctx: TournamentExportContext): void {
  const { tournament, groups, teams, matches } = ctx;
  const isSwiss = tournament.format === 'swiss';

  const header: CsvCell[] = [
    'Group / Pool',
    'Rank',
    'Team Name',
    'Code',
    'Captain',
    'Played',
    'Won',
    'Lost',
    ...(isSwiss ? ['Buchholz'] : []),
    'Tie-Break Wins',
    'Points For (PF)',
    'Points Against (PA)',
    'Point Diff',
    'Shots Made',
    'Shots Attempted',
    'Accuracy %',
    'Tournament Points',
  ];

  const rows: CsvCell[][] = [header];

  const pools =
    isSwiss || groups.length === 0
      ? [
          {
            name: isSwiss ? 'Swiss Standings' : 'Overall Table',
            rows: computeStandings(teams, matches, tournament, false),
          },
        ]
      : [
          ...groups.map((g) => ({
            name: g.name,
            rows: computeStandings(
              teams.filter((t) => t.groupId === g.id),
              matches.filter((m) => m.groupId === g.id),
              tournament,
              false
            ),
          })),
          ...(teams.some((t) => !t.groupId)
            ? [
                {
                  name: 'Unassigned',
                  rows: computeStandings(
                    teams.filter((t) => !t.groupId),
                    matches,
                    tournament,
                    false
                  ),
                },
              ]
            : []),
        ];

  for (const pool of pools) {
    pool.rows.forEach((r, idx) => {
      rows.push([
        pool.name,
        idx + 1,
        r.team.name,
        r.team.shortCode,
        r.team.captainName,
        r.played,
        r.won,
        r.lost,
        ...(isSwiss ? [r.buchholz] : []),
        r.tieBreakWins,
        r.pointsFor,
        r.pointsAgainst,
        r.pointDiff,
        r.shotsMade,
        r.shotsAttempted,
        `${r.accuracyPct}%`,
        r.tournamentPoints,
      ]);
    });
  }

  const slug = slugifyFilename(tournament.name);
  triggerCsvDownload(`${slug}_standings_${todayStamp()}.csv`, rowsToCsv(rows));
}

// ==================== 3. ALL MATCH RESULTS CSV ====================

export function exportAllMatchResultsCsv(ctx: TournamentExportContext): void {
  const { tournament, groups, teams, matches } = ctx;
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const groupById = new Map(groups.map((g) => [g.id, g]));

  const rows: CsvCell[][] = [
    [
      'Match No',
      'Stage / Group',
      'Round',
      'Status',
      'Scheduled At',
      'Court / Ring',
      'Team 1',
      'Team 1 Code',
      'Team 1 Base',
      'Team 1 Tie-Break',
      'Team 1 Total',
      'Team 1 Made',
      'Team 1 Attempts',
      'Team 1 Acc %',
      'Team 2',
      'Team 2 Code',
      'Team 2 Base',
      'Team 2 Tie-Break',
      'Team 2 Total',
      'Team 2 Made',
      'Team 2 Attempts',
      'Team 2 Acc %',
      'Winner',
      'Toss Winner',
      'Shooting First',
      'Umpire',
      'Scoring Judge',
      'Timekeeper',
    ],
  ];

  for (const m of matches) {
    const isBye = Boolean(m.isBye || m.team2Id === '__BYE__');
    const t1 = teamById.get(m.team1Id);
    const t2 = isBye ? undefined : teamById.get(m.team2Id);
    const t1Stats = computeTeamTableTotals(m.team1Rows);
    const t2Stats = computeTeamTableTotals(m.team2Rows);
    const t1Acc =
      t1Stats.totalAttempts > 0
        ? `${Math.round((t1Stats.totalMade / t1Stats.totalAttempts) * 100)}%`
        : '0%';
    const t2Acc =
      t2Stats.totalAttempts > 0
        ? `${Math.round((t2Stats.totalMade / t2Stats.totalAttempts) * 100)}%`
        : '0%';

    rows.push([
      m.matchNo,
      resolveStageLabel(m, groupById),
      m.roundNumber || 1,
      isBye
        ? 'BYE'
        : m.isDoubleDisqualification
        ? 'DOUBLE DQ'
        : m.walkoverReason
        ? 'WALKOVER'
        : m.status.toUpperCase(),
      m.scheduledAt,
      m.court,
      t1?.name || 'Team 1',
      t1?.shortCode || 'T1',
      m.team1BaseScore,
      m.team1ExtraScore,
      m.team1TotalScore,
      t1Stats.totalMade,
      t1Stats.totalAttempts,
      t1Acc,
      isBye ? 'BYE' : t2?.name || 'Team 2',
      isBye ? 'BYE' : t2?.shortCode || 'T2',
      m.team2BaseScore,
      m.team2ExtraScore,
      m.team2TotalScore,
      t2Stats.totalMade,
      t2Stats.totalAttempts,
      t2Acc,
      resolveWinnerName(m, teamById),
      m.tossWinner === 'team1'
        ? t1?.name || 'Team 1'
        : m.tossWinner === 'team2'
        ? t2?.name || 'Team 2'
        : '',
      m.shootingFirst === 'team1'
        ? t1?.name || 'Team 1'
        : m.shootingFirst === 'team2'
        ? t2?.name || 'Team 2'
        : '',
      m.umpireName || m.walkoverReason || '',
      m.scoringJudgeName,
      m.timekeeperName,
    ]);
  }

  const slug = slugifyFilename(tournament.name);
  triggerCsvDownload(`${slug}_match_results_${todayStamp()}.csv`, rowsToCsv(rows));
}

// ==================== 4. DETAILED SHOT-BY-SHOT PLAYER MATCH LOG CSV ====================

export function exportDetailedShotStatsCsv(ctx: TournamentExportContext): void {
  const { tournament, groups, teams, matches } = ctx;
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const shotColumns = getShotColumns(tournament);
  const shotHeaders = shotColumns.map((c) => `${c.label} (${c.points}p)`);

  const rows: CsvCell[][] = [
    [
      'Match No',
      'Stage / Group',
      'Match Status',
      'Court / Ring',
      'Scheduled At',
      'Half',
      'Team',
      'Team Code',
      'Opponent',
      'Order',
      'Shooter',
      'Feeder',
      ...shotHeaders,
      'Attempts',
      'Made',
      'Accuracy %',
      'Base Points',
      'Tie-Break Points',
    ],
  ];

  for (const m of matches) {
    const t1 = teamById.get(m.team1Id);
    const t2 = teamById.get(m.team2Id);
    const stageLabel = resolveStageLabel(m, groupById);
    const firstSide: 'team1' | 'team2' = m.shootingFirst === 'team2' ? 'team2' : 'team1';

    rows.push(
      ...buildSideShootingRows({
        match: m,
        stageLabel,
        team: t1,
        opponent: t2,
        halfLabel: firstSide === 'team1' ? '1st Half' : '2nd Half',
        rows: m.team1Rows,
        tieBreak: m.team1TieBreak,
        includeMatchCols: true,
        shotColumns,
      }),
      ...buildSideShootingRows({
        match: m,
        stageLabel,
        team: t2,
        opponent: t1,
        halfLabel: firstSide === 'team2' ? '1st Half' : '2nd Half',
        rows: m.team2Rows,
        tieBreak: m.team2TieBreak,
        includeMatchCols: true,
        shotColumns,
      })
    );
  }

  const slug = slugifyFilename(tournament.name);
  triggerCsvDownload(`${slug}_player_match_stats_${todayStamp()}.csv`, rowsToCsv(rows));
}

// ==================== 5. COMPLETE FULL TOURNAMENT ARCHIVE CSV ====================

export function exportFullTournamentCsv(ctx: TournamentExportContext): void {
  const { tournament, groups, teams, players, matches } = ctx;
  const isSwiss = tournament.format === 'swiss';
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const groupById = new Map(groups.map((g) => [g.id, g]));

  const completedCount = matches.filter((m) => m.status === 'completed').length;
  const liveCount = matches.filter((m) => m.status === 'live' || m.status === 'tiebreak').length;
  const scheduledCount = matches.filter((m) => m.status === 'scheduled').length;

  const isKids = isKidsTournament(tournament);
  const shotColumns = getShotColumns(tournament);
  const maxTeamPts = getMaxPointsPerTeam(tournament);
  const awards = computeTournamentAwards(players, teams, matches, tournament);
  const leaderboard = computePlayerLeaderboard(players, teams, matches, tournament);
  const shotHeaders = shotColumns.map((c) => `${c.label} (${c.points}p)`);
  const secondaryLeader = isKids ? awards.twoPointKing : awards.threePointKing;

  const rows: CsvCell[][] = [
    ['SECTION 1: TOURNAMENT OVERVIEW'],
    ['Tournament Name', tournament.name],
    ['Edition', tournament.edition],
    ['Format', isSwiss ? 'Swiss System' : 'Round-Robin'],
    ['Venue', tournament.venue],
    ['Dates', `${tournament.startDate} to ${tournament.endDate}`],
    ['Half Duration (mins)', Math.round(tournament.halfDurationSeconds / 60)],
    ['Win Points', tournament.winPoints],
    ['Loss Points', tournament.lossPoints],
    ['Total Teams', teams.length],
    ['Total Players', players.length],
    ['Matches Completed / Live / Scheduled', `${completedCount} / ${liveCount} / ${scheduledCount}`],
    ['Exported At', new Date().toLocaleString()],
    [],
    ['SECTION 2: TOURNAMENT AWARDS'],
    ['Award', 'Winner', 'Team', 'Headline Metric', 'Details'],
    [
      'Golden Arm (Top Scorer)',
      awards.goldenArm?.playerName || 'Pending',
      awards.goldenArm ? `${awards.goldenArm.teamName} (${awards.goldenArm.teamCode})` : '',
      awards.goldenArm ? `${awards.goldenArm.points} pts` : '',
      awards.goldenArm
        ? `${awards.goldenArm.shotsMade}/${awards.goldenArm.attempts} (${awards.goldenArm.accuracyPct}%)`
        : '',
    ],
    [
      isKids ? '2-Point Leader' : '3-Point Leader',
      secondaryLeader?.playerName || 'Pending',
      secondaryLeader
        ? `${secondaryLeader.teamName} (${secondaryLeader.teamCode})`
        : '',
      secondaryLeader
        ? isKids
          ? `${secondaryLeader.twoPointersMade} x 2PT`
          : `${secondaryLeader.threePointersMade} x 3PT`
        : '',
      secondaryLeader ? `${secondaryLeader.points} total pts` : '',
    ],
    [
      'Sharpshooter (Best Accuracy %)',
      awards.sharpShooter?.playerName || 'Pending',
      awards.sharpShooter
        ? `${awards.sharpShooter.teamName} (${awards.sharpShooter.teamCode})`
        : '',
      awards.sharpShooter ? `${awards.sharpShooter.accuracyPct}%` : '',
      awards.sharpShooter
        ? `${awards.sharpShooter.shotsMade}/${awards.sharpShooter.attempts} made`
        : '',
    ],
    [
      'Best Team Half Score',
      awards.bestTeamHalf?.teamName || 'Pending',
      awards.bestTeamHalf?.teamCode || '',
      awards.bestTeamHalf ? `${awards.bestTeamHalf.score} / ${maxTeamPts}` : '',
      awards.bestTeamHalf
        ? `${awards.bestTeamHalf.matchNo} vs ${awards.bestTeamHalf.opponentName} (${awards.bestTeamHalf.shotsMade}/${awards.bestTeamHalf.shotsAttempted})`
        : '',
    ],
    [],
    ['SECTION 3: STANDINGS TABLE'],
    [
      'Group / Pool',
      'Rank',
      'Team Name',
      'Code',
      'Played',
      'Won',
      'Lost',
      ...(isSwiss ? ['Buchholz'] : []),
      'Tie-Break Wins',
      'Points For',
      'Points Against',
      'Point Diff',
      'Shots Made',
      'Shots Attempted',
      'Accuracy %',
      'Tournament Points',
    ],
  ];

  const pools =
    isSwiss || groups.length === 0
      ? [
          {
            name: isSwiss ? 'Swiss Standings' : 'Overall Table',
            rows: computeStandings(teams, matches, tournament, false),
          },
        ]
      : groups.map((g) => ({
          name: g.name,
          rows: computeStandings(
            teams.filter((t) => t.groupId === g.id),
            matches.filter((m) => m.groupId === g.id),
            tournament,
            false
          ),
        }));

  for (const pool of pools) {
    pool.rows.forEach((r, idx) => {
      rows.push([
        pool.name,
        idx + 1,
        r.team.name,
        r.team.shortCode,
        r.played,
        r.won,
        r.lost,
        ...(isSwiss ? [r.buchholz] : []),
        r.tieBreakWins,
        r.pointsFor,
        r.pointsAgainst,
        r.pointDiff,
        r.shotsMade,
        r.shotsAttempted,
        `${r.accuracyPct}%`,
        r.tournamentPoints,
      ]);
    });
  }

  rows.push(
    [],
    ['SECTION 4: ALL MATCH RESULTS'],
    [
      'Match No',
      'Stage / Group',
      'Round',
      'Status',
      'Scheduled At',
      'Court / Ring',
      'Team 1',
      'Team 1 Base',
      'Team 1 TB',
      'Team 1 Total',
      'Team 2',
      'Team 2 Base',
      'Team 2 TB',
      'Team 2 Total',
      'Winner',
      'Umpire',
      'Scoring Judge',
      'Timekeeper',
    ]
  );

  for (const m of matches) {
    const isBye = Boolean(m.isBye || m.team2Id === '__BYE__');
    const t1 = teamById.get(m.team1Id);
    const t2 = isBye ? undefined : teamById.get(m.team2Id);
    rows.push([
      m.matchNo,
      resolveStageLabel(m, groupById),
      m.roundNumber || 1,
      isBye
        ? 'BYE'
        : m.isDoubleDisqualification
          ? 'DOUBLE DQ'
          : m.walkoverReason
            ? 'WALKOVER'
            : m.status.toUpperCase(),
      m.scheduledAt,
      m.court,
      t1?.name || 'Team 1',
      m.team1BaseScore,
      m.team1ExtraScore,
      m.team1TotalScore,
      isBye ? 'BYE' : t2?.name || 'Team 2',
      m.team2BaseScore,
      m.team2ExtraScore,
      m.team2TotalScore,
      resolveWinnerName(m, teamById),
      m.umpireName || m.walkoverReason || '',
      m.scoringJudgeName,
      m.timekeeperName,
    ]);
  }

  rows.push(
    [],
    ['SECTION 5: PLAYER LEADERBOARD'],
    [
      'Rank',
      'Player Name',
      'Team',
      'Team Code',
      'Matches Played',
      'FT Made (1p)',
      '1P Key Made (1p)',
      '2P Mid Made (2p)',
      ...(isKids ? [] : ['3P Arc Made (3p)']),
      'Shots Made',
      'Shots Attempted',
      'Accuracy %',
      'Total Points',
    ]
  );

  leaderboard.forEach((p, idx) => {
    rows.push([
      idx + 1,
      p.playerName,
      p.teamName,
      p.teamCode,
      p.matchesPlayed,
      p.freeThrowsMade,
      p.onePointersMade,
      p.twoPointersMade,
      ...(isKids ? [] : [p.threePointersMade]),
      p.shotsMade,
      p.attempts,
      `${p.accuracyPct}%`,
      p.points,
    ]);
  });

  rows.push(
    [],
    ['SECTION 6: INDIVIDUAL MATCH PLAYER & SHOT-BY-SHOT STATISTICS (1 = Made, 0 = Miss)'],
    [
      'Match No',
      'Stage / Group',
      'Match Status',
      'Court / Ring',
      'Scheduled At',
      'Half',
      'Team',
      'Team Code',
      'Opponent',
      'Order',
      'Shooter',
      'Feeder',
      ...shotHeaders,
      'Attempts',
      'Made',
      'Accuracy %',
      'Base Points',
      'Tie-Break Points',
    ]
  );

  for (const m of matches) {
    const t1 = teamById.get(m.team1Id);
    const t2 = teamById.get(m.team2Id);
    const stageLabel = resolveStageLabel(m, groupById);
    const firstSide: 'team1' | 'team2' = m.shootingFirst === 'team2' ? 'team2' : 'team1';

    rows.push(
      ...buildSideShootingRows({
        match: m,
        stageLabel,
        team: t1,
        opponent: t2,
        halfLabel: firstSide === 'team1' ? '1st Half' : '2nd Half',
        rows: m.team1Rows,
        tieBreak: m.team1TieBreak,
        includeMatchCols: true,
        shotColumns,
      }),
      ...buildSideShootingRows({
        match: m,
        stageLabel,
        team: t2,
        opponent: t1,
        halfLabel: firstSide === 'team2' ? '1st Half' : '2nd Half',
        rows: m.team2Rows,
        tieBreak: m.team2TieBreak,
        includeMatchCols: true,
        shotColumns,
      })
    );
  }

  const slug = slugifyFilename(tournament.name);
  triggerCsvDownload(`${slug}_full_report_${todayStamp()}.csv`, rowsToCsv(rows));
}
