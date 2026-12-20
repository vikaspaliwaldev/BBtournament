import { signInAnonymously, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  type DocumentData,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  assertAdminAccess,
  clearAdminAuthState,
  syncAdminAuthState,
  withAdminGuard,
} from './adminGuard';
import { CARNIVAL_2026_EVENTS } from './carnival2026Data';
import type {
  Group,
  Match,
  MatchStage,
  Player,
  ScoreRow,
  ShotMark,
  Team,
  TieBreakRow,
  Tournament,
  TournamentFormat,
  TournamentStatus,
} from '../types/tournament';
import { createEmptyScoreRows, createEmptyTieBreakRows } from './scoring';
import type {
  OverlayAutoState,
  OverlayHeartbeatRecord,
  OverlayStyle,
} from './broadcastOverlay';

export interface AdminUserRecord {
  uid: string;
  label: string;
  authMethod?: 'manual' | 'passcode';
  createdBy: string;
  createdAt?: string;
}

export interface AdminPasscodeStatus {
  configured: boolean;
  enabled: boolean;
  updatedAt?: string;
}

// ==================== HELPERS ====================

function makeValidId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function clampStr(val: string | undefined | null, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function toIsoString(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return undefined;
}

function requireUid(operation = 'this admin operation', requirePrimary = false): string {
  return assertAdminAccess({ operation, requirePrimary });
}

function encodeForbiddenPairs(pairs?: Array<[string, string]>): string[] {
  if (!Array.isArray(pairs)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const a = clampStr(pair[0], 128);
    const b = clampStr(pair[1], 128);
    if (!a || !b || a === b) continue;
    const encoded = [a, b].sort().join('::');
    if (encoded.length >= 3 && encoded.length <= 260 && !seen.has(encoded)) {
      seen.add(encoded);
      out.push(encoded);
      if (out.length >= 100) break;
    }
  }
  return out;
}

function decodeForbiddenPairs(raw: unknown): Array<[string, string]> {
  if (!Array.isArray(raw)) return [];
  const out: Array<[string, string]> = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.includes('::')) {
      const [a, b] = item.split('::');
      if (a && b && a !== b) out.push([a, b]);
    } else if (Array.isArray(item) && item.length >= 2 && typeof item[0] === 'string' && typeof item[1] === 'string') {
      if (item[0] && item[1] && item[0] !== item[1]) out.push([item[0], item[1]]);
    }
  }
  return out;
}

function normalizeScoreRows(rows: unknown): ScoreRow[] {
  const arr = Array.isArray(rows) ? rows : [];
  return [0, 1, 2, 3, 4].map((idx) => {
    const r = (arr[idx] || {}) as Partial<ScoreRow>;
    const rawShots = Array.isArray(r.shots) ? r.shots : [];
    const shots = Array.from({ length: 10 }, (_, sIdx) => {
      const v = rawShots[sIdx];
      return (v === 1 ? 1 : 0) as ShotMark;
    });
    return {
      order: idx + 1,
      shooterId: clampStr(r.shooterId, 128),
      shooterName: clampStr(r.shooterName, 80),
      feederId: clampStr(r.feederId, 128),
      feederName: clampStr(r.feederName, 80),
      shots,
    };
  });
}

function normalizeTieBreakRows(rows: unknown): TieBreakRow[] {
  const arr = Array.isArray(rows) ? rows : [];
  return [0, 1, 2, 3, 4].map((idx) => {
    const r = (arr[idx] || {}) as Partial<TieBreakRow>;
    const pts = r.points;
    const validPts = pts === 0 || pts === 1 || pts === 2 || pts === 3 ? pts : -1;
    return {
      order: idx + 1,
      shooterId: clampStr(r.shooterId, 128),
      shooterName: clampStr(r.shooterName, 80),
      points: validPts,
    };
  });
}

function mapTournament(id: string, d: DocumentData): Tournament {
  return {
    id,
    name: String(d.name || 'Tournament'),
    edition: String(d.edition || '2026'),
    venue: String(d.venue || 'Main Court'),
    startDate: String(d.startDate || '2026-12-05'),
    endDate: String(d.endDate || d.startDate || '2026-12-05'),
    halfDurationSeconds: Number(d.halfDurationSeconds) || 300,
    winPoints: Number(d.winPoints) || 2,
    lossPoints: Number(d.lossPoints) || 0,
    format: d.format === 'swiss' ? 'swiss' : 'round_robin',
    swissRounds: Number(d.swissRounds) || 3,
    parallelCourts: Number(d.parallelCourts) || 2,
    dailyStartTime: String(d.dailyStartTime || '07:30'),
    slotDurationMinutes: Number(d.slotDurationMinutes) || 15,
    roundBreakMinutes: d.roundBreakMinutes !== undefined ? Number(d.roundBreakMinutes) : 10,
    forbiddenPairs: decodeForbiddenPairs(d.forbiddenPairs),
    status: (d.status === 'live' || d.status === 'completed' ? d.status : 'upcoming') as TournamentStatus,
    visibility: 'public',
    createdBy: String(d.createdBy || ''),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

function mapGroup(id: string, d: DocumentData): Group {
  return {
    id,
    tournamentId: String(d.tournamentId || ''),
    name: String(d.name || 'Group A'),
    displayOrder: Number(d.displayOrder) || 0,
    visibility: 'public',
    createdBy: String(d.createdBy || ''),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

function mapTeam(id: string, d: DocumentData): Team {
  return {
    id,
    tournamentId: String(d.tournamentId || ''),
    groupId: String(d.groupId || ''),
    name: String(d.name || 'Team'),
    shortCode: String(d.shortCode || 'TM'),
    captainName: String(d.captainName || ''),
    accentColor: String(d.accentColor || '#1B365D'),
    isDisqualified: Boolean(d.isDisqualified),
    disqualificationReason: String(d.disqualificationReason || ''),
    disqualifiedAt: String(d.disqualifiedAt || ''),
    visibility: 'public',
    createdBy: String(d.createdBy || ''),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

function mapPlayer(id: string, d: DocumentData): Player {
  return {
    id,
    tournamentId: String(d.tournamentId || ''),
    teamId: String(d.teamId || ''),
    name: String(d.name || 'Player'),
    jerseyNumber: String(d.jerseyNumber || ''),
    isCaptain: Boolean(d.isCaptain),
    visibility: 'public',
    createdBy: String(d.createdBy || ''),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

function mapMatch(id: string, d: DocumentData): Match {
  const rawStage = String(d.stage || 'group');
  const stage: MatchStage =
    rawStage === 'swiss' ||
    rawStage === 'semifinal' ||
    rawStage === 'third_place' ||
    rawStage === 'final'
      ? rawStage
      : 'group';
  const rawStatus = String(d.status || 'scheduled');
  const status =
    rawStatus === 'live' || rawStatus === 'tiebreak' || rawStatus === 'completed'
      ? rawStatus
      : 'scheduled';

  return {
    id,
    tournamentId: String(d.tournamentId || ''),
    groupId: String(d.groupId || ''),
    matchNo: String(d.matchNo || 'M-01'),
    stage,
    roundNumber: Math.max(1, Number(d.roundNumber) || 1),
    stageLabel: String(d.stageLabel || ''),
    scheduledAt: String(d.scheduledAt || ''),
    court: String(d.court || 'Court 1 - Ring A'),
    team1Id: String(d.team1Id || ''),
    team2Id: String(d.team2Id || ''),
    tossWinner: d.tossWinner === 'team1' || d.tossWinner === 'team2' ? d.tossWinner : '',
    shootingFirst:
      d.shootingFirst === 'team1' || d.shootingFirst === 'team2' ? d.shootingFirst : '',
    umpireName: String(d.umpireName || ''),
    scoringJudgeName: String(d.scoringJudgeName || ''),
    timekeeperName: String(d.timekeeperName || ''),
    halfDurationSeconds: Number(d.halfDurationSeconds) || 300,
    status,
    activeHalf: d.activeHalf === 2 ? 2 : 1,
    timerRunning: Boolean(d.timerRunning),
    timerRemainingSec: Number(d.timerRemainingSec ?? d.halfDurationSeconds ?? 300),
    timerStartedAtMs: Number(d.timerStartedAtMs) || 0,
    team1Rows: normalizeScoreRows(d.team1Rows),
    team2Rows: normalizeScoreRows(d.team2Rows),
    team1TieBreak: normalizeTieBreakRows(d.team1TieBreak),
    team2TieBreak: normalizeTieBreakRows(d.team2TieBreak),
    team1BaseScore: Number(d.team1BaseScore) || 0,
    team2BaseScore: Number(d.team2BaseScore) || 0,
    team1ExtraScore: Number(d.team1ExtraScore) || 0,
    team2ExtraScore: Number(d.team2ExtraScore) || 0,
    team1TotalScore: Number(d.team1TotalScore) || 0,
    team2TotalScore: Number(d.team2TotalScore) || 0,
    winnerTeamId: String(d.winnerTeamId || ''),
    walkoverReason: String(d.walkoverReason || ''),
    isBye: Boolean(d.isBye) || d.team2Id === '__BYE__',
    isDoubleDisqualification: Boolean(d.isDoubleDisqualification),
    umpireSignature: String(d.umpireSignature || ''),
    judgeSignature: String(d.judgeSignature || ''),
    team1CaptainSignature: String(d.team1CaptainSignature || ''),
    team2CaptainSignature: String(d.team2CaptainSignature || ''),
    visibility: 'public',
    createdBy: String(d.createdBy || ''),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
  };
}

function sortTournamentsList(list: Tournament[]): Tournament[] {
  return [...list].sort((a, b) => {
    const dateCmp = (a.startDate || '').localeCompare(b.startDate || '');
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = (a.dailyStartTime || '').localeCompare(b.dailyStartTime || '');
    if (timeCmp !== 0) return timeCmp;
    return a.name.localeCompare(b.name);
  });
}

function sortMatchesList(list: Match[]): Match[] {
  return [...list].sort((a, b) => {
    if ((a.roundNumber || 1) !== (b.roundNumber || 1)) {
      return (a.roundNumber || 1) - (b.roundNumber || 1);
    }
    return a.matchNo.localeCompare(b.matchNo, undefined, { numeric: true });
  });
}

// ==================== ADMIN ROLE, PASSCODE & CO-ADMIN HELPERS ====================

const PASSCODE_DOMAIN_PREFIX = '7pd_carnival_admin_passcode_v1:';

export async function hashAdminPasscode(rawPasscode: string): Promise<string> {
  const normalized = rawPasscode.trim();
  if (!normalized) {
    throw new Error('Passcode cannot be empty.');
  }
  const encoded = new TextEncoder().encode(`${PASSCODE_DOMAIN_PREFIX}${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function checkUserIsAdmin(user: User | null): Promise<{
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
}> {
  if (!user) {
    clearAdminAuthState();
    return { isAdmin: false, isPrimaryAdmin: false };
  }
  const isPrimary =
    Boolean(user.emailVerified) &&
    (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  if (isPrimary) {
    syncAdminAuthState({ uid: user.uid, isAdmin: true, isPrimaryAdmin: true });
    return { isAdmin: true, isPrimaryAdmin: true };
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    const role = { isAdmin: snap.exists(), isPrimaryAdmin: false };
    syncAdminAuthState({ uid: user.uid, ...role });
    return role;
  } catch {
    syncAdminAuthState({ uid: user.uid, isAdmin: false, isPrimaryAdmin: false });
    return { isAdmin: false, isPrimaryAdmin: false };
  }
}

export function subscribeUserAdminStatus(
  user: User | null,
  onChange: (role: { isAdmin: boolean; isPrimaryAdmin: boolean }) => void
): () => void {
  if (!user) {
    clearAdminAuthState();
    onChange({ isAdmin: false, isPrimaryAdmin: false });
    return () => {};
  }
  const isPrimary =
    Boolean(user.emailVerified) &&
    (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  if (isPrimary) {
    syncAdminAuthState({ uid: user.uid, isAdmin: true, isPrimaryAdmin: true });
    onChange({ isAdmin: true, isPrimaryAdmin: true });
    return () => {};
  }
  return onSnapshot(
    doc(db, 'admins', user.uid),
    (snap) => {
      const role = { isAdmin: snap.exists(), isPrimaryAdmin: false };
      syncAdminAuthState({ uid: user.uid, ...role });
      onChange(role);
    },
    () => {
      syncAdminAuthState({ uid: user.uid, isAdmin: false, isPrimaryAdmin: false });
      onChange({ isAdmin: false, isPrimaryAdmin: false });
    }
  );
}

export async function getAdminPasscodeStatus(): Promise<AdminPasscodeStatus> {
  const path = 'adminConfig/passcode';
  try {
    const snap = await getDoc(doc(db, 'adminConfig', 'passcode'));
    if (!snap.exists()) {
      return { configured: false, enabled: false };
    }
    const d = snap.data();
    return {
      configured: typeof d.passcodeHash === 'string' && d.passcodeHash.length === 64,
      enabled: Boolean(d.enabled),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export const saveAdminPasscode = withAdminGuard(
  async (rawPasscode: string, enabled = true): Promise<void> => {
    const uid = requireUid('updating the admin passcode', true);
    const clean = rawPasscode.trim();
    if (clean.length < 6 || clean.length > 64) {
      throw new Error('Admin passcode must be between 6 and 64 characters.');
    }
    const passcodeHash = await hashAdminPasscode(clean);
    const path = 'adminConfig/passcode';
    try {
      await setDoc(doc(db, 'adminConfig', 'passcode'), {
        passcodeHash,
        enabled: Boolean(enabled),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
  { operation: 'updating the admin passcode', requirePrimary: true }
);

export const toggleAdminPasscodeEnabled = withAdminGuard(
  async (enabled: boolean): Promise<void> => {
    const uid = requireUid('toggling passcode sign-in', true);
    const path = 'adminConfig/passcode';
    try {
      await updateDoc(doc(db, 'adminConfig', 'passcode'), {
        enabled: Boolean(enabled),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
  { operation: 'toggling passcode sign-in', requirePrimary: true }
);

export async function claimAdminWithPasscode(
  rawPasscode: string,
  label?: string
): Promise<{ isAdmin: boolean; isPrimaryAdmin: boolean }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Could not establish a Firebase session. Please try again.');
  }
  const isPrimary =
    Boolean(user.emailVerified) &&
    (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  if (isPrimary) {
    syncAdminAuthState({ uid: user.uid, isAdmin: true, isPrimaryAdmin: true });
    return { isAdmin: true, isPrimaryAdmin: true };
  }

  // If this account/session is already authorized as a Co-Admin, grant immediately
  try {
    const existingSnap = await getDoc(doc(db, 'admins', user.uid));
    if (existingSnap.exists()) {
      syncAdminAuthState({ uid: user.uid, isAdmin: true, isPrimaryAdmin: false });
      return { isAdmin: true, isPrimaryAdmin: false };
    }
  } catch {
    // Proceed to passcode claim
  }

  const cleanPasscode = rawPasscode.trim();
  if (cleanPasscode.length < 6 || cleanPasscode.length > 64) {
    throw new Error('Please enter a valid admin passcode (at least 6 characters).');
  }

  const passcodeProof = await hashAdminPasscode(cleanPasscode);
  const fallbackLabel = user.displayName || user.email || 'Passcode Admin';
  const cleanLabel = clampStr(label, 80) || clampStr(fallbackLabel, 80) || 'Passcode Admin';

  try {
    await setDoc(doc(db, 'admins', user.uid), {
      uid: user.uid,
      label: cleanLabel,
      authMethod: 'passcode',
      passcodeProof,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    syncAdminAuthState({ uid: user.uid, isAdmin: true, isPrimaryAdmin: false });
    return { isAdmin: true, isPrimaryAdmin: false };
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('insufficient')) {
      throw new Error(
        'Incorrect admin passcode, or passcode sign-in has not been enabled by the organizer yet.'
      );
    }
    handleFirestoreError(error, OperationType.CREATE, `admins/${user.uid}`);
  }
}

export const listCoAdmins = withAdminGuard(
  async (): Promise<AdminUserRecord[]> => {
    const path = 'admins';
    try {
      const snap = await getDocs(collection(db, 'admins'));
      return snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: String(d.uid || docSnap.id),
          label: String(d.label || 'Co-Admin'),
          authMethod: d.authMethod === 'passcode' ? 'passcode' : 'manual',
          createdBy: String(d.createdBy || ''),
          createdAt: toIsoString(d.createdAt),
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },
  { operation: 'listing authorized co-admins', requirePrimary: true }
);

export const addCoAdmin = withAdminGuard(
  async (targetUid: string, label: string): Promise<void> => {
    const myUid = requireUid('adding a co-admin', true);
    const cleanUid = clampStr(targetUid, 128);
    if (!/^[a-zA-Z0-9_-]+$/.test(cleanUid)) {
      throw new Error('Please enter a valid Firebase User UID (letters, numbers, _ or -).');
    }
    const cleanLabel = clampStr(label, 80) || 'Court Scorer Admin';
    const path = `admins/${cleanUid}`;
    try {
      await setDoc(doc(db, 'admins', cleanUid), {
        uid: cleanUid,
        label: cleanLabel,
        authMethod: 'manual',
        createdBy: myUid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },
  { operation: 'adding a co-admin', requirePrimary: true }
);

export const removeCoAdmin = withAdminGuard(
  async (targetUid: string): Promise<void> => {
    requireUid('removing a co-admin', true);
    const cleanUid = clampStr(targetUid, 128);
    const path = `admins/${cleanUid}`;
    try {
      await deleteDoc(doc(db, 'admins', cleanUid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
  { operation: 'removing a co-admin', requirePrimary: true }
);

// ==================== REAL-TIME FIRESTORE SUBSCRIPTIONS ====================

export function subscribeTournaments(
  onData: (tournaments: Tournament[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'tournaments';
  const q = query(collection(db, 'tournaments'), where('visibility', '==', 'public'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapTournament(d.id, d.data()));
      onData(sortTournamentsList(list));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeTournamentState(
  tournamentId: string,
  callbacks: {
    onGroups: (groups: Group[]) => void;
    onTeams: (teams: Team[]) => void;
    onPlayers: (players: Player[]) => void;
    onMatches: (matches: Match[]) => void;
    onError?: (err: Error) => void;
  }
): () => void {
  if (!tournamentId) {
    callbacks.onGroups([]);
    callbacks.onTeams([]);
    callbacks.onPlayers([]);
    callbacks.onMatches([]);
    return () => {};
  }

  const handleErr = (error: unknown, path: string) => {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (wrapped) {
      callbacks.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubGroups = onSnapshot(
    query(
      collection(db, 'groups'),
      where('tournamentId', '==', tournamentId),
      where('visibility', '==', 'public')
    ),
    (snap) => {
      const rows = snap.docs
        .map((d) => mapGroup(d.id, d.data()))
        .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
      callbacks.onGroups(rows);
    },
    (error) => handleErr(error, `groups?tournamentId=${tournamentId}`)
  );

  const unsubTeams = onSnapshot(
    query(
      collection(db, 'teams'),
      where('tournamentId', '==', tournamentId),
      where('visibility', '==', 'public')
    ),
    (snap) => {
      const rows = snap.docs
        .map((d) => mapTeam(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name));
      callbacks.onTeams(rows);
    },
    (error) => handleErr(error, `teams?tournamentId=${tournamentId}`)
  );

  const unsubPlayers = onSnapshot(
    query(
      collection(db, 'players'),
      where('tournamentId', '==', tournamentId),
      where('visibility', '==', 'public')
    ),
    (snap) => {
      const rows = snap.docs
        .map((d) => mapPlayer(d.id, d.data()))
        .sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain) || a.name.localeCompare(b.name));
      callbacks.onPlayers(rows);
    },
    (error) => handleErr(error, `players?tournamentId=${tournamentId}`)
  );

  const unsubMatches = onSnapshot(
    query(
      collection(db, 'matches'),
      where('tournamentId', '==', tournamentId),
      where('visibility', '==', 'public')
    ),
    (snap) => {
      const rows = sortMatchesList(snap.docs.map((d) => mapMatch(d.id, d.data())));
      callbacks.onMatches(rows);
    },
    (error) => handleErr(error, `matches?tournamentId=${tournamentId}`)
  );

  return () => {
    unsubGroups();
    unsubTeams();
    unsubPlayers();
    unsubMatches();
  };
}

// One-shot reads (also useful for imperative refresh checks)
export async function fetchTournaments(): Promise<Tournament[]> {
  const path = 'tournaments';
  try {
    const snap = await getDocs(
      query(collection(db, 'tournaments'), where('visibility', '==', 'public'))
    );
    return sortTournamentsList(snap.docs.map((d) => mapTournament(d.id, d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchTournamentState(tournamentId: string): Promise<{
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
}> {
  const path = `tournaments/${tournamentId}`;
  try {
    const [trnSnap, grpSnap, tmSnap, plrSnap, mtcSnap] = await Promise.all([
      getDoc(doc(db, 'tournaments', tournamentId)),
      getDocs(
        query(
          collection(db, 'groups'),
          where('tournamentId', '==', tournamentId),
          where('visibility', '==', 'public')
        )
      ),
      getDocs(
        query(
          collection(db, 'teams'),
          where('tournamentId', '==', tournamentId),
          where('visibility', '==', 'public')
        )
      ),
      getDocs(
        query(
          collection(db, 'players'),
          where('tournamentId', '==', tournamentId),
          where('visibility', '==', 'public')
        )
      ),
      getDocs(
        query(
          collection(db, 'matches'),
          where('tournamentId', '==', tournamentId),
          where('visibility', '==', 'public')
        )
      ),
    ]);

    return {
      tournament: trnSnap.exists() ? mapTournament(trnSnap.id, trnSnap.data()) : null,
      groups: grpSnap.docs
        .map((d) => mapGroup(d.id, d.data()))
        .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)),
      teams: tmSnap.docs
        .map((d) => mapTeam(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name)),
      players: plrSnap.docs
        .map((d) => mapPlayer(d.id, d.data()))
        .sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain) || a.name.localeCompare(b.name)),
      matches: sortMatchesList(mtcSnap.docs.map((d) => mapMatch(d.id, d.data()))),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllTournamentsStatsData(): Promise<{
  teams: Team[];
  players: Player[];
  matches: Match[];
}> {
  const path = 'allTournamentsStats';
  try {
    const [tmSnap, plrSnap, mtcSnap] = await Promise.all([
      getDocs(query(collection(db, 'teams'), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'players'), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'matches'), where('visibility', '==', 'public'))),
    ]);

    return {
      teams: tmSnap.docs
        .map((d) => mapTeam(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name)),
      players: plrSnap.docs
        .map((d) => mapPlayer(d.id, d.data()))
        .sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain) || a.name.localeCompare(b.name)),
      matches: sortMatchesList(mtcSnap.docs.map((d) => mapMatch(d.id, d.data()))),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ==================== TOURNAMENTS ====================

export async function createTournament(input: {
  name: string;
  edition: string;
  venue: string;
  startDate: string;
  endDate: string;
  halfDurationSeconds: number;
  winPoints: number;
  lossPoints: number;
  format?: TournamentFormat;
  swissRounds?: number;
  parallelCourts?: number;
  dailyStartTime?: string;
  slotDurationMinutes?: number;
  roundBreakMinutes?: number;
  forbiddenPairs?: Array<[string, string]>;
  status: TournamentStatus;
}): Promise<string> {
  const uid = requireUid();
  const id = makeValidId('trn');
  const path = `tournaments/${id}`;
  const cleanName = clampStr(input.name, 120);
  const cleanVenue = clampStr(input.venue, 120);
  const startDate = clampStr(input.startDate, 32) || '2026-12-05';

  try {
    await setDoc(doc(db, 'tournaments', id), {
      name: cleanName.length >= 2 ? cleanName : 'Basketball Shooting Challenge',
      edition: clampStr(input.edition, 40) || '2026',
      venue: cleanVenue.length >= 2 ? cleanVenue : '7 Plumeria Drive Sports Court',
      startDate,
      endDate: clampStr(input.endDate, 32) || startDate,
      halfDurationSeconds: Math.min(1800, Math.max(60, Math.round(Number(input.halfDurationSeconds) || 300))),
      winPoints: Math.min(10, Math.max(1, Math.round(Number(input.winPoints) || 2))),
      lossPoints: Math.min(5, Math.max(0, Math.round(Number(input.lossPoints) || 0))),
      format: input.format === 'swiss' ? 'swiss' : 'round_robin',
      swissRounds: Math.min(20, Math.max(1, Math.round(Number(input.swissRounds) || 3))),
      parallelCourts: Math.min(8, Math.max(1, Math.round(Number(input.parallelCourts) || 2))),
      dailyStartTime: clampStr(input.dailyStartTime, 16) || '07:30',
      slotDurationMinutes: Math.min(120, Math.max(5, Math.round(Number(input.slotDurationMinutes) || 15))),
      roundBreakMinutes: Math.min(120, Math.max(0, Math.round(Number(input.roundBreakMinutes ?? 10)))),
      forbiddenPairs: encodeForbiddenPairs(input.forbiddenPairs),
      status: input.status || 'upcoming',
      visibility: 'public',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTournament(
  tournamentId: string,
  updates: Partial<
    Pick<
      Tournament,
      | 'name'
      | 'edition'
      | 'venue'
      | 'startDate'
      | 'endDate'
      | 'halfDurationSeconds'
      | 'winPoints'
      | 'lossPoints'
      | 'format'
      | 'swissRounds'
      | 'parallelCourts'
      | 'dailyStartTime'
      | 'slotDurationMinutes'
      | 'roundBreakMinutes'
      | 'forbiddenPairs'
      | 'status'
    >
  >
): Promise<void> {
  requireUid();
  const path = `tournaments/${tournamentId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    const v = clampStr(updates.name, 120);
    if (v.length >= 2) clean.name = v;
  }
  if (updates.edition !== undefined) clean.edition = clampStr(updates.edition, 40) || '2026';
  if (updates.venue !== undefined) {
    const v = clampStr(updates.venue, 120);
    if (v.length >= 2) clean.venue = v;
  }
  if (updates.startDate !== undefined) {
    const v = clampStr(updates.startDate, 32);
    if (v.length >= 4) clean.startDate = v;
  }
  if (updates.endDate !== undefined) {
    const v = clampStr(updates.endDate, 32);
    if (v.length >= 4) clean.endDate = v;
  }
  if (updates.halfDurationSeconds !== undefined) {
    const n = Number(updates.halfDurationSeconds);
    if (Number.isFinite(n)) clean.halfDurationSeconds = Math.min(1800, Math.max(60, Math.round(n)));
  }
  if (updates.winPoints !== undefined) {
    const n = Number(updates.winPoints);
    if (Number.isFinite(n)) clean.winPoints = Math.min(10, Math.max(1, Math.round(n)));
  }
  if (updates.lossPoints !== undefined) {
    const n = Number(updates.lossPoints);
    if (Number.isFinite(n)) clean.lossPoints = Math.min(5, Math.max(0, Math.round(n)));
  }
  if (updates.format !== undefined) {
    clean.format = updates.format === 'swiss' ? 'swiss' : 'round_robin';
  }
  if (updates.swissRounds !== undefined) {
    const n = Number(updates.swissRounds);
    if (Number.isFinite(n)) clean.swissRounds = Math.min(20, Math.max(1, Math.round(n)));
  }
  if (updates.parallelCourts !== undefined) {
    const n = Number(updates.parallelCourts);
    if (Number.isFinite(n)) clean.parallelCourts = Math.min(8, Math.max(1, Math.round(n)));
  }
  if (updates.dailyStartTime !== undefined) {
    const v = clampStr(updates.dailyStartTime, 16);
    clean.dailyStartTime = v.length >= 4 ? v : '07:30';
  }
  if (updates.slotDurationMinutes !== undefined) {
    const n = Number(updates.slotDurationMinutes);
    if (Number.isFinite(n)) clean.slotDurationMinutes = Math.min(120, Math.max(5, Math.round(n)));
  }
  if (updates.roundBreakMinutes !== undefined) {
    const n = Number(updates.roundBreakMinutes);
    if (Number.isFinite(n)) clean.roundBreakMinutes = Math.min(120, Math.max(0, Math.round(n)));
  }
  if (updates.forbiddenPairs !== undefined) {
    clean.forbiddenPairs = encodeForbiddenPairs(updates.forbiddenPairs);
  }
  if (updates.status !== undefined) clean.status = updates.status;

  try {
    await updateDoc(doc(db, 'tournaments', tournamentId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function commitBatchedOps(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
): Promise<void> {
  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK)) {
      op(batch);
    }
    await batch.commit();
  }
}

export async function deleteTournament(tournamentId: string): Promise<void> {
  requireUid();
  const path = `tournaments/${tournamentId}`;
  try {
    const [mtcSnap, plrSnap, tmSnap, grpSnap] = await Promise.all([
      getDocs(query(collection(db, 'matches'), where('tournamentId', '==', tournamentId), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'players'), where('tournamentId', '==', tournamentId), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'teams'), where('tournamentId', '==', tournamentId), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'groups'), where('tournamentId', '==', tournamentId), where('visibility', '==', 'public'))),
    ]);

    const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const d of [...mtcSnap.docs, ...plrSnap.docs, ...tmSnap.docs, ...grpSnap.docs]) {
      deleteOps.push((batch) => batch.delete(d.ref));
    }
    deleteOps.push((batch) => batch.delete(doc(db, 'tournaments', tournamentId)));
    await commitBatchedOps(deleteOps);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==================== DRY-RUN RESET CENTER (MATCH, ROUND, TOURNAMENT) ====================

function buildMatchResetPayload(existingMatch: Match, keepLineups: boolean): Record<string, unknown> {
  const resetScoreRows = (rows: ScoreRow[]): ScoreRow[] =>
    keepLineups
      ? rows.slice(0, 5).map((r, i) => ({
          order: i + 1,
          shooterId: clampStr(r.shooterId, 128),
          shooterName: clampStr(r.shooterName, 80),
          feederId: clampStr(r.feederId, 128),
          feederName: clampStr(r.feederName, 80),
          shots: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] as ShotMark[],
        }))
      : createEmptyScoreRows([]);

  const r1 = resetScoreRows(existingMatch.team1Rows);
  const r2 = resetScoreRows(existingMatch.team2Rows);
  const halfSec = Math.min(1800, Math.max(60, Number(existingMatch.halfDurationSeconds) || 300));

  return {
    tossWinner: '',
    shootingFirst: '',
    status: 'scheduled',
    activeHalf: 1,
    timerRunning: false,
    timerRemainingSec: halfSec,
    timerStartedAtMs: 0,
    team1Rows: r1,
    team2Rows: r2,
    team1TieBreak: createEmptyTieBreakRows(r1),
    team2TieBreak: createEmptyTieBreakRows(r2),
    team1BaseScore: 0,
    team2BaseScore: 0,
    team1ExtraScore: 0,
    team2ExtraScore: 0,
    team1TotalScore: 0,
    team2TotalScore: 0,
    winnerTeamId: '',
    walkoverReason: '',
    isDoubleDisqualification: false,
    umpireSignature: '',
    judgeSignature: '',
    team1CaptainSignature: '',
    team2CaptainSignature: '',
    updatedAt: serverTimestamp(),
  };
}

export async function resetTournamentRound(
  tournamentId: string,
  params: {
    roundNumber: number;
    mode: 'scores' | 'delete';
    includeLaterRounds?: boolean;
    stage?: 'swiss' | 'group' | 'knockout' | 'all';
  }
): Promise<{ affected: number }> {
  requireUid();
  const path = `matches?tournamentId=${tournamentId}`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'matches'),
        where('tournamentId', '==', tournamentId),
        where('visibility', '==', 'public')
      )
    );
    const allMatches = snap.docs.map((d) => mapMatch(d.id, d.data()));
    const stageFilter = params.stage || 'all';
    const targets = allMatches.filter((m) => {
      const matchStage =
        m.stage === 'semifinal' || m.stage === 'third_place' || m.stage === 'final'
          ? 'knockout'
          : m.stage;
      if (stageFilter !== 'all' && matchStage !== stageFilter) return false;
      const rn = m.roundNumber || 1;
      return params.includeLaterRounds ? rn >= params.roundNumber : rn === params.roundNumber;
    });

    if (targets.length === 0) return { affected: 0 };

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    if (params.mode === 'delete') {
      for (const m of targets) {
        ops.push((batch) => batch.delete(doc(db, 'matches', m.id)));
      }
    } else {
      for (const m of targets) {
        if (!m.isBye) {
          ops.push((batch) =>
            batch.update(doc(db, 'matches', m.id), buildMatchResetPayload(m, true))
          );
        }
      }
    }
    await commitBatchedOps(ops);
    return { affected: targets.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetEntireTournament(
  tournamentId: string,
  mode: 'reset_scores' | 'clear_fixtures'
): Promise<{ affected: number }> {
  requireUid();
  const path = `tournaments/${tournamentId}`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'matches'),
        where('tournamentId', '==', tournamentId),
        where('visibility', '==', 'public')
      )
    );
    const allMatches = snap.docs.map((d) => mapMatch(d.id, d.data()));
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    if (mode === 'clear_fixtures') {
      for (const m of allMatches) {
        ops.push((batch) => batch.delete(doc(db, 'matches', m.id)));
      }
    } else {
      for (const m of allMatches) {
        if (!m.isBye) {
          ops.push((batch) =>
            batch.update(doc(db, 'matches', m.id), buildMatchResetPayload(m, true))
          );
        }
      }
    }

    ops.push((batch) =>
      batch.update(doc(db, 'tournaments', tournamentId), {
        status: 'upcoming',
        updatedAt: serverTimestamp(),
      })
    );

    await commitBatchedOps(ops);
    return { affected: allMatches.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ==================== 1-CLICK OFFICIAL 7 PD CARNIVAL 2026 SEED (3 EVENTS, 29 TEAMS, 162 PLAYERS) ====================

export async function seedOfficialCarnivalTournament(): Promise<string> {
  const uid = requireUid();
  const path = 'tournaments';

  try {
    const existingList = await fetchTournaments();
    const existingByName = new Map(existingList.map((t) => [t.name.toLowerCase(), t]));

    let firstTournamentId = existingList[0]?.id || '';

    for (const ev of CARNIVAL_2026_EVENTS) {
      const existing = existingByName.get(ev.name.toLowerCase());
      if (existing) {
        if (existing.swissRounds !== ev.swissRounds) {
          await updateDoc(doc(db, 'tournaments', existing.id), {
            swissRounds: ev.swissRounds,
            updatedAt: serverTimestamp(),
          });
        }
        if (!firstTournamentId) firstTournamentId = existing.id;
        continue;
      }

      // Stage 1: Create Tournament document first (Master Gate requires parent to exist before teams)
      const trnId = makeValidId('trn_7pd');
      if (!firstTournamentId) firstTournamentId = trnId;

      await setDoc(doc(db, 'tournaments', trnId), {
        name: clampStr(ev.name, 120),
        edition: clampStr(ev.edition, 40),
        venue: '7 Plumeria Drive Full Basketball Court (Ring A & Ring B)',
        startDate: ev.startDate,
        endDate: ev.endDate,
        halfDurationSeconds: 300,
        winPoints: 2,
        lossPoints: 0,
        format: 'swiss',
        swissRounds: ev.swissRounds,
        parallelCourts: 2,
        dailyStartTime: ev.dailyStartTime,
        slotDurationMinutes: 15,
        roundBreakMinutes: 10,
        forbiddenPairs: [],
        status: 'upcoming',
        visibility: 'public',
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Stage 2: Create all Teams in this event (tournaments/{trnId} now exists)
      const teamOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      const createdTeamIds: Array<{ teamId: string; players: Array<{ name: string; isCaptain?: boolean }> }> = [];

      for (const teamDef of ev.teams) {
        const teamId = makeValidId('tm');
        createdTeamIds.push({ teamId, players: teamDef.players });
        teamOps.push((batch) =>
          batch.set(doc(db, 'teams', teamId), {
            tournamentId: trnId,
            groupId: '',
            name: clampStr(teamDef.name, 80),
            shortCode: clampStr(teamDef.shortCode, 6).toUpperCase(),
            captainName: clampStr(teamDef.captainName, 80),
            accentColor: clampStr(teamDef.accentColor, 16) || '#1B365D',
            visibility: 'public',
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
      await commitBatchedOps(teamOps);

      // Stage 3: Create all Players for these Teams (teams/{teamId} now exists)
      const playerOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const entry of createdTeamIds) {
        for (const p of entry.players) {
          const plrId = makeValidId('plr');
          const cleanName = clampStr(p.name, 80);
          if (cleanName.length < 2) continue;
          playerOps.push((batch) =>
            batch.set(doc(db, 'players', plrId), {
              tournamentId: trnId,
              teamId: entry.teamId,
              name: cleanName,
              jerseyNumber: '',
              isCaptain: Boolean(p.isCaptain),
              visibility: 'public',
              createdBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      }
      await commitBatchedOps(playerOps);
    }

    return firstTournamentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function replaceDummyWithCarnival2026(): Promise<{
  deletedTournaments: number;
  deletedDocs: number;
  activeTournamentId: string;
}> {
  requireUid();
  const path = 'tournaments';
  const officialNames = new Set(CARNIVAL_2026_EVENTS.map((ev) => ev.name.toLowerCase()));

  try {
    const [trnSnap, grpSnap, tmSnap, plrSnap, mtcSnap] = await Promise.all([
      getDocs(query(collection(db, 'tournaments'), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'groups'), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'teams'), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'players'), where('visibility', '==', 'public'))),
      getDocs(query(collection(db, 'matches'), where('visibility', '==', 'public'))),
    ]);

    const keepTournamentIds = new Set<string>();
    const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let deletedTournaments = 0;

    for (const d of trnSnap.docs) {
      const name = String(d.data().name || '').toLowerCase();
      if (officialNames.has(name)) {
        keepTournamentIds.add(d.id);
      } else {
        deletedTournaments += 1;
        deleteOps.push((batch) => batch.delete(d.ref));
      }
    }

    for (const d of [...mtcSnap.docs, ...plrSnap.docs, ...tmSnap.docs, ...grpSnap.docs]) {
      const trnId = String(d.data().tournamentId || '');
      if (!keepTournamentIds.has(trnId)) {
        deleteOps.push((batch) => batch.delete(d.ref));
      }
    }

    if (deleteOps.length > 0) {
      await commitBatchedOps(deleteOps);
    }

    const activeTournamentId = await seedOfficialCarnivalTournament();
    return {
      deletedTournaments,
      deletedDocs: deleteOps.length,
      activeTournamentId,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ==================== GROUPS ====================

export async function createGroup(
  tournamentId: string,
  name: string,
  displayOrder: number
): Promise<string> {
  const uid = requireUid();
  const id = makeValidId('grp');
  const path = `groups/${id}`;
  try {
    await setDoc(doc(db, 'groups', id), {
      tournamentId,
      name: clampStr(name, 60) || 'Group A',
      displayOrder: Math.min(100, Math.max(0, Math.round(displayOrder))),
      visibility: 'public',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGroup(
  groupId: string,
  updates: Partial<Pick<Group, 'name' | 'displayOrder'>>
): Promise<void> {
  requireUid();
  const path = `groups/${groupId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) clean.name = clampStr(updates.name, 60) || 'Group';
  if (updates.displayOrder !== undefined) {
    clean.displayOrder = Math.min(100, Math.max(0, Math.round(updates.displayOrder)));
  }
  try {
    await updateDoc(doc(db, 'groups', groupId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGroup(groupId: string): Promise<void> {
  requireUid();
  const path = `groups/${groupId}`;
  try {
    await deleteDoc(doc(db, 'groups', groupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==================== TEAMS ====================

export async function createTeam(input: {
  tournamentId: string;
  groupId: string;
  name: string;
  shortCode: string;
  captainName: string;
  accentColor: string;
}): Promise<string> {
  const uid = requireUid();
  const id = makeValidId('tm');
  const path = `teams/${id}`;
  const cleanName = clampStr(input.name, 80);
  const rawCode = clampStr(input.shortCode, 6).toUpperCase();
  const fallbackCode = cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'TM';
  const shortCode = rawCode.length >= 2 ? rawCode : fallbackCode.padEnd(2, 'X');

  try {
    await setDoc(doc(db, 'teams', id), {
      tournamentId: input.tournamentId,
      groupId: clampStr(input.groupId, 128),
      name: cleanName.length >= 2 ? cleanName : 'Team',
      shortCode,
      captainName: clampStr(input.captainName, 80),
      accentColor: clampStr(input.accentColor, 16) || '#1B365D',
      visibility: 'public',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTeam(
  teamId: string,
  updates: Partial<
    Pick<
      Team,
      | 'groupId'
      | 'name'
      | 'shortCode'
      | 'captainName'
      | 'accentColor'
      | 'isDisqualified'
      | 'disqualificationReason'
      | 'disqualifiedAt'
    >
  >
): Promise<void> {
  requireUid();
  const path = `teams/${teamId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.groupId !== undefined) clean.groupId = clampStr(updates.groupId, 128);
  if (updates.name !== undefined) {
    const v = clampStr(updates.name, 80);
    if (v.length >= 2) clean.name = v;
  }
  if (updates.shortCode !== undefined) {
    const v = clampStr(updates.shortCode, 6).toUpperCase();
    if (v.length >= 2) clean.shortCode = v;
  }
  if (updates.captainName !== undefined) clean.captainName = clampStr(updates.captainName, 80);
  if (updates.accentColor !== undefined) {
    clean.accentColor = clampStr(updates.accentColor, 16) || '#1B365D';
  }
  if (updates.isDisqualified !== undefined) {
    clean.isDisqualified = Boolean(updates.isDisqualified);
  }
  if (updates.disqualificationReason !== undefined) {
    clean.disqualificationReason = clampStr(updates.disqualificationReason, 160);
  }
  if (updates.disqualifiedAt !== undefined) {
    clean.disqualifiedAt = clampStr(updates.disqualifiedAt, 40);
  }
  try {
    await updateDoc(doc(db, 'teams', teamId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export const disqualifyTeam = withAdminGuard(
  async (teamId: string, reason?: string): Promise<void> => {
    requireUid('disqualifying a team');
    const cleanReason = clampStr(
      reason || 'Disqualified for rule violation / misconduct',
      160
    );
    await updateTeam(teamId, {
      isDisqualified: true,
      disqualificationReason: cleanReason,
      disqualifiedAt: new Date().toISOString().slice(0, 40),
    });
  },
  { operation: 'disqualifying a team' }
);

export const reinstateTeam = withAdminGuard(
  async (teamId: string): Promise<void> => {
    requireUid('reinstating a team');
    await updateTeam(teamId, {
      isDisqualified: false,
      disqualificationReason: '',
      disqualifiedAt: '',
    });
  },
  { operation: 'reinstating a team' }
);

export const toggleTeamDisqualification = withAdminGuard(
  async (teamId: string, nextDisqualified: boolean, reason?: string): Promise<void> => {
    if (nextDisqualified) {
      await disqualifyTeam(teamId, reason);
    } else {
      await reinstateTeam(teamId);
    }
  },
  { operation: 'toggling team disqualification status' }
);

export async function deleteTeam(teamId: string): Promise<void> {
  requireUid();
  const path = `teams/${teamId}`;
  try {
    // Also clean up players on this team to keep rosters consistent
    const plrSnap = await getDocs(
      query(collection(db, 'players'), where('teamId', '==', teamId), where('visibility', '==', 'public'))
    );
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = plrSnap.docs.map(
      (d) => (batch) => batch.delete(d.ref)
    );
    ops.push((batch) => batch.delete(doc(db, 'teams', teamId)));
    await commitBatchedOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==================== PLAYERS ====================

export async function createPlayer(input: {
  tournamentId: string;
  teamId: string;
  name: string;
  jerseyNumber: string;
  isCaptain: boolean;
}): Promise<string> {
  const uid = requireUid();
  const id = makeValidId('plr');
  const path = `players/${id}`;
  const cleanName = clampStr(input.name, 80);
  try {
    await setDoc(doc(db, 'players', id), {
      tournamentId: input.tournamentId,
      teamId: input.teamId,
      name: cleanName.length >= 2 ? cleanName : `${cleanName} P`.trim().padEnd(2, '.'),
      jerseyNumber: clampStr(input.jerseyNumber, 6),
      isCaptain: Boolean(input.isCaptain),
      visibility: 'public',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePlayer(
  playerId: string,
  updates: Partial<Pick<Player, 'name' | 'jerseyNumber' | 'isCaptain'>>
): Promise<void> {
  requireUid();
  const path = `players/${playerId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    const v = clampStr(updates.name, 80);
    if (v.length >= 2) clean.name = v;
  }
  if (updates.jerseyNumber !== undefined) clean.jerseyNumber = clampStr(updates.jerseyNumber, 6);
  if (updates.isCaptain !== undefined) clean.isCaptain = Boolean(updates.isCaptain);
  try {
    await updateDoc(doc(db, 'players', playerId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePlayer(playerId: string): Promise<void> {
  requireUid();
  const path = `players/${playerId}`;
  try {
    await deleteDoc(doc(db, 'players', playerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==================== MATCHES / FIXTURES ====================

const VALID_MATCH_STAGES: ReadonlySet<MatchStage> = new Set([
  'group',
  'swiss',
  'semifinal',
  'third_place',
  'final',
]);
const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function isPermissionDeniedError(err: unknown): boolean {
  if (!err) return false;
  const code = typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code.includes('permission-denied') ||
    msg.toLowerCase().includes('missing or insufficient permissions') ||
    msg.toLowerCase().includes('permission-denied')
  );
}

async function diagnoseMatchCreatePermissionFailure(params: {
  uid: string;
  tournamentId: string;
  team1Id: string;
  team2Id: string;
  groupId: string;
  isBye: boolean;
}): Promise<string> {
  const parts: string[] = [];
  try {
    const user = auth.currentUser;
    if (!user) {
      return 'auth=signed_out';
    }
    try {
      const tokenRes = await user.getIdTokenResult();
      const provider = tokenRes.signInProvider || (user.isAnonymous ? 'anonymous' : 'unknown');
      const claimEmail = typeof tokenRes.claims?.email === 'string' ? tokenRes.claims.email : '';
      const claimVerified = tokenRes.claims?.email_verified === true;
      parts.push(`provider=${provider}`);
      if (claimEmail) {
        parts.push(`email=${claimEmail}`);
        parts.push(`verified=${claimVerified ? 'yes' : 'no'}`);
      }
      parts.push(`uid=${user.uid.slice(0, 8)}`);
    } catch {
      parts.push(`anon=${user.isAnonymous ? 'yes' : 'no'}`);
    }

    const checkExists = async (col: string, docId: string): Promise<string> => {
      try {
        const snap = await getDoc(doc(db, col, docId));
        return snap.exists() ? 'ok' : 'missing';
      } catch {
        return 'denied';
      }
    };

    const [adminStatus, tStatus, t1Status, t2Status] = await Promise.all([
      checkExists('admins', params.uid),
      checkExists('tournaments', params.tournamentId),
      checkExists('teams', params.team1Id),
      params.isBye ? Promise.resolve('bye') : checkExists('teams', params.team2Id),
    ]);
    parts.push(`adminDoc=${adminStatus}`);
    parts.push(`t=${tStatus}`);
    parts.push(`t1=${t1Status}`);
    parts.push(`t2=${t2Status}`);
    if (params.groupId && !VALID_DOC_ID_RE.test(params.groupId)) {
      parts.push('badGroupId=yes');
    }
  } catch {
    // Non-fatal diagnostic failure
  }
  return parts.join(', ');
}

export async function createMatch(input: {
  tournamentId: string;
  groupId: string;
  matchNo: string;
  stage?: MatchStage;
  roundNumber?: number;
  stageLabel?: string;
  scheduledAt: string;
  court: string;
  team1Id: string;
  team2Id: string;
  isBye?: boolean;
  walkoverReason?: string;
  umpireName?: string;
  scoringJudgeName?: string;
  timekeeperName?: string;
  halfDurationSeconds: number;
  team1Players?: Player[];
  team2Players?: Player[];
}): Promise<string> {
  const uid = requireUid('creating match fixtures');
  const id = makeValidId('mtc');
  const path = `matches/${id}`;
  const isBye = Boolean(input.isBye) || input.team2Id === '__BYE__';
  const tournamentId = clampStr(input.tournamentId, 128);
  const rawGroupId = clampStr(input.groupId, 128);
  const groupId = rawGroupId && VALID_DOC_ID_RE.test(rawGroupId) ? rawGroupId : '';
  const team1Id = clampStr(input.team1Id, 128);
  const team2Id = isBye ? '__BYE__' : clampStr(input.team2Id, 128);

  if (!VALID_DOC_ID_RE.test(tournamentId)) {
    throw new Error('Invalid tournament reference. Please reload the page and try again.');
  }
  if (!VALID_DOC_ID_RE.test(team1Id) || !VALID_DOC_ID_RE.test(team2Id) || team1Id === team2Id) {
    throw new Error('Select two valid, distinct teams before saving the fixture.');
  }

  const team1Rows = normalizeScoreRows(createEmptyScoreRows(input.team1Players || []));
  const team2Rows = normalizeScoreRows(createEmptyScoreRows(isBye ? [] : input.team2Players || []));
  const team1TieBreak = normalizeTieBreakRows(createEmptyTieBreakRows(team1Rows));
  const team2TieBreak = normalizeTieBreakRows(createEmptyTieBreakRows(team2Rows));
  const halfSec = Math.min(1800, Math.max(60, Math.round(Number(input.halfDurationSeconds) || 300)));
  const stage: MatchStage =
    input.stage && VALID_MATCH_STAGES.has(input.stage) ? input.stage : 'group';
  const roundNumber = Math.min(99, Math.max(1, Math.round(Number(input.roundNumber) || 1)));

  const buildPayload = (authorUid: string) => ({
    tournamentId,
    groupId,
    matchNo: clampStr(input.matchNo, 24) || 'M-01',
    stage,
    roundNumber,
    stageLabel: clampStr(input.stageLabel, 80),
    scheduledAt: clampStr(input.scheduledAt, 64) || '2026-12-05 | 07:30 AM',
    court: clampStr(input.court, 80) || (isBye ? 'Official Bye' : 'Court 1 - Ring A'),
    team1Id,
    team2Id,
    tossWinner: '',
    shootingFirst: '',
    umpireName: clampStr(input.umpireName, 80),
    scoringJudgeName: clampStr(input.scoringJudgeName, 80),
    timekeeperName: clampStr(input.timekeeperName, 80),
    halfDurationSeconds: halfSec,
    status: isBye ? 'completed' : 'scheduled',
    activeHalf: 1,
    timerRunning: false,
    timerRemainingSec: isBye ? 0 : halfSec,
    timerStartedAtMs: 0,
    team1Rows,
    team2Rows,
    team1TieBreak,
    team2TieBreak,
    team1BaseScore: 0,
    team2BaseScore: 0,
    team1ExtraScore: 0,
    team2ExtraScore: 0,
    team1TotalScore: 0,
    team2TotalScore: 0,
    winnerTeamId: isBye ? team1Id : '',
    walkoverReason: clampStr(
      input.walkoverReason || (isBye ? 'Official Swiss Bye (Odd Teams)' : ''),
      160
    ),
    isBye,
    isDoubleDisqualification: false,
    umpireSignature: '',
    judgeSignature: '',
    team1CaptainSignature: '',
    team2CaptainSignature: '',
    visibility: 'public',
    createdBy: authorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'matches', id), buildPayload(uid));
    return id;
  } catch (error) {
    // Auto-recover once if the browser held a stale Firebase Auth ID token
    if (isPermissionDeniedError(error) && auth.currentUser) {
      try {
        await auth.currentUser.getIdToken(true);
        const refreshedUid = auth.currentUser.uid;
        await setDoc(doc(db, 'matches', id), buildPayload(refreshedUid));
        return id;
      } catch (retryError) {
        const diag = await diagnoseMatchCreatePermissionFailure({
          uid: auth.currentUser.uid,
          tournamentId,
          team1Id,
          team2Id,
          groupId,
          isBye,
        });
        handleFirestoreError(retryError, OperationType.CREATE, path, diag);
      }
    }
    const diag = isPermissionDeniedError(error)
      ? await diagnoseMatchCreatePermissionFailure({
          uid,
          tournamentId,
          team1Id,
          team2Id,
          groupId,
          isBye,
        })
      : undefined;
    handleFirestoreError(error, OperationType.CREATE, path, diag);
  }
}

export const updateMatchData = withAdminGuard(
  async (
    matchId: string,
    updates: Partial<
      Omit<Match, 'id' | 'tournamentId' | 'visibility' | 'createdBy' | 'createdAt' | 'updatedAt'>
    >
  ): Promise<Match> => {
    requireUid('match scoring');
    const path = `matches/${matchId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };

  const strFields: Array<[keyof typeof updates, number]> = [
    ['groupId', 128],
    ['matchNo', 24],
    ['stageLabel', 80],
    ['scheduledAt', 64],
    ['court', 80],
    ['team1Id', 128],
    ['team2Id', 128],
    ['tossWinner', 10],
    ['shootingFirst', 10],
    ['umpireName', 80],
    ['scoringJudgeName', 80],
    ['timekeeperName', 80],
    ['winnerTeamId', 128],
    ['walkoverReason', 160],
    ['umpireSignature', 80],
    ['judgeSignature', 80],
    ['team1CaptainSignature', 80],
    ['team2CaptainSignature', 80],
  ];

  const nonEmptyIfProvided = new Set<keyof typeof updates>([
    'matchNo',
    'team1Id',
    'team2Id',
    'court',
    'scheduledAt',
  ]);

  for (const [k, maxLen] of strFields) {
    if (updates[k] !== undefined) {
      const clamped = clampStr(String(updates[k]), maxLen);
      if (nonEmptyIfProvided.has(k) && !clamped) continue;
      clean[k] = clamped;
    }
  }

  if (updates.stage !== undefined) {
    clean.stage = updates.stage;
  }
  if (updates.roundNumber !== undefined) {
    clean.roundNumber = Math.min(99, Math.max(1, Math.round(Number(updates.roundNumber) || 1)));
  }
  if (updates.isBye !== undefined) {
    clean.isBye = Boolean(updates.isBye);
  }
  if (updates.isDoubleDisqualification !== undefined) {
    clean.isDoubleDisqualification = Boolean(updates.isDoubleDisqualification);
  }
  if (updates.halfDurationSeconds !== undefined) {
    clean.halfDurationSeconds = Math.min(1800, Math.max(60, Math.round(Number(updates.halfDurationSeconds) || 300)));
  }
  if (updates.status !== undefined) {
    clean.status = updates.status;
  }
  if (updates.activeHalf !== undefined) {
    clean.activeHalf = updates.activeHalf === 2 ? 2 : 1;
  }
  if (updates.timerRunning !== undefined) {
    clean.timerRunning = Boolean(updates.timerRunning);
  }
  if (updates.timerRemainingSec !== undefined) {
    clean.timerRemainingSec = Math.min(1800, Math.max(0, Math.round(Number(updates.timerRemainingSec) || 0)));
  }
  if (updates.timerStartedAtMs !== undefined) {
    clean.timerStartedAtMs = Math.max(0, Math.round(Number(updates.timerStartedAtMs) || 0));
  }
  if (updates.team1Rows !== undefined) {
    clean.team1Rows = normalizeScoreRows(updates.team1Rows);
  }
  if (updates.team2Rows !== undefined) {
    clean.team2Rows = normalizeScoreRows(updates.team2Rows);
  }
  if (updates.team1TieBreak !== undefined) {
    clean.team1TieBreak = normalizeTieBreakRows(updates.team1TieBreak);
  }
  if (updates.team2TieBreak !== undefined) {
    clean.team2TieBreak = normalizeTieBreakRows(updates.team2TieBreak);
  }
  if (updates.team1BaseScore !== undefined) {
    clean.team1BaseScore = Math.min(200, Math.max(0, Math.round(Number(updates.team1BaseScore) || 0)));
  }
  if (updates.team2BaseScore !== undefined) {
    clean.team2BaseScore = Math.min(200, Math.max(0, Math.round(Number(updates.team2BaseScore) || 0)));
  }
  if (updates.team1ExtraScore !== undefined) {
    clean.team1ExtraScore = Math.min(50, Math.max(0, Math.round(Number(updates.team1ExtraScore) || 0)));
  }
  if (updates.team2ExtraScore !== undefined) {
    clean.team2ExtraScore = Math.min(50, Math.max(0, Math.round(Number(updates.team2ExtraScore) || 0)));
  }
  if (updates.team1TotalScore !== undefined) {
    clean.team1TotalScore = Math.min(250, Math.max(0, Math.round(Number(updates.team1TotalScore) || 0)));
  }
  if (updates.team2TotalScore !== undefined) {
    clean.team2TotalScore = Math.min(250, Math.max(0, Math.round(Number(updates.team2TotalScore) || 0)));
  }

  try {
    await updateDoc(doc(db, 'matches', matchId), clean);
    return { id: matchId, ...updates } as Match;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
},
{ operation: 'match scoring' }
);

export const resetMatchData = withAdminGuard(
  async (matchId: string, keepLineups: boolean = true): Promise<Match> => {
    requireUid('resetting match data');
    const path = `matches/${matchId}`;
    try {
      const snap = await getDoc(doc(db, 'matches', matchId));
      if (!snap.exists()) {
        throw new Error('Match not found.');
      }
      const existing = mapMatch(snap.id, snap.data());
      const resetFields = buildMatchResetPayload(existing, keepLineups);
      await updateDoc(doc(db, 'matches', matchId), resetFields);
      return { ...existing, ...resetFields, updatedAt: new Date().toISOString() } as Match;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
  { operation: 'resetting match data' }
);

export const awardMatchWalkover = withAdminGuard(
  async (
    matchId: string,
    winnerTeamId: string,
    reason?: string
  ): Promise<Match> => {
    requireUid('awarding a walkover');
    const path = `matches/${matchId}`;
    try {
      const snap = await getDoc(doc(db, 'matches', matchId));
      if (!snap.exists()) {
        throw new Error('Match not found.');
      }
      const existing = mapMatch(snap.id, snap.data());
      if (winnerTeamId !== existing.team1Id && winnerTeamId !== existing.team2Id) {
        throw new Error('Selected winner team is not part of this match.');
      }
      const walkoverReason = clampStr(
        reason || 'Walkover / Bye awarded — opponent failed to report',
        160
      );
      const patch = {
        status: 'completed' as const,
        timerRunning: false,
        timerStartedAtMs: 0,
        winnerTeamId,
        walkoverReason,
        isDoubleDisqualification: false,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'matches', matchId), patch);
      return {
        ...existing,
        status: 'completed',
        timerRunning: false,
        timerStartedAtMs: 0,
        winnerTeamId,
        walkoverReason,
        isDoubleDisqualification: false,
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
  { operation: 'awarding a walkover' }
);

export const clearMatchWalkoverByPoints = withAdminGuard(
  async (matchId: string): Promise<Match> => {
    requireUid('updating match winner based on points');
    const path = `matches/${matchId}`;
    try {
      const snap = await getDoc(doc(db, 'matches', matchId));
      if (!snap.exists()) {
        throw new Error('Match not found.');
      }
      const existing = mapMatch(snap.id, snap.data());
      if (existing.isBye || existing.team2Id === '__BYE__') {
        throw new Error('Official Bye fixtures cannot be converted to scored results.');
      }
      const t1 = existing.team1TotalScore;
      const t2 = existing.team2TotalScore;
      const hasScore = t1 > 0 || t2 > 0;
      const winnerTeamId = t1 > t2 ? existing.team1Id : t2 > t1 ? existing.team2Id : '';
      const nextStatus: Match['status'] = winnerTeamId
        ? 'completed'
        : hasScore
        ? 'tiebreak'
        : 'scheduled';

      const patch = {
        status: nextStatus,
        timerRunning: false,
        timerStartedAtMs: 0,
        winnerTeamId,
        walkoverReason: '',
        isDoubleDisqualification: false,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'matches', matchId), patch);
      return {
        ...existing,
        status: nextStatus,
        timerRunning: false,
        timerStartedAtMs: 0,
        winnerTeamId,
        walkoverReason: '',
        isDoubleDisqualification: false,
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
  { operation: 'updating match winner based on points' }
);

export const disqualifyBothMatchTeams = withAdminGuard(
  async (matchId: string, reason?: string): Promise<Match> => {
    requireUid('disqualifying both teams in a match');
    const path = `matches/${matchId}`;
    try {
      const snap = await getDoc(doc(db, 'matches', matchId));
      if (!snap.exists()) {
        throw new Error('Match not found.');
      }
      const existing = mapMatch(snap.id, snap.data());
      if (existing.isBye || existing.team2Id === '__BYE__') {
        throw new Error('Cannot apply double disqualification to an official Bye record.');
      }
      const cleanReason = clampStr(
        reason || 'Both teams unavailable — Double Disqualification',
        160
      );
      const disqualifiedAt = new Date().toISOString().slice(0, 40);

      const batch = writeBatch(db);
      batch.update(doc(db, 'matches', matchId), {
        status: 'completed',
        timerRunning: false,
        timerStartedAtMs: 0,
        winnerTeamId: '',
        isDoubleDisqualification: true,
        walkoverReason: cleanReason,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'teams', existing.team1Id), {
        isDisqualified: true,
        disqualificationReason: cleanReason,
        disqualifiedAt,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'teams', existing.team2Id), {
        isDisqualified: true,
        disqualificationReason: cleanReason,
        disqualifiedAt,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      return {
        ...existing,
        status: 'completed',
        timerRunning: false,
        timerStartedAtMs: 0,
        winnerTeamId: '',
        isDoubleDisqualification: true,
        walkoverReason: cleanReason,
        updatedAt: disqualifiedAt,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
  { operation: 'disqualifying both teams in a match' }
);

export const deleteMatch = withAdminGuard(
  async (matchId: string): Promise<void> => {
    requireUid('deleting a match');
    const path = `matches/${matchId}`;
    try {
      await deleteDoc(doc(db, 'matches', matchId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
  { operation: 'deleting a match' }
);

// ==================== OVERLAY STREAM HEALTH HEARTBEATS ====================

let anonHeartbeatAuthDisabled = false;

export interface OverlayHeartbeatInput {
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
}

/**
 * Reports an active overlay connection heartbeat from PRISM Live / OBS to both
 * Firestore (`overlayHeartbeats/{channelId}`) and the lightweight Express relay.
 */
export async function sendOverlayHeartbeat(input: OverlayHeartbeatInput): Promise<void> {
  const channelId = clampStr(input.channelId, 128);
  const tournamentId = clampStr(input.tournamentId, 128);
  if (!channelId || !tournamentId) return;

  const cleanPayload = {
    tournamentId,
    mode: input.mode === 'match' ? ('match' as const) : ('court' as const),
    court: clampStr(input.court, 80),
    matchId: clampStr(input.matchId, 128),
    matchNo: clampStr(input.matchNo, 24),
    orientation: input.orientation === 'portrait' ? ('portrait' as const) : ('landscape' as const),
    viewportWidth: Math.max(0, Math.min(10000, Math.round(Number(input.viewportWidth) || 0))),
    viewportHeight: Math.max(0, Math.min(10000, Math.round(Number(input.viewportHeight) || 0))),
    style: input.style === 'compact' ? ('compact' as const) : ('bar' as const),
    autoState: input.autoState,
  };

  // 1. Lightweight Express relay (works immediately inside PRISM Live even before Anonymous Auth is enabled)
  const relayPromise = fetch('/api/overlay/heartbeat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channelId, ...cleanPayload }),
    keepalive: true,
  }).catch(() => {
    // Non-fatal if running on static hosting without Express relay
  });

  // 2. Primary Firestore heartbeat (cross-instance, persistent real-time listener)
  const firestorePromise = (async () => {
    try {
      let uid = auth.currentUser?.uid || '';
      if (!uid && !anonHeartbeatAuthDisabled) {
        try {
          const cred = await signInAnonymously(auth);
          uid = cred.user.uid;
        } catch (authErr) {
          const code = (authErr as { code?: string })?.code || '';
          if (
            code === 'auth/operation-not-allowed' ||
            code === 'auth/admin-restricted-operation'
          ) {
            anonHeartbeatAuthDisabled = true;
          }
          return;
        }
      }
      if (!uid) return;

      const ref = doc(db, 'overlayHeartbeats', channelId);
      const updateBody = {
        mode: cleanPayload.mode,
        court: cleanPayload.court,
        matchId: cleanPayload.matchId,
        matchNo: cleanPayload.matchNo,
        orientation: cleanPayload.orientation,
        viewportWidth: cleanPayload.viewportWidth,
        viewportHeight: cleanPayload.viewportHeight,
        style: cleanPayload.style,
        autoState: cleanPayload.autoState,
        senderUid: uid,
        lastPingAt: serverTimestamp(),
      };

      try {
        await updateDoc(ref, updateBody);
      } catch (updErr) {
        const code = (updErr as { code?: string })?.code || '';
        if (code === 'not-found') {
          await setDoc(ref, {
            tournamentId: cleanPayload.tournamentId,
            ...updateBody,
            createdAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Never disrupt live broadcast graphics on transient network/permission errors
    }
  })();

  await Promise.allSettled([relayPromise, firestorePromise]);
}

function mapFirestoreHeartbeat(
  channelId: string,
  data: DocumentData
): OverlayHeartbeatRecord | null {
  const ts = data.lastPingAt;
  let lastPingAtMs = 0;
  if (ts instanceof Timestamp) {
    lastPingAtMs = ts.toMillis();
  } else if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    if (Number.isFinite(parsed)) lastPingAtMs = parsed;
  } else if (ts && typeof ts === 'object' && 'seconds' in ts) {
    lastPingAtMs = Number((ts as { seconds: number }).seconds) * 1000;
  }
  if (!lastPingAtMs) return null;

  return {
    channelId,
    tournamentId: String(data.tournamentId || ''),
    mode: data.mode === 'match' ? 'match' : 'court',
    court: String(data.court || ''),
    matchId: String(data.matchId || ''),
    matchNo: String(data.matchNo || ''),
    orientation: data.orientation === 'portrait' ? 'portrait' : 'landscape',
    viewportWidth: Number(data.viewportWidth) || 0,
    viewportHeight: Number(data.viewportHeight) || 0,
    style: data.style === 'compact' ? 'compact' : 'bar',
    autoState:
      data.autoState === 'live' ||
      data.autoState === 'final' ||
      data.autoState === 'up_next' ||
      data.autoState === 'waiting'
        ? data.autoState
        : 'waiting',
    lastPingAtMs,
    source: 'firestore',
  };
}

/**
 * Admin-only real-time subscription to Stream Health for a given overlay channelId.
 * Combines live Firestore `overlayHeartbeats/{channelId}` snapshot with Express relay polling.
 */
export function subscribeOverlayHeartbeat(
  channelId: string,
  onUpdate: (heartbeat: OverlayHeartbeatRecord | null) => void
): { unsubscribe: () => void; refresh: () => Promise<void> } {
  if (!channelId) {
    onUpdate(null);
    return { unsubscribe: () => {}, refresh: async () => {} };
  }

  let closed = false;
  let firestoreRecord: OverlayHeartbeatRecord | null = null;
  let relayRecord: OverlayHeartbeatRecord | null = null;

  const emitLatest = () => {
    if (closed) return;
    if (firestoreRecord && relayRecord) {
      onUpdate(
        firestoreRecord.lastPingAtMs >= relayRecord.lastPingAtMs
          ? firestoreRecord
          : relayRecord
      );
    } else {
      onUpdate(firestoreRecord || relayRecord || null);
    }
  };

  const fetchRelay = async () => {
    try {
      const res = await fetch(`/api/overlay/heartbeat/${encodeURIComponent(channelId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        heartbeat?: Omit<OverlayHeartbeatRecord, 'source'> | null;
        serverNowMs?: number;
      };
      if (closed) return;
      if (json.heartbeat && typeof json.heartbeat.lastPingAtMs === 'number') {
        // Adjust for any minor client/server clock skew using serverNowMs
        const skewMs =
          typeof json.serverNowMs === 'number' ? Date.now() - json.serverNowMs : 0;
        relayRecord = {
          ...json.heartbeat,
          lastPingAtMs: json.heartbeat.lastPingAtMs + skewMs,
          source: 'relay',
        };
      } else {
        relayRecord = null;
      }
      emitLatest();
    } catch {
      // Ignore transient poll errors
    }
  };

  const unsubFirestore = onSnapshot(
    doc(db, 'overlayHeartbeats', channelId),
    (snap) => {
      firestoreRecord = snap.exists() ? mapFirestoreHeartbeat(snap.id, snap.data()) : null;
      emitLatest();
    },
    () => {
      // Keep relay health active even if Firestore snapshot encounters a transient error
    }
  );

  void fetchRelay();
  const pollId = window.setInterval(() => {
    void fetchRelay();
  }, 8000);

  return {
    unsubscribe: () => {
      closed = true;
      unsubFirestore();
      window.clearInterval(pollId);
    },
    refresh: async () => {
      await fetchRelay();
    },
  };
}
