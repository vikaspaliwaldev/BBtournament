import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type {
  Group,
  Match,
  MatchStage,
  MatchStatus,
  Player,
  ScoreRow,
  ShotMark,
  Team,
  TieBreakRow,
  Tournament,
  TournamentFormat,
  TournamentStatus,
} from '../src/types/tournament';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const DB_PATH = path.resolve(DATA_DIR, 'tournament.db');
const LEGACY_PASSCODE_FILE = path.resolve(ROOT_DIR, '.admin-passcode.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS admin_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tournaments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    edition TEXT NOT NULL DEFAULT '2026',
    venue TEXT NOT NULL DEFAULT 'Main Court',
    start_date TEXT NOT NULL DEFAULT '2026-11-21',
    end_date TEXT NOT NULL DEFAULT '2026-11-22',
    half_duration_seconds INTEGER NOT NULL DEFAULT 300,
    win_points INTEGER NOT NULL DEFAULT 2,
    loss_points INTEGER NOT NULL DEFAULT 0,
    format TEXT NOT NULL DEFAULT 'round_robin',
    status TEXT NOT NULL DEFAULT 'upcoming',
    visibility TEXT NOT NULL DEFAULT 'public',
    created_by TEXT NOT NULL DEFAULT 'admin',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    display_order INTEGER NOT NULL DEFAULT 0,
    visibility TEXT NOT NULL DEFAULT 'public',
    created_by TEXT NOT NULL DEFAULT 'admin',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS teams (
    id TEXT PRIMARY KEY,
    tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    group_id TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    short_code TEXT NOT NULL,
    captain_name TEXT NOT NULL DEFAULT '',
    accent_color TEXT NOT NULL DEFAULT '#1B365D',
    visibility TEXT NOT NULL DEFAULT 'public',
    created_by TEXT NOT NULL DEFAULT 'admin',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    jersey_number TEXT NOT NULL DEFAULT '',
    is_captain INTEGER NOT NULL DEFAULT 0,
    visibility TEXT NOT NULL DEFAULT 'public',
    created_by TEXT NOT NULL DEFAULT 'admin',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    group_id TEXT NOT NULL DEFAULT '',
    match_no TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'group',
    round_number INTEGER NOT NULL DEFAULT 1,
    stage_label TEXT NOT NULL DEFAULT '',
    scheduled_at TEXT NOT NULL DEFAULT '',
    court TEXT NOT NULL DEFAULT 'Court 1 - Ring A',
    team1_id TEXT NOT NULL,
    team2_id TEXT NOT NULL,
    toss_winner TEXT NOT NULL DEFAULT '',
    shooting_first TEXT NOT NULL DEFAULT '',
    umpire_name TEXT NOT NULL DEFAULT '',
    scoring_judge_name TEXT NOT NULL DEFAULT '',
    timekeeper_name TEXT NOT NULL DEFAULT '',
    half_duration_seconds INTEGER NOT NULL DEFAULT 300,
    status TEXT NOT NULL DEFAULT 'scheduled',
    active_half INTEGER NOT NULL DEFAULT 1,
    timer_running INTEGER NOT NULL DEFAULT 0,
    timer_remaining_sec INTEGER NOT NULL DEFAULT 300,
    timer_started_at_ms INTEGER NOT NULL DEFAULT 0,
    team1_rows TEXT NOT NULL,
    team2_rows TEXT NOT NULL,
    team1_tie_break TEXT NOT NULL,
    team2_tie_break TEXT NOT NULL,
    team1_base_score INTEGER NOT NULL DEFAULT 0,
    team2_base_score INTEGER NOT NULL DEFAULT 0,
    team1_extra_score INTEGER NOT NULL DEFAULT 0,
    team2_extra_score INTEGER NOT NULL DEFAULT 0,
    team1_total_score INTEGER NOT NULL DEFAULT 0,
    team2_total_score INTEGER NOT NULL DEFAULT 0,
    winner_team_id TEXT NOT NULL DEFAULT '',
    umpire_signature TEXT NOT NULL DEFAULT '',
    judge_signature TEXT NOT NULL DEFAULT '',
    team1_captain_signature TEXT NOT NULL DEFAULT '',
    team2_captain_signature TEXT NOT NULL DEFAULT '',
    visibility TEXT NOT NULL DEFAULT 'public',
    created_by TEXT NOT NULL DEFAULT 'admin',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_groups_trn ON groups(tournament_id);
  CREATE INDEX IF NOT EXISTS idx_teams_trn ON teams(tournament_id);
  CREATE INDEX IF NOT EXISTS idx_players_trn ON players(tournament_id);
  CREATE INDEX IF NOT EXISTS idx_players_team ON players(team_id);
  CREATE INDEX IF NOT EXISTS idx_matches_trn ON matches(tournament_id);
`);

// Safe idempotent column migrations for existing tournament.db files
(function ensureSchemaColumns() {
  const ensureColumn = (table: string, col: string, ddl: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
    }
  };
  ensureColumn('tournaments', 'swiss_rounds', 'INTEGER NOT NULL DEFAULT 3');
  ensureColumn('tournaments', 'parallel_courts', 'INTEGER NOT NULL DEFAULT 2');
  ensureColumn('tournaments', 'daily_start_time', "TEXT NOT NULL DEFAULT '07:30'");
  ensureColumn('tournaments', 'slot_duration_minutes', 'INTEGER NOT NULL DEFAULT 15');
  ensureColumn('tournaments', 'round_break_minutes', 'INTEGER NOT NULL DEFAULT 10');
  ensureColumn('tournaments', 'forbidden_pairs', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('matches', 'walkover_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('matches', 'is_bye', 'INTEGER NOT NULL DEFAULT 0');
})();

// Migrate existing .admin-passcode.json into SQLite admin_settings if present
(function migrateLegacyPasscode() {
  try {
    const existing = db
      .prepare('SELECT value FROM admin_settings WHERE key = ?')
      .get('admin_passcode') as { value?: string } | undefined;
    if (!existing && fs.existsSync(LEGACY_PASSCODE_FILE)) {
      const raw = fs.readFileSync(LEGACY_PASSCODE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as { salt?: string; hash?: string };
      if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
        db.prepare(
          'INSERT OR IGNORE INTO admin_settings (key, value, updated_at) VALUES (?, ?, ?)'
        ).run('admin_passcode', raw, new Date().toISOString());
      }
    }
  } catch {
    // Ignore migration errors safely
  }
})();

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function clampStr(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function nowIso(): string {
  return new Date().toISOString();
}

export function emptyScoreRows(players: Array<{ id: string; name: string }> = []): ScoreRow[] {
  return [1, 2, 3, 4, 5].map((order, idx) => {
    const p = players[idx];
    return {
      order,
      shooterId: p ? p.id : '',
      shooterName: p ? p.name : '',
      feederId: '',
      feederName: '',
      shots: [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1] as ShotMark[],
    };
  });
}

export function emptyTieBreakRows(rows: ScoreRow[]): TieBreakRow[] {
  return [1, 2, 3, 4, 5].map((order, idx) => ({
    order,
    shooterId: rows[idx]?.shooterId || '',
    shooterName: rows[idx]?.shooterName || '',
    points: -1,
  }));
}

function sanitizeScoreRows(raw: unknown): ScoreRow[] {
  const arr = Array.isArray(raw) ? raw : [];
  return [0, 1, 2, 3, 4].map((i) => {
    const item = (arr[i] || {}) as Partial<ScoreRow>;
    const rawShots = Array.isArray(item.shots) ? item.shots : [];
    const shots: ShotMark[] = Array.from({ length: 10 }, (_, idx) => {
      const v = rawShots[idx];
      return v === 1 ? 1 : v === 0 ? 0 : -1;
    });
    return {
      order: i + 1,
      shooterId: clampStr(item.shooterId, 128),
      shooterName: clampStr(item.shooterName, 80),
      feederId: clampStr(item.feederId, 128),
      feederName: clampStr(item.feederName, 80),
      shots,
    };
  });
}

function sanitizeTieBreakRows(raw: unknown): TieBreakRow[] {
  const arr = Array.isArray(raw) ? raw : [];
  return [0, 1, 2, 3, 4].map((i) => {
    const item = (arr[i] || {}) as Partial<TieBreakRow>;
    const p = item.points;
    const points: -1 | 0 | 1 | 2 | 3 = p === 0 || p === 1 || p === 2 || p === 3 ? p : -1;
    return {
      order: i + 1,
      shooterId: clampStr(item.shooterId, 128),
      shooterName: clampStr(item.shooterName, 80),
      points,
    };
  });
}

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ==================== ADMIN PASSCODE STORAGE IN SQLITE ====================

export interface StoredPasscodeRecord {
  salt: string;
  hash: string;
  createdAt: string;
}

export function getStoredPasscodeRecord(): StoredPasscodeRecord | null {
  const row = db
    .prepare('SELECT value FROM admin_settings WHERE key = ?')
    .get('admin_passcode') as { value?: string } | undefined;
  if (!row?.value) return null;
  try {
    const parsed = JSON.parse(row.value) as Partial<StoredPasscodeRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePasscodeRecordOnce(record: StoredPasscodeRecord): boolean {
  const result = db
    .prepare('INSERT OR IGNORE INTO admin_settings (key, value, updated_at) VALUES (?, ?, ?)')
    .run('admin_passcode', JSON.stringify(record), nowIso());
  return Number(result.changes) > 0;
}

export function getOrCreateSessionSecret(): string {
  const existing = db
    .prepare('SELECT value FROM admin_settings WHERE key = ?')
    .get('admin_session_secret') as { value?: string } | undefined;
  if (typeof existing?.value === 'string' && existing.value.length >= 32) {
    return existing.value;
  }
  const fresh = crypto.randomBytes(32).toString('hex');
  db.prepare(
    'INSERT OR IGNORE INTO admin_settings (key, value, updated_at) VALUES (?, ?, ?)'
  ).run('admin_session_secret', fresh, nowIso());
  const stored = db
    .prepare('SELECT value FROM admin_settings WHERE key = ?')
    .get('admin_session_secret') as { value?: string } | undefined;
  return stored?.value || fresh;
}

// ==================== ROW MAPPERS ====================

type DbRow = Record<string, unknown>;

function sanitizeForbiddenPairs(raw: unknown): Array<[string, string]> {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Array<[string, string]> = [];
  for (const item of raw) {
    if (!Array.isArray(item) || item.length < 2) continue;
    const a = clampStr(item[0], 128);
    const b = clampStr(item[1], 128);
    if (!a || !b || a === b) continue;
    const key = [a, b].sort().join('::');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([a, b]);
    if (out.length >= 200) break;
  }
  return out;
}

function sanitizeTimeHHMM(raw: unknown, fallback = '07:30'): string {
  const s = clampStr(raw, 10);
  return /^\d{2}:\d{2}$/.test(s) ? s : fallback;
}

function mapTournament(r: DbRow): Tournament {
  return {
    id: String(r.id),
    name: String(r.name),
    edition: String(r.edition),
    venue: String(r.venue),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    halfDurationSeconds: Number(r.half_duration_seconds),
    winPoints: Number(r.win_points),
    lossPoints: Number(r.loss_points),
    format: (r.format === 'swiss' ? 'swiss' : 'round_robin') as TournamentFormat,
    swissRounds: Math.min(12, Math.max(1, Number(r.swiss_rounds) || 3)),
    parallelCourts: Math.min(8, Math.max(1, Number(r.parallel_courts) || 2)),
    dailyStartTime: sanitizeTimeHHMM(r.daily_start_time, '07:30'),
    slotDurationMinutes: Math.min(60, Math.max(5, Number(r.slot_duration_minutes) || 15)),
    roundBreakMinutes: Math.min(60, Math.max(0, Number(r.round_break_minutes) || 10)),
    forbiddenPairs: sanitizeForbiddenPairs(parseJsonSafe(String(r.forbidden_pairs || '[]'), [])),
    status: (r.status === 'live' || r.status === 'completed' ? r.status : 'upcoming') as TournamentStatus,
    visibility: 'public',
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapGroup(r: DbRow): Group {
  return {
    id: String(r.id),
    tournamentId: String(r.tournament_id),
    name: String(r.name),
    displayOrder: Number(r.display_order),
    visibility: 'public',
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapTeam(r: DbRow): Team {
  return {
    id: String(r.id),
    tournamentId: String(r.tournament_id),
    groupId: String(r.group_id),
    name: String(r.name),
    shortCode: String(r.short_code),
    captainName: String(r.captain_name),
    accentColor: String(r.accent_color),
    visibility: 'public',
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapPlayer(r: DbRow): Player {
  return {
    id: String(r.id),
    tournamentId: String(r.tournament_id),
    teamId: String(r.team_id),
    name: String(r.name),
    jerseyNumber: String(r.jersey_number),
    isCaptain: Boolean(r.is_captain),
    visibility: 'public',
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapMatch(r: DbRow): Match {
  const validStages: MatchStage[] = ['group', 'swiss', 'semifinal', 'third_place', 'final'];
  const stage = validStages.includes(r.stage as MatchStage) ? (r.stage as MatchStage) : 'group';
  const validStatuses: MatchStatus[] = ['scheduled', 'live', 'tiebreak', 'completed'];
  const status = validStatuses.includes(r.status as MatchStatus) ? (r.status as MatchStatus) : 'scheduled';
  return {
    id: String(r.id),
    tournamentId: String(r.tournament_id),
    groupId: String(r.group_id),
    matchNo: String(r.match_no),
    stage,
    roundNumber: Number(r.round_number) || 1,
    stageLabel: String(r.stage_label || ''),
    scheduledAt: String(r.scheduled_at),
    court: String(r.court),
    team1Id: String(r.team1_id),
    team2Id: String(r.team2_id),
    tossWinner: r.toss_winner === 'team1' || r.toss_winner === 'team2' ? r.toss_winner : '',
    shootingFirst: r.shooting_first === 'team1' || r.shooting_first === 'team2' ? r.shooting_first : '',
    umpireName: String(r.umpire_name),
    scoringJudgeName: String(r.scoring_judge_name),
    timekeeperName: String(r.timekeeper_name),
    halfDurationSeconds: Number(r.half_duration_seconds),
    status,
    activeHalf: Number(r.active_half) === 2 ? 2 : 1,
    timerRunning: Boolean(r.timer_running),
    timerRemainingSec: Number(r.timer_remaining_sec),
    timerStartedAtMs: Number(r.timer_started_at_ms),
    team1Rows: sanitizeScoreRows(parseJsonSafe(String(r.team1_rows), [])),
    team2Rows: sanitizeScoreRows(parseJsonSafe(String(r.team2_rows), [])),
    team1TieBreak: sanitizeTieBreakRows(parseJsonSafe(String(r.team1_tie_break), [])),
    team2TieBreak: sanitizeTieBreakRows(parseJsonSafe(String(r.team2_tie_break), [])),
    team1BaseScore: Number(r.team1_base_score),
    team2BaseScore: Number(r.team2_base_score),
    team1ExtraScore: Number(r.team1_extra_score),
    team2ExtraScore: Number(r.team2_extra_score),
    team1TotalScore: Number(r.team1_total_score),
    team2TotalScore: Number(r.team2_total_score),
    winnerTeamId: String(r.winner_team_id),
    walkoverReason: String(r.walkover_reason || ''),
    isBye: Boolean(r.is_bye),
    umpireSignature: String(r.umpire_signature),
    judgeSignature: String(r.judge_signature),
    team1CaptainSignature: String(r.team1_captain_signature),
    team2CaptainSignature: String(r.team2_captain_signature),
    visibility: 'public',
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

// ==================== QUERIES ====================

export function listTournaments(): Tournament[] {
  const rows = db
    .prepare('SELECT * FROM tournaments ORDER BY start_date DESC, created_at DESC')
    .all() as DbRow[];
  return rows.map(mapTournament);
}

export function getTournamentState(tournamentId: string): {
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
} {
  const trnRow = db
    .prepare('SELECT * FROM tournaments WHERE id = ?')
    .get(tournamentId) as DbRow | undefined;
  if (!trnRow) {
    return { tournament: null, groups: [], teams: [], players: [], matches: [] };
  }

  const groups = (
    db
      .prepare('SELECT * FROM groups WHERE tournament_id = ? ORDER BY display_order ASC, name ASC')
      .all(tournamentId) as DbRow[]
  ).map(mapGroup);

  const teams = (
    db
      .prepare('SELECT * FROM teams WHERE tournament_id = ? ORDER BY name ASC')
      .all(tournamentId) as DbRow[]
  ).map(mapTeam);

  const players = (
    db
      .prepare('SELECT * FROM players WHERE tournament_id = ? ORDER BY name ASC')
      .all(tournamentId) as DbRow[]
  ).map(mapPlayer);

  const matches = (
    db.prepare('SELECT * FROM matches WHERE tournament_id = ?').all(tournamentId) as DbRow[]
  )
    .map(mapMatch)
    .sort((a, b) => a.matchNo.localeCompare(b.matchNo, undefined, { numeric: true }));

  return {
    tournament: mapTournament(trnRow),
    groups,
    teams,
    players,
    matches,
  };
}

// ==================== MUTATIONS ====================

export function createTournamentRow(input: {
  name: string;
  edition?: string;
  venue?: string;
  startDate?: string;
  endDate?: string;
  halfDurationSeconds?: number;
  winPoints?: number;
  lossPoints?: number;
  format?: TournamentFormat;
  swissRounds?: number;
  parallelCourts?: number;
  dailyStartTime?: string;
  slotDurationMinutes?: number;
  roundBreakMinutes?: number;
  forbiddenPairs?: Array<[string, string]>;
  status?: TournamentStatus;
}): Tournament {
  const id = makeId('trn');
  const ts = nowIso();
  const format: TournamentFormat = input.format === 'swiss' ? 'swiss' : 'round_robin';
  const status: TournamentStatus =
    input.status === 'live' || input.status === 'completed' ? input.status : 'upcoming';

  db.prepare(
    `INSERT INTO tournaments (
      id, name, edition, venue, start_date, end_date,
      half_duration_seconds, win_points, loss_points, format,
      swiss_rounds, parallel_courts, daily_start_time, slot_duration_minutes, round_break_minutes, forbidden_pairs,
      status, visibility, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', 'admin', ?, ?)`
  ).run(
    id,
    clampStr(input.name, 120) || 'Basketball Shooting Challenge',
    clampStr(input.edition, 40) || '2026',
    clampStr(input.venue, 120) || '7 Plumeria Drive Court',
    clampStr(input.startDate, 32) || '2026-12-05',
    clampStr(input.endDate, 32) || '2026-12-06',
    Math.min(1800, Math.max(60, Math.round(Number(input.halfDurationSeconds) || 300))),
    Math.min(10, Math.max(1, Math.round(Number(input.winPoints) || 2))),
    Math.min(5, Math.max(0, Math.round(Number(input.lossPoints) || 0))),
    format,
    Math.min(12, Math.max(1, Math.round(Number(input.swissRounds) || 3))),
    Math.min(8, Math.max(1, Math.round(Number(input.parallelCourts) || 2))),
    sanitizeTimeHHMM(input.dailyStartTime, '07:30'),
    Math.min(60, Math.max(5, Math.round(Number(input.slotDurationMinutes) || 15))),
    Math.min(60, Math.max(0, Math.round(Number(input.roundBreakMinutes ?? 10)))),
    JSON.stringify(sanitizeForbiddenPairs(input.forbiddenPairs)),
    status,
    ts,
    ts
  );

  const row = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) as DbRow;
  return mapTournament(row);
}

export function updateTournamentRow(
  id: string,
  updates: Partial<{
    name: string;
    edition: string;
    venue: string;
    startDate: string;
    endDate: string;
    halfDurationSeconds: number;
    winPoints: number;
    lossPoints: number;
    format: TournamentFormat;
    swissRounds: number;
    parallelCourts: number;
    dailyStartTime: string;
    slotDurationMinutes: number;
    roundBreakMinutes: number;
    forbiddenPairs: Array<[string, string]>;
    status: TournamentStatus;
  }>
): Tournament | null {
  const existing = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) as DbRow | undefined;
  if (!existing) return null;

  const cur = mapTournament(existing);
  const nextFormat: TournamentFormat =
    updates.format === 'swiss'
      ? 'swiss'
      : updates.format === 'round_robin'
      ? 'round_robin'
      : cur.format;
  const nextStatus: TournamentStatus =
    updates.status === 'upcoming' || updates.status === 'live' || updates.status === 'completed'
      ? updates.status
      : cur.status;

  db.prepare(
    `UPDATE tournaments SET
      name = ?, edition = ?, venue = ?, start_date = ?, end_date = ?,
      half_duration_seconds = ?, win_points = ?, loss_points = ?,
      format = ?, swiss_rounds = ?, parallel_courts = ?, daily_start_time = ?,
      slot_duration_minutes = ?, round_break_minutes = ?, forbidden_pairs = ?,
      status = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    updates.name !== undefined ? clampStr(updates.name, 120) || cur.name : cur.name,
    updates.edition !== undefined ? clampStr(updates.edition, 40) : cur.edition,
    updates.venue !== undefined ? clampStr(updates.venue, 120) : cur.venue,
    updates.startDate !== undefined ? clampStr(updates.startDate, 32) : cur.startDate,
    updates.endDate !== undefined ? clampStr(updates.endDate, 32) : cur.endDate,
    updates.halfDurationSeconds !== undefined
      ? Math.min(1800, Math.max(60, Math.round(Number(updates.halfDurationSeconds) || 300)))
      : cur.halfDurationSeconds,
    updates.winPoints !== undefined
      ? Math.min(10, Math.max(1, Math.round(Number(updates.winPoints) || 2)))
      : cur.winPoints,
    updates.lossPoints !== undefined
      ? Math.min(5, Math.max(0, Math.round(Number(updates.lossPoints) || 0)))
      : cur.lossPoints,
    nextFormat,
    updates.swissRounds !== undefined
      ? Math.min(12, Math.max(1, Math.round(Number(updates.swissRounds) || 3)))
      : cur.swissRounds ?? 3,
    updates.parallelCourts !== undefined
      ? Math.min(8, Math.max(1, Math.round(Number(updates.parallelCourts) || 2)))
      : cur.parallelCourts ?? 2,
    updates.dailyStartTime !== undefined
      ? sanitizeTimeHHMM(updates.dailyStartTime, cur.dailyStartTime || '07:30')
      : cur.dailyStartTime || '07:30',
    updates.slotDurationMinutes !== undefined
      ? Math.min(60, Math.max(5, Math.round(Number(updates.slotDurationMinutes) || 15)))
      : cur.slotDurationMinutes ?? 15,
    updates.roundBreakMinutes !== undefined
      ? Math.min(60, Math.max(0, Math.round(Number(updates.roundBreakMinutes))))
      : cur.roundBreakMinutes ?? 10,
    updates.forbiddenPairs !== undefined
      ? JSON.stringify(sanitizeForbiddenPairs(updates.forbiddenPairs))
      : JSON.stringify(cur.forbiddenPairs || []),
    nextStatus,
    nowIso(),
    id
  );

  const row = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) as DbRow;
  return mapTournament(row);
}

export function deleteTournamentRow(id: string): boolean {
  const res = db.prepare('DELETE FROM tournaments WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function createGroupRow(tournamentId: string, name: string, displayOrder: number): Group {
  const id = makeId('grp');
  const ts = nowIso();
  db.prepare(
    `INSERT INTO groups (id, tournament_id, name, display_order, visibility, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'public', 'admin', ?, ?)`
  ).run(
    id,
    clampStr(tournamentId, 128),
    clampStr(name, 60) || 'Group A',
    Math.min(100, Math.max(0, Math.round(Number(displayOrder) || 0))),
    ts,
    ts
  );
  return mapGroup(db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as DbRow);
}

export function updateGroupRow(
  id: string,
  updates: Partial<{ name: string; displayOrder: number }>
): Group | null {
  const existing = db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as DbRow | undefined;
  if (!existing) return null;
  const cur = mapGroup(existing);
  db.prepare('UPDATE groups SET name = ?, display_order = ?, updated_at = ? WHERE id = ?').run(
    updates.name !== undefined ? clampStr(updates.name, 60) || cur.name : cur.name,
    updates.displayOrder !== undefined
      ? Math.min(100, Math.max(0, Math.round(Number(updates.displayOrder) || 0)))
      : cur.displayOrder,
    nowIso(),
    id
  );
  return mapGroup(db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as DbRow);
}

export function deleteGroupRow(id: string): { deleted: boolean; tournamentId: string } {
  const existing = db.prepare('SELECT tournament_id FROM groups WHERE id = ?').get(id) as
    | { tournament_id: string }
    | undefined;
  if (!existing) return { deleted: false, tournamentId: '' };
  db.prepare('UPDATE teams SET group_id = ? WHERE group_id = ?').run('', id);
  db.prepare('DELETE FROM groups WHERE id = ?').run(id);
  return { deleted: true, tournamentId: existing.tournament_id };
}

export function createTeamRow(input: {
  tournamentId: string;
  groupId?: string;
  name: string;
  shortCode?: string;
  captainName?: string;
  accentColor?: string;
}): Team {
  const id = makeId('tm');
  const ts = nowIso();
  const cleanName = clampStr(input.name, 80) || 'Team';
  const shortCode = clampStr(input.shortCode, 6).toUpperCase() || cleanName.slice(0, 3).toUpperCase();
  db.prepare(
    `INSERT INTO teams (id, tournament_id, group_id, name, short_code, captain_name, accent_color, visibility, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'public', 'admin', ?, ?)`
  ).run(
    id,
    clampStr(input.tournamentId, 128),
    clampStr(input.groupId, 128),
    cleanName,
    shortCode,
    clampStr(input.captainName, 80),
    clampStr(input.accentColor, 16) || '#1B365D',
    ts,
    ts
  );
  return mapTeam(db.prepare('SELECT * FROM teams WHERE id = ?').get(id) as DbRow);
}

export function updateTeamRow(
  id: string,
  updates: Partial<{ groupId: string; name: string; shortCode: string; captainName: string; accentColor: string }>
): Team | null {
  const existing = db.prepare('SELECT * FROM teams WHERE id = ?').get(id) as DbRow | undefined;
  if (!existing) return null;
  const cur = mapTeam(existing);
  db.prepare(
    `UPDATE teams SET group_id = ?, name = ?, short_code = ?, captain_name = ?, accent_color = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    updates.groupId !== undefined ? clampStr(updates.groupId, 128) : cur.groupId,
    updates.name !== undefined ? clampStr(updates.name, 80) || cur.name : cur.name,
    updates.shortCode !== undefined
      ? clampStr(updates.shortCode, 6).toUpperCase() || cur.shortCode
      : cur.shortCode,
    updates.captainName !== undefined ? clampStr(updates.captainName, 80) : cur.captainName,
    updates.accentColor !== undefined ? clampStr(updates.accentColor, 16) || cur.accentColor : cur.accentColor,
    nowIso(),
    id
  );
  return mapTeam(db.prepare('SELECT * FROM teams WHERE id = ?').get(id) as DbRow);
}

export function deleteTeamRow(id: string): { deleted: boolean; tournamentId: string } {
  const existing = db.prepare('SELECT tournament_id FROM teams WHERE id = ?').get(id) as
    | { tournament_id: string }
    | undefined;
  if (!existing) return { deleted: false, tournamentId: '' };
  db.prepare('DELETE FROM teams WHERE id = ?').run(id);
  return { deleted: true, tournamentId: existing.tournament_id };
}

export function createPlayerRow(input: {
  tournamentId: string;
  teamId: string;
  name: string;
  jerseyNumber?: string;
  isCaptain?: boolean;
}): Player {
  const id = makeId('plr');
  const ts = nowIso();
  db.prepare(
    `INSERT INTO players (id, tournament_id, team_id, name, jersey_number, is_captain, visibility, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'public', 'admin', ?, ?)`
  ).run(
    id,
    clampStr(input.tournamentId, 128),
    clampStr(input.teamId, 128),
    clampStr(input.name, 80) || 'Player',
    clampStr(input.jerseyNumber, 6),
    input.isCaptain ? 1 : 0,
    ts,
    ts
  );
  return mapPlayer(db.prepare('SELECT * FROM players WHERE id = ?').get(id) as DbRow);
}

export function updatePlayerRow(
  id: string,
  updates: Partial<{ name: string; jerseyNumber: string; isCaptain: boolean }>
): Player | null {
  const existing = db.prepare('SELECT * FROM players WHERE id = ?').get(id) as DbRow | undefined;
  if (!existing) return null;
  const cur = mapPlayer(existing);
  db.prepare(
    `UPDATE players SET name = ?, jersey_number = ?, is_captain = ?, updated_at = ? WHERE id = ?`
  ).run(
    updates.name !== undefined ? clampStr(updates.name, 80) || cur.name : cur.name,
    updates.jerseyNumber !== undefined ? clampStr(updates.jerseyNumber, 6) : cur.jerseyNumber,
    updates.isCaptain !== undefined ? (updates.isCaptain ? 1 : 0) : cur.isCaptain ? 1 : 0,
    nowIso(),
    id
  );
  return mapPlayer(db.prepare('SELECT * FROM players WHERE id = ?').get(id) as DbRow);
}

export function deletePlayerRow(id: string): { deleted: boolean; tournamentId: string } {
  const existing = db.prepare('SELECT tournament_id FROM players WHERE id = ?').get(id) as
    | { tournament_id: string }
    | undefined;
  if (!existing) return { deleted: false, tournamentId: '' };
  db.prepare('DELETE FROM players WHERE id = ?').run(id);
  return { deleted: true, tournamentId: existing.tournament_id };
}

export function createMatchRow(input: {
  tournamentId: string;
  groupId?: string;
  matchNo?: string;
  stage?: MatchStage;
  roundNumber?: number;
  stageLabel?: string;
  scheduledAt?: string;
  court?: string;
  team1Id: string;
  team2Id: string;
  umpireName?: string;
  scoringJudgeName?: string;
  timekeeperName?: string;
  halfDurationSeconds?: number;
  isBye?: boolean;
  walkoverReason?: string;
  team1Players?: Array<{ id: string; name: string }>;
  team2Players?: Array<{ id: string; name: string }>;
}): Match {
  const id = makeId('mtc');
  const ts = nowIso();
  const halfSec = Math.min(1800, Math.max(60, Math.round(Number(input.halfDurationSeconds) || 300)));
  const validStages: MatchStage[] = ['group', 'swiss', 'semifinal', 'third_place', 'final'];
  const stage: MatchStage = validStages.includes(input.stage as MatchStage)
    ? (input.stage as MatchStage)
    : 'group';
  const roundNumber = Math.min(99, Math.max(1, Math.round(Number(input.roundNumber) || 1)));
  const isBye = Boolean(input.isBye) || input.team2Id === '__BYE__';
  const initialStatus: MatchStatus = isBye ? 'completed' : 'scheduled';
  const initialWinner = isBye ? clampStr(input.team1Id, 128) : '';
  const initialWalkover = isBye
    ? clampStr(input.walkoverReason, 160) || 'Official Swiss Bye (Odd Team Count)'
    : clampStr(input.walkoverReason, 160);

  // If callers didn't pass players, auto-pull first 5 registered players from SQLite
  const t1Players =
    input.team1Players && input.team1Players.length > 0
      ? input.team1Players
      : (db
          .prepare('SELECT id, name FROM players WHERE team_id = ? ORDER BY is_captain DESC, name ASC LIMIT 5')
          .all(input.team1Id) as Array<{ id: string; name: string }>);
  const t2Players = isBye
    ? []
    : input.team2Players && input.team2Players.length > 0
    ? input.team2Players
    : (db
        .prepare('SELECT id, name FROM players WHERE team_id = ? ORDER BY is_captain DESC, name ASC LIMIT 5')
        .all(input.team2Id) as Array<{ id: string; name: string }>);

  const team1Rows = emptyScoreRows(t1Players);
  const team2Rows = emptyScoreRows(t2Players);
  const team1TieBreak = emptyTieBreakRows(team1Rows);
  const team2TieBreak = emptyTieBreakRows(team2Rows);

  db.prepare(
    `INSERT INTO matches (
      id, tournament_id, group_id, match_no, stage, round_number, stage_label,
      scheduled_at, court, team1_id, team2_id, toss_winner, shooting_first,
      umpire_name, scoring_judge_name, timekeeper_name, half_duration_seconds,
      status, active_half, timer_running, timer_remaining_sec, timer_started_at_ms,
      team1_rows, team2_rows, team1_tie_break, team2_tie_break,
      team1_base_score, team2_base_score, team1_extra_score, team2_extra_score,
      team1_total_score, team2_total_score, winner_team_id, walkover_reason, is_bye,
      umpire_signature, judge_signature, team1_captain_signature, team2_captain_signature,
      visibility, created_by, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, '', '',
      ?, ?, ?, ?,
      ?, 1, 0, ?, 0,
      ?, ?, ?, ?,
      0, 0, 0, 0,
      0, 0, ?, ?, ?,
      '', '', '', '',
      'public', 'admin', ?, ?
    )`
  ).run(
    id,
    clampStr(input.tournamentId, 128),
    clampStr(input.groupId, 128),
    clampStr(input.matchNo, 24) || 'M-01',
    stage,
    roundNumber,
    clampStr(input.stageLabel, 60),
    clampStr(input.scheduledAt, 64) || '2026-12-05 | 07:30 AM',
    clampStr(input.court, 80) || 'Court 1 - Ring A',
    clampStr(input.team1Id, 128),
    isBye ? '__BYE__' : clampStr(input.team2Id, 128),
    clampStr(input.umpireName, 80),
    clampStr(input.scoringJudgeName, 80),
    clampStr(input.timekeeperName, 80),
    halfSec,
    initialStatus,
    halfSec,
    JSON.stringify(team1Rows),
    JSON.stringify(team2Rows),
    JSON.stringify(team1TieBreak),
    JSON.stringify(team2TieBreak),
    initialWinner,
    initialWalkover,
    isBye ? 1 : 0,
    ts,
    ts
  );

  return mapMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as DbRow);
}

export function updateMatchRow(
  id: string,
  updates: Partial<Omit<Match, 'id' | 'tournamentId' | 'visibility' | 'createdBy' | 'createdAt' | 'updatedAt'>>
): Match | null {
  const existing = db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as DbRow | undefined;
  if (!existing) return null;
  const cur = mapMatch(existing);

  const validStages: MatchStage[] = ['group', 'swiss', 'semifinal', 'third_place', 'final'];
  const validStatuses: MatchStatus[] = ['scheduled', 'live', 'tiebreak', 'completed'];

  const nextStage: MatchStage =
    updates.stage && validStages.includes(updates.stage) ? updates.stage : cur.stage;
  const nextStatus: MatchStatus =
    updates.status && validStatuses.includes(updates.status) ? updates.status : cur.status;
  const nextToss =
    updates.tossWinner !== undefined
      ? updates.tossWinner === 'team1' || updates.tossWinner === 'team2'
        ? updates.tossWinner
        : ''
      : cur.tossWinner;
  const nextFirst =
    updates.shootingFirst !== undefined
      ? updates.shootingFirst === 'team1' || updates.shootingFirst === 'team2'
        ? updates.shootingFirst
        : ''
      : cur.shootingFirst || '';

  const nextT1Rows = updates.team1Rows !== undefined ? sanitizeScoreRows(updates.team1Rows) : cur.team1Rows;
  const nextT2Rows = updates.team2Rows !== undefined ? sanitizeScoreRows(updates.team2Rows) : cur.team2Rows;
  const nextT1TB =
    updates.team1TieBreak !== undefined ? sanitizeTieBreakRows(updates.team1TieBreak) : cur.team1TieBreak;
  const nextT2TB =
    updates.team2TieBreak !== undefined ? sanitizeTieBreakRows(updates.team2TieBreak) : cur.team2TieBreak;

  db.prepare(
    `UPDATE matches SET
      group_id = ?, match_no = ?, stage = ?, round_number = ?, stage_label = ?,
      scheduled_at = ?, court = ?, team1_id = ?, team2_id = ?,
      toss_winner = ?, shooting_first = ?,
      umpire_name = ?, scoring_judge_name = ?, timekeeper_name = ?,
      half_duration_seconds = ?, status = ?, active_half = ?,
      timer_running = ?, timer_remaining_sec = ?, timer_started_at_ms = ?,
      team1_rows = ?, team2_rows = ?, team1_tie_break = ?, team2_tie_break = ?,
      team1_base_score = ?, team2_base_score = ?,
      team1_extra_score = ?, team2_extra_score = ?,
      team1_total_score = ?, team2_total_score = ?,
      winner_team_id = ?, walkover_reason = ?, is_bye = ?,
      umpire_signature = ?, judge_signature = ?,
      team1_captain_signature = ?, team2_captain_signature = ?,
      updated_at = ?
    WHERE id = ?`
  ).run(
    updates.groupId !== undefined ? clampStr(updates.groupId, 128) : cur.groupId,
    updates.matchNo !== undefined ? clampStr(updates.matchNo, 24) || cur.matchNo : cur.matchNo,
    nextStage,
    updates.roundNumber !== undefined
      ? Math.min(99, Math.max(1, Math.round(Number(updates.roundNumber) || 1)))
      : cur.roundNumber,
    updates.stageLabel !== undefined ? clampStr(updates.stageLabel, 60) : cur.stageLabel,
    updates.scheduledAt !== undefined ? clampStr(updates.scheduledAt, 64) : cur.scheduledAt,
    updates.court !== undefined ? clampStr(updates.court, 80) : cur.court,
    updates.team1Id !== undefined ? clampStr(updates.team1Id, 128) : cur.team1Id,
    updates.team2Id !== undefined ? clampStr(updates.team2Id, 128) : cur.team2Id,
    nextToss,
    nextFirst,
    updates.umpireName !== undefined ? clampStr(updates.umpireName, 80) : cur.umpireName,
    updates.scoringJudgeName !== undefined ? clampStr(updates.scoringJudgeName, 80) : cur.scoringJudgeName,
    updates.timekeeperName !== undefined ? clampStr(updates.timekeeperName, 80) : cur.timekeeperName,
    updates.halfDurationSeconds !== undefined
      ? Math.min(1800, Math.max(60, Math.round(Number(updates.halfDurationSeconds) || 300)))
      : cur.halfDurationSeconds,
    nextStatus,
    updates.activeHalf !== undefined ? (updates.activeHalf === 2 ? 2 : 1) : cur.activeHalf,
    updates.timerRunning !== undefined ? (updates.timerRunning ? 1 : 0) : cur.timerRunning ? 1 : 0,
    updates.timerRemainingSec !== undefined
      ? Math.min(1800, Math.max(0, Math.round(Number(updates.timerRemainingSec) || 0)))
      : cur.timerRemainingSec,
    updates.timerStartedAtMs !== undefined
      ? Math.max(0, Math.round(Number(updates.timerStartedAtMs) || 0))
      : cur.timerStartedAtMs,
    JSON.stringify(nextT1Rows),
    JSON.stringify(nextT2Rows),
    JSON.stringify(nextT1TB),
    JSON.stringify(nextT2TB),
    updates.team1BaseScore !== undefined
      ? Math.min(200, Math.max(0, Math.round(Number(updates.team1BaseScore) || 0)))
      : cur.team1BaseScore,
    updates.team2BaseScore !== undefined
      ? Math.min(200, Math.max(0, Math.round(Number(updates.team2BaseScore) || 0)))
      : cur.team2BaseScore,
    updates.team1ExtraScore !== undefined
      ? Math.min(50, Math.max(0, Math.round(Number(updates.team1ExtraScore) || 0)))
      : cur.team1ExtraScore,
    updates.team2ExtraScore !== undefined
      ? Math.min(50, Math.max(0, Math.round(Number(updates.team2ExtraScore) || 0)))
      : cur.team2ExtraScore,
    updates.team1TotalScore !== undefined
      ? Math.min(250, Math.max(0, Math.round(Number(updates.team1TotalScore) || 0)))
      : cur.team1TotalScore,
    updates.team2TotalScore !== undefined
      ? Math.min(250, Math.max(0, Math.round(Number(updates.team2TotalScore) || 0)))
      : cur.team2TotalScore,
    updates.winnerTeamId !== undefined ? clampStr(updates.winnerTeamId, 128) : cur.winnerTeamId,
    updates.walkoverReason !== undefined ? clampStr(updates.walkoverReason, 160) : cur.walkoverReason || '',
    updates.isBye !== undefined ? (updates.isBye ? 1 : 0) : cur.isBye ? 1 : 0,
    updates.umpireSignature !== undefined ? clampStr(updates.umpireSignature, 80) : cur.umpireSignature,
    updates.judgeSignature !== undefined ? clampStr(updates.judgeSignature, 80) : cur.judgeSignature,
    updates.team1CaptainSignature !== undefined
      ? clampStr(updates.team1CaptainSignature, 80)
      : cur.team1CaptainSignature,
    updates.team2CaptainSignature !== undefined
      ? clampStr(updates.team2CaptainSignature, 80)
      : cur.team2CaptainSignature,
    nowIso(),
    id
  );

  return mapMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as DbRow);
}

/**
 * Reset / Restart any match cleanly back to Scheduled state
 */
export function resetMatchRow(id: string, keepLineups = true): Match | null {
  const existing = db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as DbRow | undefined;
  if (!existing) return null;
  const cur = mapMatch(existing);

  let nextT1Rows: ScoreRow[];
  let nextT2Rows: ScoreRow[];

  if (keepLineups) {
    nextT1Rows = cur.team1Rows.map((r, i) => ({
      ...r,
      order: i + 1,
      shots: [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1] as ShotMark[],
    }));
    nextT2Rows = cur.team2Rows.map((r, i) => ({
      ...r,
      order: i + 1,
      shots: [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1] as ShotMark[],
    }));
  } else {
    const t1Players = db
      .prepare('SELECT id, name FROM players WHERE team_id = ? ORDER BY is_captain DESC, name ASC LIMIT 5')
      .all(cur.team1Id) as Array<{ id: string; name: string }>;
    const t2Players = db
      .prepare('SELECT id, name FROM players WHERE team_id = ? ORDER BY is_captain DESC, name ASC LIMIT 5')
      .all(cur.team2Id) as Array<{ id: string; name: string }>;
    nextT1Rows = emptyScoreRows(t1Players);
    nextT2Rows = emptyScoreRows(t2Players);
  }

  const nextT1TB = emptyTieBreakRows(nextT1Rows);
  const nextT2TB = emptyTieBreakRows(nextT2Rows);

  db.prepare(
    `UPDATE matches SET
      toss_winner = '',
      shooting_first = '',
      status = 'scheduled',
      active_half = 1,
      timer_running = 0,
      timer_remaining_sec = ?,
      timer_started_at_ms = 0,
      team1_rows = ?,
      team2_rows = ?,
      team1_tie_break = ?,
      team2_tie_break = ?,
      team1_base_score = 0,
      team2_base_score = 0,
      team1_extra_score = 0,
      team2_extra_score = 0,
      team1_total_score = 0,
      team2_total_score = 0,
      winner_team_id = '',
      walkover_reason = '',
      umpire_signature = '',
      judge_signature = '',
      team1_captain_signature = '',
      team2_captain_signature = '',
      updated_at = ?
    WHERE id = ?`
  ).run(
    cur.halfDurationSeconds,
    JSON.stringify(nextT1Rows),
    JSON.stringify(nextT2Rows),
    JSON.stringify(nextT1TB),
    JSON.stringify(nextT2TB),
    nowIso(),
    id
  );

  return mapMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as DbRow);
}

/**
 * Award a Bye / Walkover win when one team fails to report
 */
export function awardMatchWalkoverRow(
  id: string,
  winnerTeamId: string,
  reason?: string
): Match | null {
  const existing = db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as DbRow | undefined;
  if (!existing) return null;
  const cur = mapMatch(existing);
  if (winnerTeamId !== cur.team1Id && winnerTeamId !== cur.team2Id) {
    return null;
  }

  const cleanReason =
    clampStr(reason, 160) || 'Walkover / Bye Awarded (Opponent Failed to Report)';

  db.prepare(
    `UPDATE matches SET
      status = 'completed',
      timer_running = 0,
      timer_started_at_ms = 0,
      winner_team_id = ?,
      walkover_reason = ?,
      updated_at = ?
    WHERE id = ?`
  ).run(winnerTeamId, cleanReason, nowIso(), id);

  return mapMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as DbRow);
}

/**
 * Reset a specific Round: either reset all scores to 0-0 (keep fixtures) or delete the round's fixtures
 * (optionally also clearing subsequent rounds & knockouts so Swiss re-draws stay consistent).
 */
export function resetRoundRows(
  tournamentId: string,
  roundNumber: number,
  options: { mode: 'scores' | 'delete'; includeLaterRounds?: boolean; stage?: 'swiss' | 'group' | 'knockout' | 'all' }
): { affected: number } {
  const existing = db.prepare('SELECT id FROM tournaments WHERE id = ?').get(tournamentId) as
    | { id: string }
    | undefined;
  if (!existing) return { affected: 0 };

  const allMatches = (
    db.prepare('SELECT * FROM matches WHERE tournament_id = ?').all(tournamentId) as DbRow[]
  ).map(mapMatch);

  const stageFilter = options.stage || 'all';
  const targetMatches = allMatches.filter((m) => {
    const isKo = m.stage === 'semifinal' || m.stage === 'third_place' || m.stage === 'final';
    if (stageFilter === 'knockout') {
      return isKo;
    }
    if (stageFilter === 'swiss' && m.stage !== 'swiss') {
      return Boolean(options.includeLaterRounds && isKo);
    }
    if (stageFilter === 'group' && m.stage !== 'group') {
      return Boolean(options.includeLaterRounds && isKo);
    }
    if (isKo) {
      return Boolean(options.includeLaterRounds);
    }
    return options.includeLaterRounds ? m.roundNumber >= roundNumber : m.roundNumber === roundNumber;
  });

  if (targetMatches.length === 0) return { affected: 0 };

  db.exec('BEGIN');
  try {
    if (options.mode === 'delete') {
      const del = db.prepare('DELETE FROM matches WHERE id = ?');
      for (const m of targetMatches) {
        del.run(m.id);
      }
    } else {
      for (const m of targetMatches) {
        if (!m.isBye) {
          resetMatchRow(m.id, true);
        }
      }
    }
    db.exec('COMMIT');
    return { affected: targetMatches.length };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Reset an entire Tournament for clean dry-run testing:
 * - 'reset_scores': resets every match back to 0-0 Scheduled (preserves fixtures, teams, players)
 * - 'clear_fixtures': deletes all matches & resets status to 'upcoming' (preserves teams, players, groups, forbidden pairs)
 */
export function resetTournamentRows(
  tournamentId: string,
  mode: 'reset_scores' | 'clear_fixtures'
): { affected: number } {
  const existing = db.prepare('SELECT id FROM tournaments WHERE id = ?').get(tournamentId) as
    | { id: string }
    | undefined;
  if (!existing) return { affected: 0 };

  const allMatches = (
    db.prepare('SELECT * FROM matches WHERE tournament_id = ?').all(tournamentId) as DbRow[]
  ).map(mapMatch);

  db.exec('BEGIN');
  try {
    if (mode === 'clear_fixtures') {
      db.prepare('DELETE FROM matches WHERE tournament_id = ?').run(tournamentId);
      db.prepare('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?').run(
        'upcoming',
        nowIso(),
        tournamentId
      );
    } else {
      for (const m of allMatches) {
        if (!m.isBye) {
          resetMatchRow(m.id, true);
        }
      }
      db.prepare('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?').run(
        'upcoming',
        nowIso(),
        tournamentId
      );
    }
    db.exec('COMMIT');
    return { affected: allMatches.length };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function deleteMatchRow(id: string): { deleted: boolean; tournamentId: string } {
  const existing = db.prepare('SELECT tournament_id FROM matches WHERE id = ?').get(id) as
    | { tournament_id: string }
    | undefined;
  if (!existing) return { deleted: false, tournamentId: '' };
  db.prepare('DELETE FROM matches WHERE id = ?').run(id);
  return { deleted: true, tournamentId: existing.tournament_id };
}

// ==================== 1-CLICK 7 PD CARNIVAL 2026 STARTER SEED ====================

export function seedOfficialCarnivalInSqlite(): Tournament {
  db.exec('BEGIN');
  try {
    const trn = createTournamentRow({
      name: '7 PD Carnival 2026 — Basketball Shooting Challenge',
      edition: 'Carnival 2026',
      venue: '7 Plumeria Drive Sports Court',
      startDate: '2026-11-21',
      endDate: '2026-11-22',
      halfDurationSeconds: 300,
      winPoints: 2,
      lossPoints: 0,
      format: 'round_robin',
      status: 'live',
    });

    const grpA = createGroupRow(trn.id, 'Group A', 1);
    const grpB = createGroupRow(trn.id, 'Group B', 2);

    const teamsSeed = [
      {
        groupId: grpA.id,
        name: 'Team Alpha',
        shortCode: 'ALP',
        captainName: 'Aarav Mehta',
        accentColor: '#1B365D',
        players: [
          { name: 'Aarav Mehta', jersey: '7', captain: true },
          { name: 'Rohan Kulkarni', jersey: '11', captain: false },
          { name: 'Siddharth Rao', jersey: '23', captain: false },
          { name: 'Kabir Deshmukh', jersey: '4', captain: false },
          { name: 'Vikram Joshi', jersey: '15', captain: false },
          { name: 'Pranav Nair', jersey: '30', captain: false },
        ],
      },
      {
        groupId: grpA.id,
        name: 'Team Beta',
        shortCode: 'BET',
        captainName: 'Devansh Sharma',
        accentColor: '#EA580C',
        players: [
          { name: 'Devansh Sharma', jersey: '10', captain: true },
          { name: 'Nikhil Verma', jersey: '5', captain: false },
          { name: 'Arjun Kapoor', jersey: '14', captain: false },
          { name: 'Aniket Patil', jersey: '21', captain: false },
          { name: 'Tanmay Gupta', jersey: '8', captain: false },
          { name: 'Omkar Sawant', jersey: '19', captain: false },
        ],
      },
      {
        groupId: grpA.id,
        name: 'Plumeria Strikers',
        shortCode: 'PST',
        captainName: 'Karan Malhotra',
        accentColor: '#15803D',
        players: [
          { name: 'Karan Malhotra', jersey: '3', captain: true },
          { name: 'Harshvardhan Jain', jersey: '9', captain: false },
          { name: 'Mihir Gokhale', jersey: '12', captain: false },
          { name: 'Yashwant Singh', jersey: '24', captain: false },
          { name: 'Aditya Bhat', jersey: '33', captain: false },
        ],
      },
      {
        groupId: grpB.id,
        name: 'Tower 7 Hoopers',
        shortCode: 'T7H',
        captainName: 'Rishabh Agarwal',
        accentColor: '#6D28D9',
        players: [
          { name: 'Rishabh Agarwal', jersey: '1', captain: true },
          { name: 'Saurabh Tiwari', jersey: '6', captain: false },
          { name: 'Chirag Shah', jersey: '18', captain: false },
          { name: 'Manav Bansal', jersey: '22', captain: false },
          { name: 'Kunal Chawla', jersey: '45', captain: false },
        ],
      },
      {
        groupId: grpB.id,
        name: 'Skyline Swish',
        shortCode: 'SKY',
        captainName: 'Varun Iyer',
        accentColor: '#0F766E',
        players: [
          { name: 'Varun Iyer', jersey: '2', captain: true },
          { name: 'Gaurav Menon', jersey: '13', captain: false },
          { name: 'Neelabh Roy', jersey: '17', captain: false },
          { name: 'Shreyas Pillai', jersey: '27', captain: false },
          { name: 'Dhruv Sinha', jersey: '40', captain: false },
        ],
      },
      {
        groupId: grpB.id,
        name: 'Court Kings 7PD',
        shortCode: 'CK7',
        captainName: 'Aryan Deshpande',
        accentColor: '#B91C1C',
        players: [
          { name: 'Aryan Deshpande', jersey: '20', captain: true },
          { name: 'Pratik Bhosale', jersey: '25', captain: false },
          { name: 'Samarth Kulkarni', jersey: '31', captain: false },
          { name: 'Vedant Joshi', jersey: '34', captain: false },
          { name: 'Reyansh Shah', jersey: '44', captain: false },
        ],
      },
    ];

    const createdTeams: Team[] = [];
    for (const ts of teamsSeed) {
      const team = createTeamRow({
        tournamentId: trn.id,
        groupId: ts.groupId,
        name: ts.name,
        shortCode: ts.shortCode,
        captainName: ts.captainName,
        accentColor: ts.accentColor,
      });
      createdTeams.push(team);
      for (const p of ts.players) {
        createPlayerRow({
          tournamentId: trn.id,
          teamId: team.id,
          name: p.name,
          jerseyNumber: p.jersey,
          isCaptain: p.captain,
        });
      }
    }

    const fixturesSeed = [
      { matchNo: 'M-01', groupId: grpA.id, t1: createdTeams[0].id, t2: createdTeams[1].id, scheduledAt: '2026-11-21 | 10:00 AM', court: 'Court 1 - Ring A' },
      { matchNo: 'M-02', groupId: grpA.id, t1: createdTeams[1].id, t2: createdTeams[2].id, scheduledAt: '2026-11-21 | 10:20 AM', court: 'Court 1 - Ring A' },
      { matchNo: 'M-03', groupId: grpA.id, t1: createdTeams[0].id, t2: createdTeams[2].id, scheduledAt: '2026-11-21 | 10:40 AM', court: 'Court 1 - Ring A' },
      { matchNo: 'M-04', groupId: grpB.id, t1: createdTeams[3].id, t2: createdTeams[4].id, scheduledAt: '2026-11-21 | 11:00 AM', court: 'Court 1 - Ring B' },
      { matchNo: 'M-05', groupId: grpB.id, t1: createdTeams[4].id, t2: createdTeams[5].id, scheduledAt: '2026-11-21 | 11:20 AM', court: 'Court 1 - Ring B' },
      { matchNo: 'M-06', groupId: grpB.id, t1: createdTeams[3].id, t2: createdTeams[5].id, scheduledAt: '2026-11-21 | 11:40 AM', court: 'Court 1 - Ring B' },
    ];

    for (const fx of fixturesSeed) {
      createMatchRow({
        tournamentId: trn.id,
        groupId: fx.groupId,
        matchNo: fx.matchNo,
        stage: 'group',
        roundNumber: 1,
        scheduledAt: fx.scheduledAt,
        court: fx.court,
        team1Id: fx.t1,
        team2Id: fx.t2,
        umpireName: 'Referee Desk',
        scoringJudgeName: '7PD Scoring Judge',
        timekeeperName: 'Court Timekeeper',
        halfDurationSeconds: 300,
      });
    }

    db.exec('COMMIT');
    return trn;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
