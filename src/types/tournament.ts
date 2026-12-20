export type TournamentStatus = 'upcoming' | 'live' | 'completed';
export type TournamentFormat = 'round_robin' | 'swiss';
export type MatchStatus = 'scheduled' | 'live' | 'tiebreak' | 'completed';
export type MatchStage = 'group' | 'swiss' | 'semifinal' | 'third_place' | 'final';

// Shot value in each of the 10 columns: 0 = attempted & unsuccessful (default), 1 = made basket (-1 legacy unattempted treated as 0)
export type ShotMark = -1 | 0 | 1;

export interface ShotColumnMeta {
  index: number;
  label: string;
  group: 'ft' | '1p' | '2p' | '3p';
  groupTitle: string;
  points: 1 | 2 | 3;
}

export const SHOT_COLUMNS: ShotColumnMeta[] = [
  { index: 0, label: 'FT 1', group: 'ft', groupTitle: 'Free Throws (1 Pt)', points: 1 },
  { index: 1, label: 'FT 2', group: 'ft', groupTitle: 'Free Throws (1 Pt)', points: 1 },
  { index: 2, label: '1P #1', group: '1p', groupTitle: '1-Pointers: Green (1 Pt)', points: 1 },
  { index: 3, label: '1P #2', group: '1p', groupTitle: '1-Pointers: Green (1 Pt)', points: 1 },
  { index: 4, label: '1P #3', group: '1p', groupTitle: '1-Pointers: Green (1 Pt)', points: 1 },
  { index: 5, label: '2P #1', group: '2p', groupTitle: '2-Pointers: Mid-Range (2 Pts)', points: 2 },
  { index: 6, label: '2P #2', group: '2p', groupTitle: '2-Pointers: Mid-Range (2 Pts)', points: 2 },
  { index: 7, label: '2P #3', group: '2p', groupTitle: '2-Pointers: Mid-Range (2 Pts)', points: 2 },
  { index: 8, label: '3P #1', group: '3p', groupTitle: '3-Pointers: Arc (3 Pts)', points: 3 },
  { index: 9, label: '3P #2', group: '3p', groupTitle: '3-Pointers: Arc (3 Pts)', points: 3 },
];

export const KIDS_SHOT_COLUMNS: ShotColumnMeta[] = [
  { index: 0, label: 'FT 1', group: 'ft', groupTitle: 'Free Throws (1 Pt)', points: 1 },
  { index: 1, label: 'FT 2', group: 'ft', groupTitle: 'Free Throws (1 Pt)', points: 1 },
  { index: 2, label: '1P #1', group: '1p', groupTitle: '1-Pointers: Green (1 Pt)', points: 1 },
  { index: 3, label: '1P #2', group: '1p', groupTitle: '1-Pointers: Green (1 Pt)', points: 1 },
  { index: 4, label: '1P #3', group: '1p', groupTitle: '1-Pointers: Green (1 Pt)', points: 1 },
  { index: 5, label: '2P #1', group: '2p', groupTitle: '2-Pointers: Mid-Range (2 Pts)', points: 2 },
  { index: 6, label: '2P #2', group: '2p', groupTitle: '2-Pointers: Mid-Range (2 Pts)', points: 2 },
  { index: 7, label: '2P #3', group: '2p', groupTitle: '2-Pointers: Mid-Range (2 Pts)', points: 2 },
  { index: 8, label: '2P #4', group: '2p', groupTitle: '2-Pointers: Mid-Range (2 Pts)', points: 2 },
  { index: 9, label: '2P #5', group: '2p', groupTitle: '2-Pointers: Mid-Range (2 Pts)', points: 2 },
];

export const MAX_SHOTS_PER_PLAYER = 10;
export const MAX_SHOTS_PER_TEAM = 50;
export const MAX_POINTS_PER_PLAYER = 17; // 2*1 + 3*1 + 3*2 + 2*3
export const MAX_POINTS_PER_TEAM = 85;
export const MAX_POINTS_PER_PLAYER_KIDS = 15; // 2*1 + 3*1 + 5*2 (no 3-pointers)
export const MAX_POINTS_PER_TEAM_KIDS = 75;

export function isKidsTournament(
  tournament: Pick<Tournament, 'name' | 'edition'> | null | undefined
): boolean {
  if (!tournament) return false;
  const combined = `${tournament.name || ''} ${tournament.edition || ''}`;
  return /\bkid'?s?\b|\bjunior\b/i.test(combined);
}

export function getShotColumns(
  tournament?: Pick<Tournament, 'name' | 'edition'> | null
): ShotColumnMeta[] {
  return isKidsTournament(tournament) ? KIDS_SHOT_COLUMNS : SHOT_COLUMNS;
}

export function getMaxPointsPerPlayer(
  tournament?: Pick<Tournament, 'name' | 'edition'> | null
): number {
  return isKidsTournament(tournament) ? MAX_POINTS_PER_PLAYER_KIDS : MAX_POINTS_PER_PLAYER;
}

export function getMaxPointsPerTeam(
  tournament?: Pick<Tournament, 'name' | 'edition'> | null
): number {
  return isKidsTournament(tournament) ? MAX_POINTS_PER_TEAM_KIDS : MAX_POINTS_PER_TEAM;
}

export interface Tournament {
  id: string;
  name: string;
  edition: string;
  venue: string;
  startDate: string;
  endDate: string;
  halfDurationSeconds: number;
  winPoints: number;
  lossPoints: number;
  format: TournamentFormat;
  swissRounds?: number;
  parallelCourts?: number;
  dailyStartTime?: string; // HH:MM 24h e.g. '07:30'
  slotDurationMinutes?: number; // e.g. 15 min per match
  roundBreakMinutes?: number; // e.g. 10 min break between rounds
  forbiddenPairs?: Array<[string, string]>;
  status: TournamentStatus;
  visibility: 'public';
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Group {
  id: string;
  tournamentId: string;
  name: string;
  displayOrder: number;
  visibility: 'public';
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Team {
  id: string;
  tournamentId: string;
  groupId: string;
  name: string;
  shortCode: string;
  captainName: string;
  accentColor: string;
  isDisqualified?: boolean;
  disqualificationReason?: string;
  disqualifiedAt?: string;
  visibility: 'public';
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Player {
  id: string;
  tournamentId: string;
  teamId: string;
  name: string;
  jerseyNumber: string;
  isCaptain: boolean;
  visibility: 'public';
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ScoreRow {
  order: number; // 1..5
  shooterId: string;
  shooterName: string;
  feederId: string;
  feederName: string;
  shots: ShotMark[]; // length 10
}

export interface TieBreakRow {
  order: number; // 1..5
  shooterId: string;
  shooterName: string;
  points: -1 | 0 | 1 | 2 | 3; // -1 = not yet taken
}

export interface Match {
  id: string;
  tournamentId: string;
  groupId: string;
  matchNo: string;
  stage: MatchStage;
  roundNumber: number;
  stageLabel: string;
  scheduledAt: string;
  court: string;
  team1Id: string;
  team2Id: string;
  tossWinner: '' | 'team1' | 'team2';
  shootingFirst?: '' | 'team1' | 'team2';
  umpireName: string;
  scoringJudgeName: string;
  timekeeperName: string;
  halfDurationSeconds: number;
  status: MatchStatus;
  activeHalf: 1 | 2;
  timerRunning: boolean;
  timerRemainingSec: number;
  timerStartedAtMs: number;
  team1Rows: ScoreRow[];
  team2Rows: ScoreRow[];
  team1TieBreak: TieBreakRow[];
  team2TieBreak: TieBreakRow[];
  team1BaseScore: number;
  team2BaseScore: number;
  team1ExtraScore: number;
  team2ExtraScore: number;
  team1TotalScore: number;
  team2TotalScore: number;
  winnerTeamId: string;
  walkoverReason?: string;
  isBye?: boolean;
  isDoubleDisqualification?: boolean;
  umpireSignature: string;
  judgeSignature: string;
  team1CaptainSignature: string;
  team2CaptainSignature: string;
  visibility: 'public';
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StandingRow {
  team: Team;
  played: number;
  won: number;
  lost: number;
  byes?: number;
  tieBreakWins: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  shotsMade: number;
  shotsAttempted: number;
  accuracyPct: number;
  buchholz: number;
  tournamentPoints: number;
}

export interface PlayerStatRow {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamCode: string;
  matchesPlayed: number;
  attempts: number;
  shotsMade: number;
  points: number;
  threePointersMade: number;
  twoPointersMade: number;
  onePointersMade: number;
  freeThrowsMade: number;
  accuracyPct: number;
}

export interface TournamentAwards {
  goldenArm: PlayerStatRow | null;
  threePointKing: PlayerStatRow | null;
  twoPointKing: PlayerStatRow | null;
  sharpShooter: PlayerStatRow | null;
  bestTeamHalf: {
    teamId: string;
    teamName: string;
    teamCode: string;
    matchNo: string;
    opponentName: string;
    score: number;
    shotsMade: number;
    shotsAttempted: number;
  } | null;
}

export interface PairingWarning {
  teamSide: 'team1' | 'team2';
  rowOrder: number;
  severity: 'error' | 'warning';
  message: string;
}

export type NavTab = 'overview' | 'fixtures' | 'standings' | 'teams' | 'rules' | 'scoresheet';
