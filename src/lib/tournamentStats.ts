import {
  getMaxPointsPerPlayer,
  getMaxPointsPerTeam,
  getShotColumns,
  isKidsTournament,
  Match,
  Player,
  ScoreRow,
  Team,
  Tournament,
} from '../types/tournament';
import { computeRowStats, computeTeamTableTotals } from './scoring';

export interface TournamentBreakdownRow {
  tournamentId: string;
  tournamentName: string;
  edition: string;
  isKids: boolean;
  maxTeamPoints: number;
  teamsCount: number;
  matchesScheduled: number;
  matchesPlayed: number;
  completedMatches: number;
  totalPointsScored: number;
  avgPointsPerMatch: number;
  totalShotsMade: number;
  totalShotsAttempted: number;
  overallShootingPct: number;
  avgTeamShootingPct: number;
  highestTeamScore: number;
  highestTeamName: string;
}

export interface TeamShootingStatRow {
  teamId: string;
  teamName: string;
  teamCode: string;
  accentColor: string;
  tournamentId: string;
  tournamentName: string;
  isKids: boolean;
  maxTeamPoints: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  totalPoints: number;
  avgPointsPerMatch: number;
  highestMatchScore: number;
  shotsMade: number;
  shotsAttempted: number;
  shootingPct: number;
  avgMatchShootingPct: number;
}

export interface TeamHighScoreEntry {
  key: string;
  matchId: string;
  matchNo: string;
  stageLabel: string;
  status: Match['status'];
  tournamentId: string;
  tournamentName: string;
  isKids: boolean;
  maxTeamPoints: number;
  teamId: string;
  teamName: string;
  teamCode: string;
  accentColor: string;
  opponentName: string;
  opponentCode: string;
  opponentScore: number;
  baseScore: number;
  extraScore: number;
  totalScore: number;
  shotsMade: number;
  shotsAttempted: number;
  shootingPct: number;
}

export interface PlayerSingleMatchHighEntry {
  key: string;
  matchId: string;
  matchNo: string;
  tournamentId: string;
  tournamentName: string;
  isKids: boolean;
  maxPlayerPoints: number;
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamCode: string;
  accentColor: string;
  opponentCode: string;
  points: number;
  shotsMade: number;
  attempts: number;
  shootingPct: number;
}

export interface PlayerCumulativeHighEntry {
  key: string;
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamCode: string;
  accentColor: string;
  tournamentId: string;
  tournamentName: string;
  isKids: boolean;
  matchesPlayed: number;
  totalPoints: number;
  avgPointsPerMatch: number;
  bestSingleMatchPoints: number;
  shotsMade: number;
  attempts: number;
  shootingPct: number;
}

export interface CrossTournamentStatsSummary {
  totalTournaments: number;
  totalTeams: number;
  totalMatchesPlayed: number;
  completedMatchesCount: number;
  totalPointsScored: number;
  avgPointsPerMatch: number;
  totalShotsMade: number;
  totalShotsAttempted: number;
  overallShootingPct: number;
  avgTeamShootingPct: number;
  tournamentsBreakdown: TournamentBreakdownRow[];
  teamShootingRows: TeamShootingStatRow[];
  teamHighScores: TeamHighScoreEntry[];
  playerSingleMatchHighs: PlayerSingleMatchHighEntry[];
  playerCumulativeHighs: PlayerCumulativeHighEntry[];
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function hasSideParticipated(match: Match, side: 'team1' | 'team2', rows: ScoreRow[]): boolean {
  if (match.status === 'scheduled') return false;
  if (match.status === 'completed' || match.status === 'tiebreak') return true;
  const firstSide: 'team1' | 'team2' = match.shootingFirst === 'team2' ? 'team2' : 'team1';
  if (match.activeHalf === 2 || side === firstSide) return true;
  return rows.some((r) => r.shots.some((s) => s === 1));
}

export function computeCrossTournamentStats(input: {
  tournaments: Tournament[];
  teams: Team[];
  players: Player[];
  matches: Match[];
}): CrossTournamentStatsSummary {
  const { tournaments, teams, players, matches } = input;

  const tournamentById = new Map(tournaments.map((t) => [t.id, t]));
  const teamById = new Map(teams.map((t) => [t.id, t]));

  // Accumulate per-team stats
  interface TeamAcc {
    row: TeamShootingStatRow;
    matchPctSum: number;
  }
  const teamAccMap = new Map<string, TeamAcc>();
  for (const team of teams) {
    const trn = tournamentById.get(team.tournamentId);
    if (!trn) continue;
    teamAccMap.set(team.id, {
      row: {
        teamId: team.id,
        teamName: team.name,
        teamCode: team.shortCode,
        accentColor: team.accentColor || '#1B365D',
        tournamentId: trn.id,
        tournamentName: trn.name,
        isKids: isKidsTournament(trn),
        maxTeamPoints: getMaxPointsPerTeam(trn),
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        totalPoints: 0,
        avgPointsPerMatch: 0,
        highestMatchScore: 0,
        shotsMade: 0,
        shotsAttempted: 0,
        shootingPct: 0,
        avgMatchShootingPct: 0,
      },
      matchPctSum: 0,
    });
  }

  // Accumulate per-player cumulative stats
  const playerAccMap = new Map<string, PlayerCumulativeHighEntry>();
  for (const p of players) {
    const trn = tournamentById.get(p.tournamentId);
    const team = teamById.get(p.teamId);
    if (!trn) continue;
    playerAccMap.set(p.id, {
      key: `${trn.id}:${p.id}`,
      playerId: p.id,
      playerName: p.name,
      teamId: p.teamId,
      teamName: team?.name || 'Unassigned',
      teamCode: team?.shortCode || '---',
      accentColor: team?.accentColor || '#1B365D',
      tournamentId: trn.id,
      tournamentName: trn.name,
      isKids: isKidsTournament(trn),
      matchesPlayed: 0,
      totalPoints: 0,
      avgPointsPerMatch: 0,
      bestSingleMatchPoints: 0,
      shotsMade: 0,
      attempts: 0,
      shootingPct: 0,
    });
  }

  // Accumulate per-tournament stats
  const trnAccMap = new Map<string, TournamentBreakdownRow>();
  for (const trn of tournaments) {
    const trnTeams = teams.filter((t) => t.tournamentId === trn.id);
    const trnMatches = matches.filter(
      (m) => m.tournamentId === trn.id && !m.isBye && m.team2Id !== '__BYE__'
    );
    trnAccMap.set(trn.id, {
      tournamentId: trn.id,
      tournamentName: trn.name,
      edition: trn.edition,
      isKids: isKidsTournament(trn),
      maxTeamPoints: getMaxPointsPerTeam(trn),
      teamsCount: trnTeams.length,
      matchesScheduled: trnMatches.length,
      matchesPlayed: 0,
      completedMatches: 0,
      totalPointsScored: 0,
      avgPointsPerMatch: 0,
      totalShotsMade: 0,
      totalShotsAttempted: 0,
      overallShootingPct: 0,
      avgTeamShootingPct: 0,
      highestTeamScore: 0,
      highestTeamName: '',
    });
  }

  const teamHighScores: TeamHighScoreEntry[] = [];
  const playerSingleMatchHighs: PlayerSingleMatchHighEntry[] = [];

  for (const match of matches) {
    if (match.isBye || match.team2Id === '__BYE__' || match.isDoubleDisqualification) continue;
    const trn = tournamentById.get(match.tournamentId);
    const trnRow = trnAccMap.get(match.tournamentId);
    if (!trn || !trnRow) continue;
    if (match.status === 'scheduled') continue;

    const shotColumns = getShotColumns(trn);
    const isKids = isKidsTournament(trn);
    const maxTeamPoints = getMaxPointsPerTeam(trn);
    const maxPlayerPoints = getMaxPointsPerPlayer(trn);

    const t1 = teamById.get(match.team1Id);
    const t2 = teamById.get(match.team2Id);

    const t1Participated = hasSideParticipated(match, 'team1', match.team1Rows);
    const t2Participated = hasSideParticipated(match, 'team2', match.team2Rows);
    if (!t1Participated && !t2Participated) continue;

    trnRow.matchesPlayed += 1;
    if (match.status === 'completed') {
      trnRow.completedMatches += 1;
    }

    const processSide = (
      side: 'team1' | 'team2',
      teamId: string,
      team: Team | undefined,
      opp: Team | undefined,
      oppScore: number,
      rows: ScoreRow[],
      extraScore: number,
      storedTotalScore: number
    ) => {
      const tableTotals = computeTeamTableTotals(rows, shotColumns);
      const baseScore = tableTotals.totalPoints;
      const totalScore = Math.max(baseScore + extraScore, storedTotalScore);
      const shootingPct =
        tableTotals.totalAttempts > 0
          ? round1((tableTotals.totalMade / tableTotals.totalAttempts) * 100)
          : 0;

      trnRow.totalPointsScored += totalScore;
      trnRow.totalShotsMade += tableTotals.totalMade;
      trnRow.totalShotsAttempted += tableTotals.totalAttempts;
      if (totalScore > trnRow.highestTeamScore) {
        trnRow.highestTeamScore = totalScore;
        trnRow.highestTeamName = team?.name || (side === 'team1' ? 'Team 1' : 'Team 2');
      }

      const acc = teamAccMap.get(teamId);
      if (acc) {
        acc.row.matchesPlayed += 1;
        acc.row.totalPoints += totalScore;
        acc.row.shotsMade += tableTotals.totalMade;
        acc.row.shotsAttempted += tableTotals.totalAttempts;
        if (totalScore > acc.row.highestMatchScore) {
          acc.row.highestMatchScore = totalScore;
        }
        acc.matchPctSum += shootingPct;

        if (match.status === 'completed') {
          if (match.winnerTeamId === teamId) acc.row.wins += 1;
          else if (match.winnerTeamId && match.winnerTeamId !== teamId) acc.row.losses += 1;
        }
      }

      if (totalScore > 0 || tableTotals.totalMade > 0) {
        teamHighScores.push({
          key: `${match.id}:${side}`,
          matchId: match.id,
          matchNo: match.matchNo,
          stageLabel: match.stageLabel || `R${match.roundNumber}`,
          status: match.status,
          tournamentId: trn.id,
          tournamentName: trn.name,
          isKids,
          maxTeamPoints,
          teamId,
          teamName: team?.name || (side === 'team1' ? 'Team 1' : 'Team 2'),
          teamCode: team?.shortCode || (side === 'team1' ? 'T1' : 'T2'),
          accentColor: team?.accentColor || '#1B365D',
          opponentName: opp?.name || 'Opponent',
          opponentCode: opp?.shortCode || 'OPP',
          opponentScore: oppScore,
          baseScore,
          extraScore,
          totalScore,
          shotsMade: tableTotals.totalMade,
          shotsAttempted: tableTotals.totalAttempts,
          shootingPct,
        });
      }

      const seenInMatch = new Set<string>();
      for (const row of rows) {
        const stats = computeRowStats(row, shotColumns);
        const shooterName = row.shooterName.trim();
        const shooterId = row.shooterId.trim();
        if (!shooterId && !shooterName) continue;

        const playerPct =
          stats.attempts > 0 ? round1((stats.shotsMade / stats.attempts) * 100) : 0;

        if (stats.points > 0) {
          playerSingleMatchHighs.push({
            key: `${match.id}:${side}:${row.order}:${shooterId || shooterName}`,
            matchId: match.id,
            matchNo: match.matchNo,
            tournamentId: trn.id,
            tournamentName: trn.name,
            isKids,
            maxPlayerPoints,
            playerId: shooterId || `${teamId}_${row.order}`,
            playerName: shooterName || `Player ${row.order}`,
            teamId,
            teamName: team?.name || 'Team',
            teamCode: team?.shortCode || '---',
            accentColor: team?.accentColor || '#1B365D',
            opponentCode: opp?.shortCode || 'OPP',
            points: stats.points,
            shotsMade: stats.shotsMade,
            attempts: stats.attempts,
            shootingPct: playerPct,
          });
        }

        if (shooterId) {
          const pAcc = playerAccMap.get(shooterId);
          if (pAcc) {
            if (!seenInMatch.has(shooterId)) {
              pAcc.matchesPlayed += 1;
              seenInMatch.add(shooterId);
            }
            pAcc.totalPoints += stats.points;
            pAcc.shotsMade += stats.shotsMade;
            pAcc.attempts += stats.attempts;
            if (stats.points > pAcc.bestSingleMatchPoints) {
              pAcc.bestSingleMatchPoints = stats.points;
            }
          }
        }
      }
    };

    if (t1Participated) {
      processSide(
        'team1',
        match.team1Id,
        t1,
        t2,
        match.team2TotalScore,
        match.team1Rows,
        match.team1ExtraScore,
        match.team1TotalScore
      );
    }
    if (t2Participated) {
      processSide(
        'team2',
        match.team2Id,
        t2,
        t1,
        match.team1TotalScore,
        match.team2Rows,
        match.team2ExtraScore,
        match.team2TotalScore
      );
    }
  }

  // Finalize team rows
  const teamShootingRows: TeamShootingStatRow[] = Array.from(teamAccMap.values()).map(({ row, matchPctSum }) => ({
    ...row,
    avgPointsPerMatch: row.matchesPlayed > 0 ? round1(row.totalPoints / row.matchesPlayed) : 0,
    shootingPct: row.shotsAttempted > 0 ? round1((row.shotsMade / row.shotsAttempted) * 100) : 0,
    avgMatchShootingPct: row.matchesPlayed > 0 ? round1(matchPctSum / row.matchesPlayed) : 0,
  }));

  // Finalize tournament breakdown rows
  const tournamentsBreakdown: TournamentBreakdownRow[] = Array.from(trnAccMap.values()).map((tr) => {
    const activeTeamsInTrn = teamShootingRows.filter(
      (t) => t.tournamentId === tr.tournamentId && t.shotsAttempted > 0
    );
    const avgTeamShootingPct =
      activeTeamsInTrn.length > 0
        ? round1(
            activeTeamsInTrn.reduce((sum, t) => sum + t.shootingPct, 0) / activeTeamsInTrn.length
          )
        : 0;
    return {
      ...tr,
      avgPointsPerMatch: tr.matchesPlayed > 0 ? round1(tr.totalPointsScored / tr.matchesPlayed) : 0,
      overallShootingPct:
        tr.totalShotsAttempted > 0
          ? round1((tr.totalShotsMade / tr.totalShotsAttempted) * 100)
          : 0,
      avgTeamShootingPct,
    };
  });

  // Sort high-score leaderboards
  teamHighScores.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.shootingPct !== a.shootingPct) return b.shootingPct - a.shootingPct;
    return b.shotsMade - a.shotsMade;
  });

  playerSingleMatchHighs.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.shootingPct !== a.shootingPct) return b.shootingPct - a.shootingPct;
    return b.shotsMade - a.shotsMade;
  });

  const playerCumulativeHighs: PlayerCumulativeHighEntry[] = Array.from(playerAccMap.values())
    .filter((p) => p.totalPoints > 0 || p.matchesPlayed > 0)
    .map((p) => ({
      ...p,
      avgPointsPerMatch: p.matchesPlayed > 0 ? round1(p.totalPoints / p.matchesPlayed) : 0,
      shootingPct: p.attempts > 0 ? round1((p.shotsMade / p.attempts) * 100) : 0,
    }))
    .sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.shootingPct !== a.shootingPct) return b.shootingPct - a.shootingPct;
      return b.bestSingleMatchPoints - a.bestSingleMatchPoints;
    });

  // Grand totals
  const totalPointsScored = tournamentsBreakdown.reduce((sum, t) => sum + t.totalPointsScored, 0);
  const totalMatchesPlayed = tournamentsBreakdown.reduce((sum, t) => sum + t.matchesPlayed, 0);
  const completedMatchesCount = tournamentsBreakdown.reduce((sum, t) => sum + t.completedMatches, 0);
  const totalShotsMade = tournamentsBreakdown.reduce((sum, t) => sum + t.totalShotsMade, 0);
  const totalShotsAttempted = tournamentsBreakdown.reduce((sum, t) => sum + t.totalShotsAttempted, 0);
  const teamsWithShots = teamShootingRows.filter((t) => t.shotsAttempted > 0);
  const avgTeamShootingPct =
    teamsWithShots.length > 0
      ? round1(teamsWithShots.reduce((sum, t) => sum + t.shootingPct, 0) / teamsWithShots.length)
      : 0;

  return {
    totalTournaments: tournaments.length,
    totalTeams: teamShootingRows.length,
    totalMatchesPlayed,
    completedMatchesCount,
    totalPointsScored,
    avgPointsPerMatch: totalMatchesPlayed > 0 ? round1(totalPointsScored / totalMatchesPlayed) : 0,
    totalShotsMade,
    totalShotsAttempted,
    overallShootingPct:
      totalShotsAttempted > 0 ? round1((totalShotsMade / totalShotsAttempted) * 100) : 0,
    avgTeamShootingPct,
    tournamentsBreakdown,
    teamShootingRows,
    teamHighScores,
    playerSingleMatchHighs,
    playerCumulativeHighs,
  };
}
