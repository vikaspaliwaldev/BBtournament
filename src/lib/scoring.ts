import {
  getShotColumns,
  Group,
  isKidsTournament,
  Match,
  PairingWarning,
  Player,
  PlayerStatRow,
  ScoreRow,
  SHOT_COLUMNS,
  ShotColumnMeta,
  ShotMark,
  StandingRow,
  Team,
  TieBreakRow,
  Tournament,
  TournamentAwards,
} from '../types/tournament';

export function createEmptyScoreRows(teamPlayers: Player[] = []): ScoreRow[] {
  return [1, 2, 3, 4, 5].map((order, idx) => {
    const p = teamPlayers[idx];
    return {
      order,
      shooterId: p ? p.id : '',
      shooterName: p ? p.name : '',
      feederId: '',
      feederName: '',
      shots: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] as ShotMark[],
    };
  });
}

export function createEmptyTieBreakRows(rows: ScoreRow[]): TieBreakRow[] {
  return [1, 2, 3, 4, 5].map((order, idx) => ({
    order,
    shooterId: rows[idx]?.shooterId || '',
    shooterName: rows[idx]?.shooterName || '',
    points: -1,
  }));
}

export function computeRowStats(
  row: ScoreRow,
  shotColumns: ShotColumnMeta[] = SHOT_COLUMNS
): {
  attempts: number;
  shotsMade: number;
  points: number;
} {
  let attempts = 0;
  let shotsMade = 0;
  let points = 0;
  for (let i = 0; i < 10; i++) {
    const mark = row.shots[i];
    // By default every slot is attempted & unsuccessful (0); legacy -1 also counts as attempted & unsuccessful
    attempts += 1;
    if (mark === 1) {
      shotsMade += 1;
      points += (shotColumns[i] || SHOT_COLUMNS[i]).points;
    }
  }
  return { attempts, shotsMade, points };
}

export function computeTeamTableTotals(
  rows: ScoreRow[],
  shotColumns: ShotColumnMeta[] = SHOT_COLUMNS
): {
  columnMade: number[];
  totalAttempts: number;
  totalMade: number;
  totalPoints: number;
} {
  const columnMade = Array(10).fill(0);
  let totalAttempts = 0;
  let totalMade = 0;
  let totalPoints = 0;

  for (const row of rows) {
    const stats = computeRowStats(row, shotColumns);
    totalAttempts += stats.attempts;
    totalMade += stats.shotsMade;
    totalPoints += stats.points;
    for (let i = 0; i < 10; i++) {
      if (row.shots[i] === 1) {
        columnMade[i] += 1;
      }
    }
  }
  return { columnMade, totalAttempts, totalMade, totalPoints };
}

export function computeTieBreakPoints(rows: TieBreakRow[]): number {
  return rows.reduce((sum, r) => sum + (r.points > 0 ? r.points : 0), 0);
}

export function computeMatchTotals(
  team1Id: string,
  team2Id: string,
  team1Rows: ScoreRow[],
  team2Rows: ScoreRow[],
  team1TieBreak: TieBreakRow[],
  team2TieBreak: TieBreakRow[],
  shotColumns: ShotColumnMeta[] = SHOT_COLUMNS
) {
  const t1 = computeTeamTableTotals(team1Rows, shotColumns);
  const t2 = computeTeamTableTotals(team2Rows, shotColumns);
  const team1ExtraScore = computeTieBreakPoints(team1TieBreak);
  const team2ExtraScore = computeTieBreakPoints(team2TieBreak);
  const team1TotalScore = t1.totalPoints + team1ExtraScore;
  const team2TotalScore = t2.totalPoints + team2ExtraScore;

  let winnerTeamId = '';
  if (team1TotalScore > team2TotalScore) {
    winnerTeamId = team1Id;
  } else if (team2TotalScore > team1TotalScore) {
    winnerTeamId = team2Id;
  }

  return {
    team1BaseScore: t1.totalPoints,
    team2BaseScore: t2.totalPoints,
    team1ExtraScore,
    team2ExtraScore,
    team1TotalScore,
    team2TotalScore,
    winnerTeamId,
    team1Attempts: t1.totalAttempts,
    team2Attempts: t2.totalAttempts,
  };
}

/**
 * Official Rules 1 & 6 Pairing Auditor:
 * 1. Shooter cannot be their own feeder.
 * 2. No shooter can appear twice in the same 5-player half.
 * 3. No feeder can pass to two or more players in the same match.
 * 4. A player can pair up with another teammate ONLY ONCE during the entire event.
 */
export function auditMatchPairings(
  currentMatch: Match,
  allTournamentMatches: Match[]
): PairingWarning[] {
  const warnings: PairingWarning[] = [];

  const historicalPairs = new Map<string, string>();
  for (const m of allTournamentMatches) {
    if (m.id === currentMatch.id) continue;
    for (const row of [...m.team1Rows, ...m.team2Rows]) {
      if (row.shooterId && row.feederId && row.shooterId !== row.feederId) {
        const key = [row.shooterId, row.feederId].sort().join('::');
        if (!historicalPairs.has(key)) {
          historicalPairs.set(key, m.matchNo);
        }
      }
    }
  }

  const checkSide = (side: 'team1' | 'team2', rows: ScoreRow[]) => {
    const seenShooters = new Map<string, number>();
    const seenFeeders = new Map<string, number>();
    const seenPairsInMatch = new Map<string, number>();

    for (const row of rows) {
      if (row.shooterId) {
        if (seenShooters.has(row.shooterId)) {
          warnings.push({
            teamSide: side,
            rowOrder: row.order,
            severity: 'error',
            message: `Player ${row.order}: ${row.shooterName} is already listed as a shooter in slot #${seenShooters.get(row.shooterId)}.`,
          });
        } else {
          seenShooters.set(row.shooterId, row.order);
        }
      }

      if (row.feederId) {
        if (row.shooterId && row.feederId === row.shooterId) {
          warnings.push({
            teamSide: side,
            rowOrder: row.order,
            severity: 'error',
            message: `Player ${row.order}: ${row.shooterName} cannot act as their own feeder.`,
          });
        }

        if (seenFeeders.has(row.feederId)) {
          warnings.push({
            teamSide: side,
            rowOrder: row.order,
            severity: 'error',
            message: `Rule 1 Violation: ${row.feederName} cannot feed two players in the same match (already feeding slot #${seenFeeders.get(row.feederId)}).`,
          });
        } else {
          seenFeeders.set(row.feederId, row.order);
        }
      }

      if (row.shooterId && row.feederId && row.shooterId !== row.feederId) {
        const pairKey = [row.shooterId, row.feederId].sort().join('::');
        if (seenPairsInMatch.has(pairKey)) {
          warnings.push({
            teamSide: side,
            rowOrder: row.order,
            severity: 'warning',
            message: `Rule 1 Notice: ${row.shooterName} & ${row.feederName} are paired twice in this match (slot #${seenPairsInMatch.get(pairKey)}).`,
          });
        } else {
          seenPairsInMatch.set(pairKey, row.order);
        }

        const prevMatchNo = historicalPairs.get(pairKey);
        if (prevMatchNo) {
          warnings.push({
            teamSide: side,
            rowOrder: row.order,
            severity: 'warning',
            message: `Event Pairing Rule: ${row.shooterName} & ${row.feederName} already paired up in Match ${prevMatchNo} (each pair allowed once per event).`,
          });
        }
      }
    }
  };

  checkSide('team1', currentMatch.team1Rows);
  checkSide('team2', currentMatch.team2Rows);
  return warnings;
}

export function isKnockoutStage(stage?: string): boolean {
  return stage === 'semifinal' || stage === 'third_place' || stage === 'final';
}

export function computeStandings(
  teams: Team[],
  matches: Match[],
  tournament: Tournament | null,
  includeKnockout = false
): StandingRow[] {
  const winPts = tournament?.winPoints ?? 2;
  const lossPts = tournament?.lossPoints ?? 0;

  const map = new Map<string, StandingRow>();
  const opponentsByTeam = new Map<string, string[]>();

  for (const team of teams) {
    map.set(team.id, {
      team,
      played: 0,
      won: 0,
      lost: 0,
      byes: 0,
      tieBreakWins: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      pointDiff: 0,
      shotsMade: 0,
      shotsAttempted: 0,
      accuracyPct: 0,
      buchholz: 0,
      tournamentPoints: 0,
    });
    opponentsByTeam.set(team.id, []);
  }

  for (const m of matches) {
    if (m.status !== 'completed') continue;
    if (!includeKnockout && isKnockoutStage(m.stage)) continue;

    // Handle official odd-team Swiss Bye match cleanly
    if (m.isBye || m.team2Id === '__BYE__') {
      const s1 = map.get(m.team1Id);
      if (s1) {
        s1.played += 1;
        s1.won += 1;
        s1.byes = (s1.byes || 0) + 1;
        s1.tournamentPoints += winPts;
      }
      continue;
    }

    const s1 = map.get(m.team1Id);
    const s2 = map.get(m.team2Id);
    if (!s1 || !s2) continue;

    // Handle double disqualification (neither team available / both DQ'd): 0 win pts, counted as loss
    if (m.isDoubleDisqualification) {
      s1.played += 1;
      s2.played += 1;
      s1.lost += 1;
      s2.lost += 1;
      s1.tournamentPoints += lossPts;
      s2.tournamentPoints += lossPts;
      continue;
    }

    opponentsByTeam.get(m.team1Id)?.push(m.team2Id);
    opponentsByTeam.get(m.team2Id)?.push(m.team1Id);

    const shotColumns = getShotColumns(tournament);
    const t1Stats = computeTeamTableTotals(m.team1Rows, shotColumns);
    const t2Stats = computeTeamTableTotals(m.team2Rows, shotColumns);

    s1.played += 1;
    s2.played += 1;

    s1.pointsFor += m.team1TotalScore;
    s1.pointsAgainst += m.team2TotalScore;
    s2.pointsFor += m.team2TotalScore;
    s2.pointsAgainst += m.team1TotalScore;

    s1.shotsMade += t1Stats.totalMade;
    s1.shotsAttempted += t1Stats.totalAttempts;
    s2.shotsMade += t2Stats.totalMade;
    s2.shotsAttempted += t2Stats.totalAttempts;

    const wasTieBreak =
      m.team1BaseScore === m.team2BaseScore && (m.team1ExtraScore > 0 || m.team2ExtraScore > 0);

    if (m.winnerTeamId === m.team1Id) {
      s1.won += 1;
      s1.tournamentPoints += winPts;
      if (wasTieBreak) s1.tieBreakWins += 1;
      s2.lost += 1;
      s2.tournamentPoints += lossPts;
    } else if (m.winnerTeamId === m.team2Id) {
      s2.won += 1;
      s2.tournamentPoints += winPts;
      if (wasTieBreak) s2.tieBreakWins += 1;
      s1.lost += 1;
      s1.tournamentPoints += lossPts;
    } else {
      s1.tournamentPoints += 1;
      s2.tournamentPoints += 1;
    }
  }

  // Compute Buchholz (sum of opponents' tournament points) for informational Swiss reference
  const rows = Array.from(map.values()).map((r) => {
    const oppIds = opponentsByTeam.get(r.team.id) || [];
    const buchholz = oppIds.reduce(
      (sum, oppId) => sum + (map.get(oppId)?.tournamentPoints || 0),
      0
    );
    return {
      ...r,
      buchholz,
      pointDiff: r.pointsFor - r.pointsAgainst,
      accuracyPct: r.shotsAttempted > 0 ? Math.round((r.shotsMade / r.shotsAttempted) * 100) : 0,
    };
  });

  rows.sort((a, b) => {
    const aDq = a.team.isDisqualified ? 1 : 0;
    const bDq = b.team.isDisqualified ? 1 : 0;
    if (aDq !== bDq) return aDq - bDq;
    // 1) Match winning points
    if (b.tournamentPoints !== a.tournamentPoints) return b.tournamentPoints - a.tournamentPoints;
    // 2) Point difference
    if (b.pointDiff !== a.pointDiff) return b.pointDiff - a.pointDiff;
    // 3) Accuracy (use exact ratio to avoid rounding collisions while matching displayed %)
    const aAcc = a.shotsAttempted > 0 ? a.shotsMade / a.shotsAttempted : 0;
    const bAcc = b.shotsAttempted > 0 ? b.shotsMade / b.shotsAttempted : 0;
    if (bAcc !== aAcc) return bAcc - aAcc;
    // Deterministic fallback if all three are identical
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
    return a.team.name.localeCompare(b.team.name);
  });

  return rows;
}

function hasSideStartedInMatch(m: Match, side: 'team1' | 'team2', rows: ScoreRow[]): boolean {
  if (m.status === 'scheduled') return false;
  if (m.status === 'completed' || m.status === 'tiebreak') return true;
  const firstSide: 'team1' | 'team2' = m.shootingFirst === 'team2' ? 'team2' : 'team1';
  if (m.activeHalf === 2 || side === firstSide) return true;
  return rows.some((r) => r.shots.some((s) => s === 1));
}

export function computePlayerLeaderboard(
  players: Player[],
  teams: Team[],
  matches: Match[],
  tournament?: Pick<Tournament, 'name' | 'edition'> | null
): PlayerStatRow[] {
  const shotColumns = getShotColumns(tournament);
  const isKids = isKidsTournament(tournament);
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const statMap = new Map<string, PlayerStatRow>();

  for (const p of players) {
    const team = teamById.get(p.teamId);
    statMap.set(p.id, {
      playerId: p.id,
      playerName: p.name,
      teamId: p.teamId,
      teamName: team?.name || 'Unassigned',
      teamCode: team?.shortCode || '---',
      matchesPlayed: 0,
      attempts: 0,
      shotsMade: 0,
      points: 0,
      threePointersMade: 0,
      twoPointersMade: 0,
      onePointersMade: 0,
      freeThrowsMade: 0,
      accuracyPct: 0,
    });
  }

  for (const m of matches) {
    if (m.status === 'scheduled' || m.isBye || m.team2Id === '__BYE__' || m.isDoubleDisqualification) continue;
    const processRows = (side: 'team1' | 'team2', rows: ScoreRow[]) => {
      if (!hasSideStartedInMatch(m, side, rows)) return;
      const seenInMatch = new Set<string>();
      for (const row of rows) {
        if (!row.shooterId) continue;
        const entry = statMap.get(row.shooterId);
        if (!entry) continue;
        const stats = computeRowStats(row, shotColumns);
        if (stats.attempts > 0 || m.status === 'completed') {
          if (!seenInMatch.has(row.shooterId)) {
            entry.matchesPlayed += 1;
            seenInMatch.add(row.shooterId);
          }
        }
        entry.attempts += stats.attempts;
        entry.shotsMade += stats.shotsMade;
        entry.points += stats.points;
        for (let i = 0; i < 10; i++) {
          if (row.shots[i] === 1) {
            const g = shotColumns[i].group;
            if (g === 'ft') entry.freeThrowsMade += 1;
            if (g === '1p') entry.onePointersMade += 1;
            if (g === '2p') entry.twoPointersMade += 1;
            if (g === '3p') entry.threePointersMade += 1;
          }
        }
      }
    };
    processRows('team1', m.team1Rows);
    processRows('team2', m.team2Rows);
  }

  return Array.from(statMap.values())
    .map((s) => ({
      ...s,
      accuracyPct: s.attempts > 0 ? Math.round((s.shotsMade / s.attempts) * 100) : 0,
    }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
      if (isKids) return b.twoPointersMade - a.twoPointersMade;
      return b.threePointersMade - a.threePointersMade;
    });
}

export function computeTournamentAwards(
  players: Player[],
  teams: Team[],
  matches: Match[],
  tournament?: Pick<Tournament, 'name' | 'edition'> | null
): TournamentAwards {
  const shotColumns = getShotColumns(tournament);
  const leaderboard = computePlayerLeaderboard(players, teams, matches, tournament);
  const activeShooters = leaderboard.filter((p) => p.attempts > 0);
  const teamById = new Map(teams.map((t) => [t.id, t]));

  const goldenArm = activeShooters[0] || null;

  const threePointKing =
    [...activeShooters]
      .filter((p) => p.threePointersMade > 0)
      .sort((a, b) => {
        if (b.threePointersMade !== a.threePointersMade) return b.threePointersMade - a.threePointersMade;
        return b.points - a.points;
      })[0] || null;

  const twoPointKing =
    [...activeShooters]
      .filter((p) => p.twoPointersMade > 0)
      .sort((a, b) => {
        if (b.twoPointersMade !== a.twoPointersMade) return b.twoPointersMade - a.twoPointersMade;
        return b.points - a.points;
      })[0] || null;

  // Prefer players with at least 5 attempts for Accuracy award; fall back to any active shooter
  const qualifiedForAccuracy = activeShooters.filter((p) => p.attempts >= 5);
  const accPool = qualifiedForAccuracy.length > 0 ? qualifiedForAccuracy : activeShooters;
  const sharpShooter =
    [...accPool].sort((a, b) => {
      if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
      if (b.shotsMade !== a.shotsMade) return b.shotsMade - a.shotsMade;
      return b.points - a.points;
    })[0] || null;

  let bestTeamHalf: TournamentAwards['bestTeamHalf'] = null;
  for (const m of matches) {
    if (m.status === 'scheduled' || m.isBye || m.team2Id === '__BYE__' || m.isDoubleDisqualification) continue;
    const t1 = teamById.get(m.team1Id);
    const t2 = teamById.get(m.team2Id);
    const t1Stats = computeTeamTableTotals(m.team1Rows, shotColumns);
    const t2Stats = computeTeamTableTotals(m.team2Rows, shotColumns);

    if (t1Stats.totalPoints > 0 && (!bestTeamHalf || t1Stats.totalPoints > bestTeamHalf.score)) {
      bestTeamHalf = {
        teamId: m.team1Id,
        teamName: t1?.name || 'Team 1',
        teamCode: t1?.shortCode || 'T1',
        matchNo: m.matchNo,
        opponentName: t2?.name || 'Opponent',
        score: t1Stats.totalPoints,
        shotsMade: t1Stats.totalMade,
        shotsAttempted: t1Stats.totalAttempts,
      };
    }
    if (t2Stats.totalPoints > 0 && (!bestTeamHalf || t2Stats.totalPoints > bestTeamHalf.score)) {
      bestTeamHalf = {
        teamId: m.team2Id,
        teamName: t2?.name || 'Team 2',
        teamCode: t2?.shortCode || 'T2',
        matchNo: m.matchNo,
        opponentName: t1?.name || 'Opponent',
        score: t2Stats.totalPoints,
        shotsMade: t2Stats.totalMade,
        shotsAttempted: t2Stats.totalAttempts,
      };
    }
  }

  return {
    goldenArm,
    threePointKing,
    twoPointKing,
    sharpShooter,
    bestTeamHalf,
  };
}

export function getPlayerMatchesPlayedMap(matches: Match[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of matches) {
    if (m.status === 'scheduled' || m.isBye || m.team2Id === '__BYE__' || m.isDoubleDisqualification) continue;
    const seen = new Set<string>();
    for (const row of [...m.team1Rows, ...m.team2Rows]) {
      if (row.shooterId && !seen.has(row.shooterId)) {
        seen.add(row.shooterId);
        counts.set(row.shooterId, (counts.get(row.shooterId) || 0) + 1);
      }
    }
  }
  return counts;
}

export interface PlayerMatchPointEntry {
  matchId: string;
  matchNo: string;
  roundLabel: string;
  opponentCode: string;
  points: number;
  shotsMade: number;
  attempts: number;
  accuracyPct: number;
}

const STAGE_ORDER: Record<string, number> = {
  group: 0,
  swiss: 0,
  semifinal: 1,
  third_place: 2,
  final: 3,
};

/**
 * Returns chronological match-by-match points scored for each player across non-scheduled matches
 * (up to their most recent 8 matches) for Player Consistency trend charts.
 */
export function getPlayerScoringHistoryMap(
  matches: Match[],
  teams: Team[],
  maxRecent = 8,
  tournament?: Pick<Tournament, 'name' | 'edition'> | null
): Map<string, PlayerMatchPointEntry[]> {
  const shotColumns = getShotColumns(tournament);
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const historyMap = new Map<string, PlayerMatchPointEntry[]>();

  const sortedMatches = [...matches]
    .filter((m) => m.status !== 'scheduled' && !m.isBye && m.team2Id !== '__BYE__' && !m.isDoubleDisqualification)
    .sort((a, b) => {
      const stageCmp = (STAGE_ORDER[a.stage] ?? 0) - (STAGE_ORDER[b.stage] ?? 0);
      if (stageCmp !== 0) return stageCmp;
      if ((a.roundNumber || 1) !== (b.roundNumber || 1)) {
        return (a.roundNumber || 1) - (b.roundNumber || 1);
      }
      return a.matchNo.localeCompare(b.matchNo, undefined, { numeric: true });
    });

  for (const m of sortedMatches) {
    const roundLabel =
      m.stage === 'semifinal'
        ? 'SF'
        : m.stage === 'third_place'
        ? '3RD'
        : m.stage === 'final'
        ? 'FIN'
        : `R${m.roundNumber || 1}`;

    const collectSide = (side: 'team1' | 'team2', rows: ScoreRow[], opponentId: string) => {
      if (!hasSideStartedInMatch(m, side, rows)) return;
      const oppCode = teamById.get(opponentId)?.shortCode || 'OPP';
      const perPlayer = new Map<string, { points: number; shotsMade: number; attempts: number }>();

      for (const row of rows) {
        if (!row.shooterId) continue;
        const stats = computeRowStats(row, shotColumns);
        if (stats.attempts === 0 && m.status !== 'completed') continue;
        const prev = perPlayer.get(row.shooterId) || { points: 0, shotsMade: 0, attempts: 0 };
        perPlayer.set(row.shooterId, {
          points: prev.points + stats.points,
          shotsMade: prev.shotsMade + stats.shotsMade,
          attempts: prev.attempts + stats.attempts,
        });
      }

      for (const [playerId, agg] of perPlayer.entries()) {
        const list = historyMap.get(playerId) || [];
        list.push({
          matchId: m.id,
          matchNo: m.matchNo,
          roundLabel,
          opponentCode: oppCode,
          points: agg.points,
          shotsMade: agg.shotsMade,
          attempts: agg.attempts,
          accuracyPct: agg.attempts > 0 ? Math.round((agg.shotsMade / agg.attempts) * 100) : 0,
        });
        historyMap.set(playerId, list);
      }
    };

    collectSide('team1', m.team1Rows, m.team2Id);
    collectSide('team2', m.team2Rows, m.team1Id);
  }

  if (maxRecent > 0) {
    for (const [playerId, list] of historyMap.entries()) {
      if (list.length > maxRecent) {
        historyMap.set(playerId, list.slice(-maxRecent));
      }
    }
  }

  return historyMap;
}

/**
 * Standard circle-method Round-Robin pairing generator
 */
export function generateRoundRobinPairs(teams: Team[]): Array<{ round: number; team1: Team; team2: Team }> {
  const eligible = teams.filter((t) => !t.isDisqualified);
  if (eligible.length < 2) return [];
  const list: Array<Team | null> = [...eligible];
  if (list.length % 2 === 1) {
    list.push(null); // bye
  }
  const n = list.length;
  const totalRounds = n - 1;
  const pairs: Array<{ round: number; team1: Team; team2: Team }> = [];

  for (let round = 0; round < totalRounds; round++) {
    for (let i = 0; i < n / 2; i++) {
      const t1 = list[i];
      const t2 = list[n - 1 - i];
      if (t1 && t2) {
        pairs.push({ round: round + 1, team1: t1, team2: t2 });
      }
    }
    const fixed = list[0];
    const rotated = [fixed, list[n - 1], ...list.slice(1, n - 1)];
    for (let k = 0; k < n; k++) list[k] = rotated[k];
  }
  return pairs;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  const rand = mulberry32(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function formatMinutesTo12Hour(totalMinutes: number): string {
  const wrapped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`;
}

export function parseHHMMToMinutes(hhmm: string | undefined, fallbackMin = 450): number {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return fallbackMin;
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallbackMin;
  return h * 60 + m;
}

export interface ParallelSlotAssignment {
  waveIndex: number;
  courtName: string;
  timeLabel: string;
  scheduledAt: string;
}

/**
 * Compute exact parallel court & clock time assignments for a specific round
 * (1 full-size court = 2 parallel rings: Court 1 - Ring A & Court 1 - Ring B)
 */
export function computeRoundSlotAssignments(params: {
  dateStr: string;
  dailyStartTime: string;
  roundNumber: number;
  matchesPerRound: number;
  parallelCourts: number;
  slotDurationMinutes: number;
  roundBreakMinutes: number;
}): {
  roundStartMin: number;
  roundEndMin: number;
  slots: ParallelSlotAssignment[];
} {
  const courtsCount = Math.max(1, Math.min(8, params.parallelCourts || 2));
  const slotDur = Math.max(5, params.slotDurationMinutes || 15);
  const breakDur = Math.max(0, params.roundBreakMinutes ?? 10);
  const wavesPerRound = Math.max(1, Math.ceil(Math.max(1, params.matchesPerRound) / courtsCount));
  const singleRoundDuration = wavesPerRound * slotDur;
  const baseStartMin = parseHHMMToMinutes(params.dailyStartTime, 7 * 60 + 30);

  const roundStartMin = baseStartMin + (Math.max(1, params.roundNumber) - 1) * (singleRoundDuration + breakDur);
  const roundEndMin = roundStartMin + singleRoundDuration;

  const ringLabels =
    courtsCount === 2
      ? ['Court 1 - Ring A', 'Court 1 - Ring B']
      : Array.from({ length: courtsCount }, (_, i) => `Court ${Math.floor(i / 2) + 1} - Ring ${i % 2 === 0 ? 'A' : 'B'}`);

  const slots: ParallelSlotAssignment[] = [];
  for (let i = 0; i < params.matchesPerRound; i++) {
    const waveIndex = Math.floor(i / courtsCount);
    const courtIdx = i % courtsCount;
    const matchStartMin = roundStartMin + waveIndex * slotDur;
    const timeLabel = formatMinutesTo12Hour(matchStartMin);
    slots.push({
      waveIndex: waveIndex + 1,
      courtName: ringLabels[courtIdx] || `Court 1 - Ring ${courtIdx + 1}`,
      timeLabel,
      scheduledAt: `${params.dateStr} | ${timeLabel}`,
    });
  }

  return { roundStartMin, roundEndMin, slots };
}

export interface EventDayRoundPlan {
  roundNumber: number;
  startTimeLabel: string;
  endTimeLabel: string;
  waves: Array<{
    waveNumber: number;
    timeLabel: string;
    courts: string[];
  }>;
  matchesCount: number;
  hasBye: boolean;
}

/**
 * Full-day parallel court timetable for all planned Swiss rounds (ideal for printable schedule handouts)
 */
export function buildEventDayTimetable(params: {
  dateStr: string;
  dailyStartTime: string;
  totalRounds: number;
  teamCount: number;
  parallelCourts: number;
  slotDurationMinutes: number;
  roundBreakMinutes: number;
}): EventDayRoundPlan[] {
  const matchesPerRound = Math.floor(Math.max(0, params.teamCount) / 2);
  const hasBye = params.teamCount % 2 === 1 && params.teamCount >= 3;
  const courtsCount = Math.max(1, Math.min(8, params.parallelCourts || 2));
  const rounds: EventDayRoundPlan[] = [];

  for (let r = 1; r <= Math.max(1, params.totalRounds); r++) {
    const plan = computeRoundSlotAssignments({
      dateStr: params.dateStr,
      dailyStartTime: params.dailyStartTime,
      roundNumber: r,
      matchesPerRound: Math.max(1, matchesPerRound),
      parallelCourts: courtsCount,
      slotDurationMinutes: params.slotDurationMinutes,
      roundBreakMinutes: params.roundBreakMinutes,
    });

    const waveMap = new Map<number, { waveNumber: number; timeLabel: string; courts: string[] }>();
    for (const s of plan.slots.slice(0, matchesPerRound)) {
      const existing = waveMap.get(s.waveIndex);
      if (existing) {
        existing.courts.push(s.courtName);
      } else {
        waveMap.set(s.waveIndex, {
          waveNumber: s.waveIndex,
          timeLabel: s.timeLabel,
          courts: [s.courtName],
        });
      }
    }

    rounds.push({
      roundNumber: r,
      startTimeLabel: formatMinutesTo12Hour(plan.roundStartMin),
      endTimeLabel: formatMinutesTo12Hour(plan.roundEndMin),
      waves: Array.from(waveMap.values()),
      matchesCount: matchesPerRound,
      hasBye,
    });
  }

  return rounds;
}

export interface SwissPairingResult {
  nextRound: number;
  pairs: Array<{
    team1: Team;
    team2: Team;
    isRematch: boolean;
    isForbidden: boolean;
    team1Points: number;
    team2Points: number;
  }>;
  byeTeam: Team | null;
  unfinishedCount: number;
  unfinishedMatches: Match[];
  isBlockedByUnfinished: boolean;
  orderedTeams: Team[];
  disqualifiedTeams: Team[];
}

/**
 * Upgraded Swiss-System Next Round Pairing Generator:
 * 1. Round 1: Truly randomized team order (supports repeated jumbling via seed or customTeamOrderIds).
 * 2. Round 2+: Groups teams by equal Tournament Points and randomly shuffles inside each score bracket.
 * 3. Strictly gates Round 2+ until all prior round matches are completed (or resolved via Walkover/Bye).
 * 4. Respects forbidden pairs AND avoids rematches via multi-pass backtracking.
 * 5. Handles odd team counts & absent/no-show teams by assigning a fair Bye to the team with fewest prior byes.
 */
export function generateSwissNextRoundPairs(
  poolTeams: Team[],
  existingMatches: Match[],
  tournament: Tournament | null,
  options?: {
    seed?: number;
    customTeamOrderIds?: string[];
    forbiddenPairs?: Array<[string, string]>;
    absentTeamIds?: string[];
  }
): SwissPairingResult {
  const poolTeamIds = new Set(poolTeams.map((t) => t.id));
  const relevantMatches = existingMatches.filter(
    (m) =>
      !isKnockoutStage(m.stage) &&
      poolTeamIds.has(m.team1Id) &&
      (m.isBye || m.team2Id === '__BYE__' || poolTeamIds.has(m.team2Id))
  );

  const highestRound = relevantMatches.reduce((max, m) => Math.max(max, m.roundNumber || 1), 0);
  const nextRound = highestRound + 1;
  const unfinishedMatches = relevantMatches.filter((m) => m.status !== 'completed');
  const unfinishedCount = unfinishedMatches.length;
  const isBlockedByUnfinished = nextRound > 1 && unfinishedCount > 0;

  const disqualifiedTeams = poolTeams.filter((t) => Boolean(t.isDisqualified));
  const absentSet = new Set(options?.absentTeamIds || []);
  const activeTeams = poolTeams.filter((t) => !t.isDisqualified && !absentSet.has(t.id));

  if (activeTeams.length < 2) {
    return {
      nextRound,
      pairs: [],
      byeTeam: activeTeams[0] || null,
      unfinishedCount,
      unfinishedMatches,
      isBlockedByUnfinished,
      orderedTeams: activeTeams,
      disqualifiedTeams,
    };
  }

  const seed = options?.seed ?? 20261205;
  const standings = computeStandings(activeTeams, relevantMatches, tournament, false);
  const pointsByTeam = new Map<string, number>(
    standings.map((s) => [s.team.id, s.tournamentPoints])
  );
  const byeCountByTeam = new Map<string, number>();
  for (const t of activeTeams) byeCountByTeam.set(t.id, 0);
  for (const m of relevantMatches) {
    if (m.isBye || m.team2Id === '__BYE__') {
      byeCountByTeam.set(m.team1Id, (byeCountByTeam.get(m.team1Id) || 0) + 1);
    }
  }

  const playedPairKeys = new Set(
    relevantMatches
      .filter((m) => !m.isBye && m.team2Id !== '__BYE__')
      .map((m) => [m.team1Id, m.team2Id].sort().join('::'))
  );

  const forbiddenSource = options?.forbiddenPairs ?? tournament?.forbiddenPairs ?? [];
  const forbiddenPairKeys = new Set(
    forbiddenSource
      .filter((pair) => Array.isArray(pair) && pair.length >= 2 && pair[0] && pair[1] && pair[0] !== pair[1])
      .map((pair) => [pair[0], pair[1]].sort().join('::'))
  );

  // Build ordered team list:
  // - Round 1: random jumbled order (respecting admin's customTeamOrderIds if provided)
  // - Round 2+: grouped by identical Tournament Points, shuffled randomly within each point bracket!
  let orderedTeams: Team[];
  if (nextRound === 1) {
    if (options?.customTeamOrderIds && options.customTeamOrderIds.length > 0) {
      const activeById = new Map(activeTeams.map((t) => [t.id, t]));
      const fromOrder = options.customTeamOrderIds
        .map((id) => activeById.get(id))
        .filter((t): t is Team => Boolean(t));
      const missing = activeTeams.filter((t) => !fromOrder.some((x) => x.id === t.id));
      orderedTeams = [...fromOrder, ...seededShuffle(missing, seed + 17)];
    } else {
      orderedTeams = seededShuffle(activeTeams, seed);
    }
  } else {
    const brackets = new Map<number, Team[]>();
    for (const row of standings) {
      const pts = row.tournamentPoints;
      const list = brackets.get(pts) || [];
      list.push(row.team);
      brackets.set(pts, list);
    }
    const sortedPointTiers = Array.from(brackets.keys()).sort((a, b) => b - a);
    orderedTeams = [];
    sortedPointTiers.forEach((pts, tierIdx) => {
      const tierTeams = brackets.get(pts) || [];
      orderedTeams.push(...seededShuffle(tierTeams, seed + tierIdx * 101 + nextRound * 37));
    });
  }

  const working = [...orderedTeams];
  let byeTeam: Team | null = null;

  if (working.length % 2 === 1) {
    // Select team with fewest prior byes (from the bottom of the ordered list so top teams play when possible)
    const minByes = Math.min(...working.map((t) => byeCountByTeam.get(t.id) || 0));
    let byeIdx = working.length - 1;
    for (let i = working.length - 1; i >= 0; i--) {
      if ((byeCountByTeam.get(working[i].id) || 0) === minByes) {
        byeIdx = i;
        break;
      }
    }
    byeTeam = working.splice(byeIdx, 1)[0];
  }

  // Multi-pass backtracking solver respecting score brackets, no-rematches, and forbidden pairs
  const solve = (
    remaining: Team[],
    allowRematch: boolean,
    allowForbidden: boolean
  ): Array<{
    team1: Team;
    team2: Team;
    isRematch: boolean;
    isForbidden: boolean;
    team1Points: number;
    team2Points: number;
  }> | null => {
    if (remaining.length === 0) return [];
    const [first, ...rest] = remaining;
    for (let i = 0; i < rest.length; i++) {
      const candidate = rest[i];
      const key = [first.id, candidate.id].sort().join('::');
      const isRematch = playedPairKeys.has(key);
      const isForbidden = forbiddenPairKeys.has(key);
      if (isRematch && !allowRematch) continue;
      if (isForbidden && !allowForbidden) continue;
      const nextRemaining = rest.filter((_, idx) => idx !== i);
      const sub = solve(nextRemaining, allowRematch, allowForbidden);
      if (sub) {
        return [
          {
            team1: first,
            team2: candidate,
            isRematch,
            isForbidden,
            team1Points: pointsByTeam.get(first.id) || 0,
            team2Points: pointsByTeam.get(candidate.id) || 0,
          },
          ...sub,
        ];
      }
    }
    return null;
  };

  const pairs =
    solve(working, false, false) ||
    solve(working, true, false) ||
    solve(working, false, true) ||
    solve(working, true, true) ||
    [];

  return {
    nextRound,
    pairs,
    byeTeam,
    unfinishedCount,
    unfinishedMatches,
    isBlockedByUnfinished,
    orderedTeams,
    disqualifiedTeams,
  };
}

/**
 * 1-Click Knockout Semi-Final Seeding Generator
 * - 2+ Groups with >=2 teams each: Group A #1 vs Group B #2, Group B #1 vs Group A #2
 * - Single pool / Swiss / 1 group (4+ teams): Seed #1 vs Seed #4, Seed #2 vs Seed #3
 */
export function generateKnockoutSemiFinals(
  groups: Group[],
  teams: Team[],
  matches: Match[],
  tournament: Tournament | null
): {
  mode: 'two_groups' | 'single_pool' | 'insufficient';
  fixtures: Array<{
    stageLabel: string;
    team1: Team;
    team2: Team;
    seed1Label: string;
    seed2Label: string;
  }>;
  excludedDisqualifiedTeams: Team[];
  reason?: string;
} {
  const excludedDisqualifiedTeams = teams.filter((t) => Boolean(t.isDisqualified));
  const activeTeams = teams.filter((t) => !t.isDisqualified);
  const populatedGroups = groups
    .map((g) => ({
      group: g,
      standings: computeStandings(
        activeTeams.filter((t) => t.groupId === g.id),
        matches.filter((m) => m.groupId === g.id),
        tournament,
        false
      ),
    }))
    .filter((entry) => entry.standings.length >= 2);

  if (populatedGroups.length >= 2 && tournament?.format !== 'swiss') {
    const gA = populatedGroups[0];
    const gB = populatedGroups[1];
    return {
      mode: 'two_groups',
      fixtures: [
        {
          stageLabel: 'Semi-Final 1',
          team1: gA.standings[0].team,
          team2: gB.standings[1].team,
          seed1Label: `${gA.group.name} #1`,
          seed2Label: `${gB.group.name} #2`,
        },
        {
          stageLabel: 'Semi-Final 2',
          team1: gB.standings[0].team,
          team2: gA.standings[1].team,
          seed1Label: `${gB.group.name} #1`,
          seed2Label: `${gA.group.name} #2`,
        },
      ],
      excludedDisqualifiedTeams,
    };
  }

  const overall = computeStandings(activeTeams, matches, tournament, false);
  if (overall.length >= 4) {
    return {
      mode: 'single_pool',
      fixtures: [
        {
          stageLabel: 'Semi-Final 1',
          team1: overall[0].team,
          team2: overall[3].team,
          seed1Label: 'Seed #1',
          seed2Label: 'Seed #4',
        },
        {
          stageLabel: 'Semi-Final 2',
          team1: overall[1].team,
          team2: overall[2].team,
          seed1Label: 'Seed #2',
          seed2Label: 'Seed #3',
        },
      ],
      excludedDisqualifiedTeams,
    };
  }

  return {
    mode: 'insufficient',
    fixtures: [],
    excludedDisqualifiedTeams,
    reason: 'At least 4 active (non-disqualified) teams (or 2 groups with 2+ active teams each) are needed to generate Semi-Finals.',
  };
}

/**
 * 1-Click Grand Final & Optional 3rd-Place Match Generator from completed Semi-Finals.
 * Strictly excludes any disqualified teams from advancing in the bracket.
 */
export function generateKnockoutFinals(
  matches: Match[],
  teams: Team[]
): {
  ready: boolean;
  finalMatch: { team1: Team; team2: Team; stageLabel: string } | null;
  thirdPlaceMatch: { team1: Team; team2: Team; stageLabel: string } | null;
  note?: string;
  reason?: string;
} {
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const semis = matches.filter((m) => m.stage === 'semifinal');
  if (semis.length < 2) {
    return {
      ready: false,
      finalMatch: null,
      thirdPlaceMatch: null,
      reason: 'Generate and complete both Semi-Final matches first.',
    };
  }

  const completedSemis = semis.filter(
    (m) => m.status === 'completed' && (Boolean(m.winnerTeamId) || Boolean(m.isDoubleDisqualification))
  );
  if (completedSemis.length < 2) {
    return {
      ready: false,
      finalMatch: null,
      thirdPlaceMatch: null,
      reason: `${completedSemis.length}/2 Semi-Finals completed. Finalize both Semi-Finals to unlock the Grand Final.`,
    };
  }

  const resolveSemiSlot = (sf: Match, idx: number) => {
    const t1 = teamById.get(sf.team1Id);
    const t2 = teamById.get(sf.team2Id);
    if (sf.isDoubleDisqualification) {
      return {
        advancing: null as Team | null,
        runnerUp: null as Team | null,
        replacedName: '',
        error: `Semi-Final ${idx + 1} ended in a Double Disqualification — no eligible team can advance.`,
      };
    }

    const recordedWinner = teamById.get(sf.winnerTeamId);
    const recordedLoserId = sf.winnerTeamId === sf.team1Id ? sf.team2Id : sf.team1Id;
    const recordedLoser = teamById.get(recordedLoserId);

    if (recordedWinner && !recordedWinner.isDisqualified) {
      return {
        advancing: recordedWinner,
        runnerUp: recordedLoser && !recordedLoser.isDisqualified ? recordedLoser : null,
        replacedName: '',
        error: '',
      };
    }

    // Recorded winner is disqualified — promote the other active semi-finalist if eligible
    if (recordedLoser && !recordedLoser.isDisqualified) {
      return {
        advancing: recordedLoser,
        runnerUp: null as Team | null,
        replacedName: recordedWinner?.name || t1?.name || t2?.name || 'Disqualified winner',
        error: '',
      };
    }

    return {
      advancing: null as Team | null,
      runnerUp: null as Team | null,
      replacedName: '',
      error: `Both teams in Semi-Final ${idx + 1} are disqualified — cannot advance a finalist.`,
    };
  };

  const slot1 = resolveSemiSlot(completedSemis[0], 0);
  const slot2 = resolveSemiSlot(completedSemis[1], 1);

  if (slot1.error || slot2.error || !slot1.advancing || !slot2.advancing) {
    return {
      ready: false,
      finalMatch: null,
      thirdPlaceMatch: null,
      reason: slot1.error || slot2.error || 'Eligible semi-final advancing teams not found.',
    };
  }

  const replaced = [slot1.replacedName, slot2.replacedName].filter(Boolean);
  const note =
    replaced.length > 0
      ? `Disqualified semi-final winner (${replaced.join(', ')}) excluded from bracket progression; active opponent promoted.`
      : undefined;

  return {
    ready: true,
    finalMatch: { team1: slot1.advancing, team2: slot2.advancing, stageLabel: 'Grand Final' },
    thirdPlaceMatch:
      slot1.runnerUp && slot2.runnerUp
        ? { team1: slot1.runnerUp, team2: slot2.runnerUp, stageLabel: '3rd Place Playoff' }
        : null,
    note,
  };
}

/**
 * Formats a crisp WhatsApp-ready match result summary with top shooters and updated standings
 */
export function buildShareableMatchSummary(params: {
  tournament: Tournament | null;
  match: Match;
  group: Group | null;
  team1: Team | undefined;
  team2: Team | undefined;
  standings: StandingRow[];
}): string {
  const { tournament, match, group, team1, team2, standings } = params;
  const t1Name = team1?.name || 'Team 1';
  const t2Name = team2?.name || 'Team 2';
  const t1Code = team1?.shortCode || 'T1';
  const t2Code = team2?.shortCode || 'T2';

  const stageText = match.stageLabel
    ? match.stageLabel
    : group?.name
    ? group.name
    : match.stage === 'swiss'
    ? `Swiss Round ${match.roundNumber}`
    : 'Tournament Match';

  const winnerName =
    match.winnerTeamId === match.team1Id
      ? t1Name
      : match.winnerTeamId === match.team2Id
      ? t2Name
      : match.team1TotalScore > match.team2TotalScore
      ? t1Name
      : match.team2TotalScore > match.team1TotalScore
      ? t2Name
      : 'Match Tied';

  const shotColumns = getShotColumns(tournament);
  const isKids = isKidsTournament(tournament);

  const topFromRows = (rows: ScoreRow[], teamCode: string) => {
    const scored = rows
      .map((r) => ({
        name: r.shooterName || `Player ${r.order}`,
        teamCode,
        ...computeRowStats(r, shotColumns),
        threes: isKids ? 0 : (r.shots[8] === 1 ? 1 : 0) + (r.shots[9] === 1 ? 1 : 0),
        twos: shotColumns.reduce((acc, col) => acc + (col.group === '2p' && r.shots[col.index] === 1 ? 1 : 0), 0),
      }))
      .filter((r) => r.points > 0)
      .sort((a, b) => b.points - a.points || b.shotsMade - a.shotsMade);
    return scored[0] || null;
  };

  const top1 = topFromRows(match.team1Rows, t1Code);
  const top2 = topFromRows(match.team2Rows, t2Code);

  const lines: string[] = [];
  lines.push(`🏀 *${tournament?.name || '7 PD Carnival 2026 — Basketball Shooting Challenge'}*`);
  lines.push(`📋 *${match.matchNo}* · ${stageText} · ${match.court}`);
  lines.push('');
  if (match.isDoubleDisqualification) {
    lines.push(`*RESULT: DOUBLE DISQUALIFICATION*`);
    lines.push(`• ${t1Name} (${t1Code}) & ${t2Name} (${t2Code}): *Disqualified (0 pts)*`);
    if (match.walkoverReason) {
      lines.push(`📝 ${match.walkoverReason}`);
    }
  } else {
    lines.push(`*FINAL SCORE*`);
    lines.push(`• ${t1Name} (${t1Code}): *${match.team1TotalScore}* pts${match.team1ExtraScore > 0 ? ` (Base ${match.team1BaseScore} + TB ${match.team1ExtraScore})` : ''}`);
    lines.push(`• ${t2Name} (${t2Code}): *${match.team2TotalScore}* pts${match.team2ExtraScore > 0 ? ` (Base ${match.team2BaseScore} + TB ${match.team2ExtraScore})` : ''}`);
    lines.push(`🏆 Winner: *${winnerName}*`);
  }

  if (top1 || top2) {
    lines.push('');
    lines.push(`⭐ *Top Shooters*`);
    if (top1) {
      const highlight = isKids
        ? top1.twos > 0 ? `, ${top1.twos}×2PT` : ''
        : top1.threes > 0 ? `, ${top1.threes}×3PT` : '';
      lines.push(`• ${top1.name} (${top1.teamCode}): ${top1.points} pts (${top1.shotsMade}/${top1.attempts}${highlight})`);
    }
    if (top2) {
      const highlight = isKids
        ? top2.twos > 0 ? `, ${top2.twos}×2PT` : ''
        : top2.threes > 0 ? `, ${top2.threes}×3PT` : '';
      lines.push(`• ${top2.name} (${top2.teamCode}): ${top2.points} pts (${top2.shotsMade}/${top2.attempts}${highlight})`);
    }
  }

  if (standings.length > 0 && !isKnockoutStage(match.stage)) {
    lines.push('');
    lines.push(`📊 *Updated ${group?.name || 'Standings'} (Top ${Math.min(4, standings.length)})*`);
    standings.slice(0, 4).forEach((row, idx) => {
      const diff = row.pointDiff > 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
      lines.push(`${idx + 1}. ${row.team.name} — ${row.won}W-${row.lost}L · ${row.tournamentPoints} pts (${diff})`);
    });
  }

  return lines.join('\n');
}

export interface ParsedFixtureRow {
  matchNo: string;
  groupName: string;
  team1Name: string;
  team2Name: string;
  scheduledAt: string;
  court: string;
  umpireName: string;
  scoringJudgeName: string;
  timekeeperName: string;
  error?: string;
  team1Id?: string;
  team2Id?: string;
  groupId?: string;
}

export function parseFixturesCsv(
  csvText: string,
  teams: Team[],
  groups: Array<{ id: string; name: string }>
): ParsedFixtureRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  const firstLower = lines[0].toLowerCase();
  const dataLines =
    firstLower.includes('match') && (firstLower.includes('team 1') || firstLower.includes('team1'))
      ? lines.slice(1)
      : lines;

  const teamLookup = new Map<string, Team>();
  for (const t of teams) {
    teamLookup.set(t.name.toLowerCase().trim(), t);
    teamLookup.set(t.shortCode.toLowerCase().trim(), t);
  }
  const groupLookup = new Map<string, string>();
  for (const g of groups) {
    groupLookup.set(g.name.toLowerCase().trim(), g.id);
  }

  return dataLines.map((line, idx) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const matchNo = cols[0] || `M-${String(idx + 1).padStart(2, '0')}`;
    const groupName = cols[1] || '';
    const team1Name = cols[2] || '';
    const team2Name = cols[3] || '';
    const scheduledAt = cols[4] || '2026-11-21 | 10:00 AM';
    const court = cols[5] || 'Court 1 - Ring A';
    const umpireName = cols[6] || '';
    const scoringJudgeName = cols[7] || '';
    const timekeeperName = cols[8] || '';

    const t1 = teamLookup.get(team1Name.toLowerCase());
    const t2 = teamLookup.get(team2Name.toLowerCase());
    const gId = groupName ? groupLookup.get(groupName.toLowerCase()) || '' : t1?.groupId || '';

    let error: string | undefined;
    if (!t1) error = `Team 1 "${team1Name}" not found in tournament.`;
    else if (!t2) error = `Team 2 "${team2Name}" not found in tournament.`;
    else if (t1.id === t2.id) error = `Team 1 and Team 2 cannot be the same team.`;

    return {
      matchNo,
      groupName,
      team1Name,
      team2Name,
      scheduledAt,
      court,
      umpireName,
      scoringJudgeName,
      timekeeperName,
      team1Id: t1?.id,
      team2Id: t2?.id,
      groupId: gId,
      error,
    };
  });
}

export function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getLiveRemainingSeconds(match: Match, nowMs: number = Date.now()): number {
  if (!match.timerRunning || !match.timerStartedAtMs) {
    return Math.max(0, Math.floor(match.timerRemainingSec));
  }
  const elapsedSec = Math.floor((nowMs - match.timerStartedAtMs) / 1000);
  return Math.max(0, Math.floor(match.timerRemainingSec) - Math.max(0, elapsedSec));
}

export function triggerHaptic(kind: 'miss' | 'made' | 'clear' | 'action') {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (kind === 'made') {
      navigator.vibrate([22, 40, 32]);
    } else if (kind === 'miss') {
      navigator.vibrate(18);
    } else if (kind === 'clear') {
      navigator.vibrate(10);
    } else {
      navigator.vibrate(28);
    }
  } catch {
    // Ignore unsupported devices
  }
}

export function playAudioCue(kind: 'whistle' | 'buzzer' | 'countdown_tick' | 'countdown_final') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'whistle') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(3200, ctx.currentTime + 0.15);
      osc.frequency.exponentialRampToValueAtTime(2700, ctx.currentTime + 0.35);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.start();
      osc.stop(ctx.currentTime + 0.42);
    } else if (kind === 'countdown_tick') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else if (kind === 'countdown_final') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1320, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.start();
      osc.stop(ctx.currentTime + 0.17);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, ctx.currentTime);
      gain.gain.setValueAtTime(0.22, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
      osc.start();
      osc.stop(ctx.currentTime + 0.95);
    }
  } catch {
    // Ignore autoplay restrictions cleanly
  }
}
