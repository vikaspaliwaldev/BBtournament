import { Match, ScoreRow, SHOT_COLUMNS, ShotColumnMeta } from '../types/tournament';
import { computeRowStats } from './scoring';

export type OverlayPosition = 'bottom' | 'top';
export type OverlayStyle = 'bar' | 'compact';

export interface BroadcastOverlayParams {
  tournamentId: string;
  court: string;
  matchId: string;
  position: OverlayPosition;
  style: OverlayStyle;
  showShooter: boolean;
  demoBg: boolean;
}

export interface BroadcastOverlayConfig {
  tournamentId: string;
  mode: 'court' | 'match';
  court: string;
  matchId: string;
  position: OverlayPosition;
  style: OverlayStyle;
  showShooter: boolean;
  demoBg?: boolean;
}

export type OverlayAutoState = 'live' | 'final' | 'up_next' | 'waiting';

const FINAL_HOLD_WINDOW_MS = 5 * 60 * 1000; // Hold FINAL banner for 5 min before showing UP NEXT

/**
 * Detects whether the current URL is opened in YouTube / PRISM / OBS broadcast overlay mode.
 * Returns null for normal interactive app usage.
 */
export function parseOverlayParams(search: string): BroadcastOverlayParams | null {
  const sp = new URLSearchParams(search);
  const rawOverlay = sp.get('overlay');
  if (!rawOverlay || rawOverlay === '0' || rawOverlay.toLowerCase() === 'false') {
    return null;
  }

  const posRaw = (sp.get('pos') || 'bottom').toLowerCase();
  const styleRaw = (sp.get('style') || 'bar').toLowerCase();
  const shooterRaw = sp.get('shooter');
  const demoRaw = sp.get('demo');

  return {
    tournamentId: (sp.get('tournament') || '').trim(),
    court: (sp.get('court') || '').trim(),
    matchId: (sp.get('match') || '').trim(),
    position: posRaw === 'top' ? 'top' : 'bottom',
    style: styleRaw === 'compact' ? 'compact' : 'bar',
    showShooter: shooterRaw !== '0' && shooterRaw !== 'false',
    demoBg: demoRaw === '1' || demoRaw === 'true',
  };
}

/**
 * Builds a clean shareable overlay URL for PRISM Live Studio or OBS Browser Source.
 */
export function buildOverlayUrl(
  origin: string,
  pathname: string,
  config: BroadcastOverlayConfig
): string {
  const sp = new URLSearchParams();
  sp.set('overlay', '1');
  if (config.tournamentId) sp.set('tournament', config.tournamentId);
  if (config.mode === 'match' && config.matchId) {
    sp.set('match', config.matchId);
  } else if (config.court) {
    sp.set('court', config.court);
  }
  if (config.position !== 'bottom') sp.set('pos', config.position);
  if (config.style !== 'bar') sp.set('style', config.style);
  if (!config.showShooter) sp.set('shooter', '0');
  if (config.demoBg) sp.set('demo', '1');

  const cleanPath = pathname || '/';
  return `${origin}${cleanPath}?${sp.toString()}`;
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function compareScheduledOrder(a: Match, b: Match): number {
  const aTime = (a.scheduledAt || '').trim();
  const bTime = (b.scheduledAt || '').trim();
  if (aTime && bTime && aTime !== bTime) return aTime.localeCompare(bTime);
  if (a.roundNumber !== b.roundNumber) return (a.roundNumber || 0) - (b.roundNumber || 0);
  return (a.matchNo || '').localeCompare(b.matchNo || '', undefined, { numeric: true });
}

/**
 * Auto-selects the best match to display on a live broadcast overlay:
 * - Match lock mode: always returns that exact match.
 * - Court auto-follow mode (or tournament auto mode):
 *   1. Any LIVE or TIE-BREAK match (switches immediately when a new match starts)
 *   2. Recently COMPLETED match (within 5 minutes, so TV viewers see the FINAL score)
 *   3. Next SCHEDULED match (UP NEXT preview)
 *   4. Most recently COMPLETED match (if all matches on the court have finished)
 */
export function resolveOverlayMatch(
  matches: Match[],
  params: { matchId?: string; court?: string },
  nowMs: number
): { match: Match | null; autoState: OverlayAutoState } {
  const nonByeMatches = matches.filter((m) => !m.isBye);

  if (params.matchId) {
    const exact = nonByeMatches.find((m) => m.id === params.matchId) || null;
    if (!exact) return { match: null, autoState: 'waiting' };
    if (exact.status === 'live' || exact.status === 'tiebreak') {
      return { match: exact, autoState: 'live' };
    }
    if (exact.status === 'completed') {
      return { match: exact, autoState: 'final' };
    }
    return { match: exact, autoState: 'up_next' };
  }

  const targetCourt = (params.court || '').trim().toLowerCase();
  const scoped = targetCourt
    ? nonByeMatches.filter((m) => (m.court || '').trim().toLowerCase() === targetCourt)
    : nonByeMatches;

  if (scoped.length === 0) {
    return { match: null, autoState: 'waiting' };
  }

  // 1. Live or Tie-Break match takes top priority
  const liveCandidates = scoped.filter((m) => m.status === 'live' || m.status === 'tiebreak');
  if (liveCandidates.length > 0) {
    liveCandidates.sort((a, b) => {
      if (a.timerRunning !== b.timerRunning) return a.timerRunning ? -1 : 1;
      const diff = parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt);
      if (diff !== 0) return diff;
      return compareScheduledOrder(a, b);
    });
    return { match: liveCandidates[0], autoState: 'live' };
  }

  // 2. Check completed & scheduled pools
  const completedCandidates = scoped
    .filter((m) => m.status === 'completed')
    .sort((a, b) => {
      const diff = parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt);
      if (diff !== 0) return diff;
      return compareScheduledOrder(b, a);
    });

  const scheduledCandidates = scoped
    .filter((m) => m.status === 'scheduled')
    .sort(compareScheduledOrder);

  // Hold FINAL result for 5 minutes after match completion before flipping to UP NEXT
  if (completedCandidates.length > 0) {
    const latestCompleted = completedCandidates[0];
    const completedAtMs = parseTimestampMs(latestCompleted.updatedAt);
    const recentlyFinished = completedAtMs > 0 && nowMs - completedAtMs <= FINAL_HOLD_WINDOW_MS;
    if (recentlyFinished || scheduledCandidates.length === 0) {
      return { match: latestCompleted, autoState: 'final' };
    }
  }

  // 3. Next scheduled match on this court
  if (scheduledCandidates.length > 0) {
    return { match: scheduledCandidates[0], autoState: 'up_next' };
  }

  return { match: null, autoState: 'waiting' };
}

export interface ActiveShooterSummary {
  order: number;
  name: string;
  points: number;
  attempts: number;
  shotsMade: number;
}

/**
 * Picks the currently active shooter from the active half's 5-row scoresheet
 * so the broadcast ticker can display live shooter progress.
 */
export function getActiveShooterSummary(
  rows: ScoreRow[],
  shotColumns: ShotColumnMeta[] = SHOT_COLUMNS
): ActiveShooterSummary | null {
  if (!rows || rows.length === 0) return null;

  const statsList = rows.map((row) => ({
    row,
    stats: computeRowStats(row, shotColumns),
  }));

  // Most recent named shooter who has scored baskets in this half
  for (let i = statsList.length - 1; i >= 0; i--) {
    if (statsList[i].stats.shotsMade > 0 && statsList[i].row.shooterName) {
      return {
        order: statsList[i].row.order,
        name: statsList[i].row.shooterName,
        points: statsList[i].stats.points,
        attempts: statsList[i].stats.attempts,
        shotsMade: statsList[i].stats.shotsMade,
      };
    }
  }

  // Otherwise, first named shooter in the lineup
  const firstNamed = statsList.find((item) => item.row.shooterName);
  if (firstNamed) {
    return {
      order: firstNamed.row.order,
      name: firstNamed.row.shooterName,
      points: firstNamed.stats.points,
      attempts: firstNamed.stats.attempts,
      shotsMade: firstNamed.stats.shotsMade,
    };
  }

  return null;
}

export function getAvailableCourts(matches: Match[]): string[] {
  const seen = new Map<string, string>();
  for (const m of matches) {
    const raw = (m.court || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) seen.set(key, raw);
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  );
}

export interface OverlayHeartbeatRecord {
  channelId: string;
  tournamentId: string;
  mode: 'court' | 'match';
  court: string;
  matchId: string;
  matchNo: string;
  orientation: 'landscape' | 'portrait';
  viewportWidth: number;
  viewportHeight: number;
  style: OverlayStyle;
  autoState: OverlayAutoState;
  lastPingAtMs: number;
  source: 'firestore' | 'relay';
}

export type StreamHealthState = 'connected' | 'portrait_warning' | 'stale' | 'offline';

export interface StreamHealthSummary {
  state: StreamHealthState;
  ageSec: number | null;
  label: string;
  detail: string;
}

export const OVERLAY_HEARTBEAT_INTERVAL_MS = 12_000;
export const STREAM_HEALTH_LIVE_MS = 32_000;
export const STREAM_HEALTH_STALE_MS = 90_000;

function sanitizeIdPart(raw: string, maxLen: number): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  return cleaned.slice(0, maxLen);
}

/**
 * Deterministic, Firestore-rule-safe channel ID (`^[a-zA-Z0-9_-]{1,128}$`)
 * shared between the live PRISM/OBS overlay page and the Admin Stream Health monitor.
 */
export function buildOverlayChannelId(input: {
  tournamentId: string;
  mode: 'court' | 'match';
  court?: string;
  matchId?: string;
}): string {
  const tPart = sanitizeIdPart(input.tournamentId || 'default', 48) || 'default';
  if (input.mode === 'match' && input.matchId) {
    const mPart = sanitizeIdPart(input.matchId, 56) || 'match';
    return `hb_${tPart}_m_${mPart}`.slice(0, 128);
  }
  const cPart = sanitizeIdPart(input.court || 'all', 56) || 'all';
  return `hb_${tPart}_c_${cPart}`.slice(0, 128);
}

export function evaluateStreamHealth(
  heartbeat: OverlayHeartbeatRecord | null,
  nowMs: number
): StreamHealthSummary {
  if (!heartbeat || !Number.isFinite(heartbeat.lastPingAtMs) || heartbeat.lastPingAtMs <= 0) {
    return {
      state: 'offline',
      ageSec: null,
      label: 'Not Connected',
      detail: 'No active PRISM Live overlay signal yet. Turn on the Web Widget in PRISM Live or open Test Tab to verify.',
    };
  }

  const ageMs = Math.max(0, nowMs - heartbeat.lastPingAtMs);
  const ageSec = Math.floor(ageMs / 1000);

  if (ageMs > STREAM_HEALTH_STALE_MS) {
    return {
      state: 'offline',
      ageSec,
      label: 'Overlay Offline',
      detail: `Last signal received ${ageSec < 3600 ? `${Math.floor(ageSec / 60)}m ago` : 'over 1h ago'}. Check that PRISM Live is open and the Web Widget tile is enabled.`,
    };
  }

  if (ageMs > STREAM_HEALTH_LIVE_MS) {
    return {
      state: 'stale',
      ageSec,
      label: 'Weak / Delayed Signal',
      detail: `Last heartbeat was ${ageSec}s ago. Check mobile data/Wi-Fi on the streaming phone.`,
    };
  }

  if (heartbeat.orientation === 'portrait') {
    return {
      state: 'portrait_warning',
      ageSec,
      label: 'Connected — Rotate to Landscape',
      detail: `Overlay is active (${heartbeat.viewportWidth}×${heartbeat.viewportHeight}), but in Portrait mode. Rotate phone sideways to 16:9 Landscape.`,
    };
  }

  const matchPart = heartbeat.matchNo
    ? `Broadcasting ${heartbeat.matchNo} (${heartbeat.autoState.replace('_', ' ').toUpperCase()})`
    : 'Overlay ready and synced';
  return {
    state: 'connected',
    ageSec,
    label: 'Live & Broadcasting',
    detail: `${matchPart} · ${heartbeat.viewportWidth}×${heartbeat.viewportHeight} Landscape`,
  };
}

