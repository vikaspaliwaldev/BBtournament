import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  awardMatchWalkoverRow,
  createGroupRow,
  createMatchRow,
  createPlayerRow,
  createTeamRow,
  createTournamentRow,
  deleteGroupRow,
  deleteMatchRow,
  deletePlayerRow,
  deleteTeamRow,
  deleteTournamentRow,
  getOrCreateSessionSecret,
  getStoredPasscodeRecord,
  getTournamentState,
  listTournaments,
  resetMatchRow,
  resetRoundRows,
  resetTournamentRows,
  savePasscodeRecordOnce,
  seedOfficialCarnivalInSqlite,
  updateGroupRow,
  updateMatchRow,
  updatePlayerRow,
  updateTeamRow,
  updateTournamentRow,
} from './server/db.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Persistent HMAC secret (from env or persisted once in SQLite so logins survive server restarts)
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || getOrCreateSessionSecret();

// Rate limiting for password attempts (10 attempts per 15 min per IP)
const attemptTracker = new Map<string, { count: number; resetAt: number }>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 10;

// Connected Server-Sent Events (SSE) clients for instant live scoreboard updates
const sseClients = new Set<Response>();

function broadcastSync(tournamentId?: string) {
  const payload = JSON.stringify({
    type: 'sync',
    tournamentId: tournamentId || 'all',
    ts: Date.now(),
  });
  for (const client of sseClients) {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = attemptTracker.get(ip);
  if (!entry || now > entry.resetAt) {
    attemptTracker.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= RATE_MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function resetRateLimit(ip: string): void {
  attemptTracker.delete(ip);
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function hashPasscode(password: string, saltHex: string): Buffer {
  return crypto.scryptSync(password, saltHex, 64);
}

function timingSafeStringCompare(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyPasscode(candidate: string): boolean {
  const envPass = getEnvPasscode();
  if (envPass.length > 0) {
    return timingSafeStringCompare(candidate, envPass);
  }
  const stored = getStoredPasscodeRecord();
  if (!stored) return false;
  try {
    const derived = hashPasscode(candidate, stored.salt);
    const expected = Buffer.from(stored.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function issueSessionToken(): string {
  const payload = JSON.stringify({
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    nonce: crypto.randomBytes(8).toString('hex'),
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return payload.role === 'admin' && typeof payload.exp === 'number' && Date.now() < payload.exp;
  } catch {
    return false;
  }
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !verifySessionToken(token)) {
    res.status(401).json({ error: 'Admin sign-in required. Please sign in with the admin password.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // ==================== ADMIN AUTH ROUTES ====================

  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const envPass = getEnvPasscode();
    if (envPass.length > 0) {
      res.json({ configured: true, source: 'env' });
      return;
    }
    const stored = getStoredPasscodeRecord();
    if (stored) {
      res.json({ configured: true, source: 'claimed' });
      return;
    }
    res.json({ configured: false, source: 'unclaimed' });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    if (getEnvPasscode().length > 0 || getStoredPasscodeRecord() !== null) {
      res.status(409).json({
        error: 'Admin password is already configured. Please sign in with the existing password.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Admin password must be between 6 and 128 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscode(password, salt).toString('hex');
    const saved = savePasscodeRecordOnce({
      salt,
      hash,
      createdAt: new Date().toISOString(),
    });
    if (!saved) {
      res.status(409).json({ error: 'Admin password was already set.' });
      return;
    }

    const token = issueSessionToken();
    res.status(201).json({ ok: true, token });
  });

  app.post('/api/admin/verify', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit(ip);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Too many password attempts. Please wait ${limit.retryAfterSec}s before trying again.`,
      });
      return;
    }

    if (getEnvPasscode().length === 0 && getStoredPasscodeRecord() === null) {
      res.status(412).json({ error: 'No admin password has been set yet. Please set one first.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password) {
      res.status(400).json({ error: 'Please enter the admin password.' });
      return;
    }

    if (!verifyPasscode(password)) {
      res.status(401).json({ error: 'Incorrect admin password. Please try again.' });
      return;
    }

    resetRateLimit(ip);
    const token = issueSessionToken();
    res.json({ ok: true, token });
  });

  app.get('/api/admin/session', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ valid: false });
      return;
    }
    res.json({ valid: true });
  });

  // ==================== REAL-TIME LIVE SYNC (SSE) ====================

  app.get('/api/events', (req: Request, res: Response) => {
    res.status(200).set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

    sseClients.add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // ==================== OVERLAY STREAM HEALTH HEARTBEAT RELAY ====================

  interface RelayHeartbeatEntry {
    channelId: string;
    tournamentId: string;
    mode: 'court' | 'match';
    court: string;
    matchId: string;
    matchNo: string;
    orientation: 'landscape' | 'portrait';
    viewportWidth: number;
    viewportHeight: number;
    style: 'bar' | 'compact';
    autoState: 'live' | 'final' | 'up_next' | 'waiting';
    lastPingAtMs: number;
  }

  const overlayHeartbeatsMap = new Map<string, RelayHeartbeatEntry>();
  const heartbeatIpTracker = new Map<string, { count: number; resetAt: number }>();
  const HEARTBEAT_TTL_MS = 10 * 60 * 1000;
  const HEARTBEAT_MAX_ENTRIES = 200;
  const CHANNEL_ID_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;

  const pruneOverlayHeartbeats = (now: number) => {
    for (const [key, entry] of overlayHeartbeatsMap.entries()) {
      if (now - entry.lastPingAtMs > HEARTBEAT_TTL_MS) {
        overlayHeartbeatsMap.delete(key);
      }
    }
    if (overlayHeartbeatsMap.size > HEARTBEAT_MAX_ENTRIES) {
      const oldestKey = overlayHeartbeatsMap.keys().next().value;
      if (oldestKey) overlayHeartbeatsMap.delete(oldestKey);
    }
  };

  app.post('/api/overlay/heartbeat', (req: Request, res: Response) => {
    const now = Date.now();
    const ip = getClientIp(req);
    const rate = heartbeatIpTracker.get(ip);
    if (!rate || now > rate.resetAt) {
      heartbeatIpTracker.set(ip, { count: 1, resetAt: now + 60_000 });
    } else if (rate.count >= 90) {
      res.status(429).json({ error: 'Too many heartbeat updates.' });
      return;
    } else {
      rate.count += 1;
    }

    const body = req.body || {};
    const channelId = typeof body.channelId === 'string' ? body.channelId.trim() : '';
    const tournamentId = typeof body.tournamentId === 'string' ? body.tournamentId.trim() : '';
    if (!CHANNEL_ID_REGEX.test(channelId) || !CHANNEL_ID_REGEX.test(tournamentId)) {
      res.status(400).json({ error: 'Invalid overlay heartbeat channel.' });
      return;
    }

    const mode = body.mode === 'match' ? 'match' : 'court';
    const orientation = body.orientation === 'portrait' ? 'portrait' : 'landscape';
    const style = body.style === 'compact' ? 'compact' : 'bar';
    const autoState =
      body.autoState === 'live' ||
      body.autoState === 'final' ||
      body.autoState === 'up_next' ||
      body.autoState === 'waiting'
        ? body.autoState
        : 'waiting';

    const court = typeof body.court === 'string' ? body.court.trim().slice(0, 80) : '';
    const rawMatchId = typeof body.matchId === 'string' ? body.matchId.trim() : '';
    const matchId = CHANNEL_ID_REGEX.test(rawMatchId) ? rawMatchId : '';
    const matchNo = typeof body.matchNo === 'string' ? body.matchNo.trim().slice(0, 24) : '';
    const viewportWidth = Math.max(0, Math.min(10000, Math.round(Number(body.viewportWidth) || 0)));
    const viewportHeight = Math.max(0, Math.min(10000, Math.round(Number(body.viewportHeight) || 0)));

    pruneOverlayHeartbeats(now);
    const entry: RelayHeartbeatEntry = {
      channelId,
      tournamentId,
      mode,
      court,
      matchId,
      matchNo,
      orientation,
      viewportWidth,
      viewportHeight,
      style,
      autoState,
      lastPingAtMs: now,
    };
    overlayHeartbeatsMap.set(channelId, entry);
    res.json({ ok: true, serverNowMs: now });
  });

  app.get('/api/overlay/heartbeat/:channelId', (req: Request, res: Response) => {
    const channelId = String(req.params.channelId || '').trim();
    if (!CHANNEL_ID_REGEX.test(channelId)) {
      res.status(400).json({ error: 'Invalid channelId.' });
      return;
    }
    const now = Date.now();
    pruneOverlayHeartbeats(now);
    const entry = overlayHeartbeatsMap.get(channelId) || null;
    res.set('Cache-Control', 'no-store').json({
      heartbeat: entry,
      serverNowMs: now,
    });
  });

  // ==================== PUBLIC READ ROUTES (UNLIMITED SQLITE QUERIES) ====================

  app.get('/api/tournaments', (_req: Request, res: Response) => {
    try {
      res.json({ tournaments: listTournaments() });
    } catch {
      res.status(500).json({ error: 'Failed to load tournaments from SQLite.' });
    }
  });

  app.get('/api/tournaments/:id/state', (req: Request, res: Response) => {
    try {
      const state = getTournamentState(String(req.params.id || ''));
      if (!state.tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      res.json(state);
    } catch {
      res.status(500).json({ error: 'Failed to load tournament state.' });
    }
  });

  // ==================== ADMIN MUTATION ROUTES (BEARER PROTECTED) ====================

  app.post('/api/tournaments/seed', requireAdmin, (_req: Request, res: Response) => {
    try {
      const tournament = seedOfficialCarnivalInSqlite();
      broadcastSync(tournament.id);
      res.status(201).json({ tournament });
    } catch {
      res.status(500).json({ error: 'Could not create starter tournament.' });
    }
  });

  app.post('/api/tournaments', requireAdmin, (req: Request, res: Response) => {
    try {
      const tournament = createTournamentRow(req.body || {});
      broadcastSync(tournament.id);
      res.status(201).json({ tournament });
    } catch {
      res.status(500).json({ error: 'Could not create tournament.' });
    }
  });

  app.patch('/api/tournaments/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const updated = updateTournamentRow(String(req.params.id || ''), req.body || {});
      if (!updated) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      broadcastSync(updated.id);
      res.json({ tournament: updated });
    } catch {
      res.status(500).json({ error: 'Could not update tournament.' });
    }
  });

  app.delete('/api/tournaments/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '');
      const ok = deleteTournamentRow(id);
      if (!ok) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      broadcastSync(id);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not delete tournament.' });
    }
  });

  app.post('/api/tournaments/:id/reset-round', requireAdmin, (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '');
      const roundNumber = Math.max(1, Math.min(99, Math.round(Number(req.body?.roundNumber) || 1)));
      const mode = req.body?.mode === 'delete' ? 'delete' : 'scores';
      const includeLaterRounds = Boolean(req.body?.includeLaterRounds);
      const rawStage = String(req.body?.stage || 'all');
      const stage =
        rawStage === 'swiss' || rawStage === 'group' || rawStage === 'knockout' ? rawStage : 'all';
      const result = resetRoundRows(id, roundNumber, { mode, includeLaterRounds, stage });
      broadcastSync(id);
      res.json({ ok: true, affected: result.affected });
    } catch {
      res.status(500).json({ error: 'Could not reset round.' });
    }
  });

  app.post('/api/tournaments/:id/reset', requireAdmin, (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '');
      const mode = req.body?.mode === 'clear_fixtures' ? 'clear_fixtures' : 'reset_scores';
      const result = resetTournamentRows(id, mode);
      broadcastSync(id);
      res.json({ ok: true, affected: result.affected });
    } catch {
      res.status(500).json({ error: 'Could not reset tournament.' });
    }
  });

  // Groups
  app.post('/api/groups', requireAdmin, (req: Request, res: Response) => {
    try {
      const { tournamentId, name, displayOrder } = req.body || {};
      if (!tournamentId || typeof tournamentId !== 'string') {
        res.status(400).json({ error: 'tournamentId is required.' });
        return;
      }
      const group = createGroupRow(tournamentId, String(name || 'Group A'), Number(displayOrder) || 0);
      broadcastSync(group.tournamentId);
      res.status(201).json({ group });
    } catch {
      res.status(500).json({ error: 'Could not create group.' });
    }
  });

  app.patch('/api/groups/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const group = updateGroupRow(String(req.params.id || ''), req.body || {});
      if (!group) {
        res.status(404).json({ error: 'Group not found.' });
        return;
      }
      broadcastSync(group.tournamentId);
      res.json({ group });
    } catch {
      res.status(500).json({ error: 'Could not update group.' });
    }
  });

  app.delete('/api/groups/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const result = deleteGroupRow(String(req.params.id || ''));
      if (!result.deleted) {
        res.status(404).json({ error: 'Group not found.' });
        return;
      }
      broadcastSync(result.tournamentId);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not delete group.' });
    }
  });

  // Teams
  app.post('/api/teams', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      if (!body.tournamentId || !body.name) {
        res.status(400).json({ error: 'tournamentId and team name are required.' });
        return;
      }
      const team = createTeamRow(body);
      broadcastSync(team.tournamentId);
      res.status(201).json({ team });
    } catch {
      res.status(500).json({ error: 'Could not create team.' });
    }
  });

  app.patch('/api/teams/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const team = updateTeamRow(String(req.params.id || ''), req.body || {});
      if (!team) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      broadcastSync(team.tournamentId);
      res.json({ team });
    } catch {
      res.status(500).json({ error: 'Could not update team.' });
    }
  });

  app.delete('/api/teams/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const result = deleteTeamRow(String(req.params.id || ''));
      if (!result.deleted) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      broadcastSync(result.tournamentId);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not delete team.' });
    }
  });

  // Players
  app.post('/api/players', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      if (!body.tournamentId || !body.teamId || !body.name) {
        res.status(400).json({ error: 'tournamentId, teamId, and player name are required.' });
        return;
      }
      const player = createPlayerRow(body);
      broadcastSync(player.tournamentId);
      res.status(201).json({ player });
    } catch {
      res.status(500).json({ error: 'Could not create player.' });
    }
  });

  app.patch('/api/players/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const player = updatePlayerRow(String(req.params.id || ''), req.body || {});
      if (!player) {
        res.status(404).json({ error: 'Player not found.' });
        return;
      }
      broadcastSync(player.tournamentId);
      res.json({ player });
    } catch {
      res.status(500).json({ error: 'Could not update player.' });
    }
  });

  app.delete('/api/players/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const result = deletePlayerRow(String(req.params.id || ''));
      if (!result.deleted) {
        res.status(404).json({ error: 'Player not found.' });
        return;
      }
      broadcastSync(result.tournamentId);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not delete player.' });
    }
  });

  // Matches
  app.post('/api/matches', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const isBye = Boolean(body.isBye) || body.team2Id === '__BYE__';
      if (!body.tournamentId || !body.team1Id || (!isBye && !body.team2Id)) {
        res.status(400).json({ error: 'tournamentId, team1Id, and team2Id are required.' });
        return;
      }
      if (!isBye && body.team1Id === body.team2Id) {
        res.status(400).json({ error: 'Team 1 and Team 2 must be different.' });
        return;
      }
      const match = createMatchRow({
        ...body,
        team2Id: isBye ? '__BYE__' : body.team2Id,
        isBye,
      });
      broadcastSync(match.tournamentId);
      res.status(201).json({ match });
    } catch {
      res.status(500).json({ error: 'Could not create match fixture.' });
    }
  });

  app.patch('/api/matches/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const match = updateMatchRow(String(req.params.id || ''), req.body || {});
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      broadcastSync(match.tournamentId);
      res.json({ match });
    } catch {
      res.status(500).json({ error: 'Could not update match.' });
    }
  });

  app.post('/api/matches/:id/reset', requireAdmin, (req: Request, res: Response) => {
    try {
      const keepLineups = req.body?.keepLineups !== false;
      const match = resetMatchRow(String(req.params.id || ''), keepLineups);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      broadcastSync(match.tournamentId);
      res.json({ match });
    } catch {
      res.status(500).json({ error: 'Could not reset match.' });
    }
  });

  app.post('/api/matches/:id/walkover', requireAdmin, (req: Request, res: Response) => {
    try {
      const winnerTeamId = typeof req.body?.winnerTeamId === 'string' ? req.body.winnerTeamId.trim() : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
      if (!winnerTeamId) {
        res.status(400).json({ error: 'winnerTeamId is required to award a Bye / Walkover.' });
        return;
      }
      const match = awardMatchWalkoverRow(String(req.params.id || ''), winnerTeamId, reason);
      if (!match) {
        res.status(404).json({ error: 'Match or valid team not found.' });
        return;
      }
      broadcastSync(match.tournamentId);
      res.json({ match });
    } catch {
      res.status(500).json({ error: 'Could not record Bye / Walkover.' });
    }
  });

  app.delete('/api/matches/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const result = deleteMatchRow(String(req.params.id || ''));
      if (!result.deleted) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      broadcastSync(result.tournamentId);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not delete match.' });
    }
  });

  // ==================== CHUNKED MP4 RANGE STREAMING ====================

  const MEDIA_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MiB
  const resolveMediaAssetPath = (rawFilename: string): string | null => {
    const safeName = path.basename(rawFilename);
    if (!/^[a-zA-Z0-9._-]+\.(mp4|webm|mov)$/i.test(safeName)) return null;
    const baseDirs = [
      path.resolve(__dirname, 'public', 'assets', 'aistudio'),
      path.resolve(__dirname, 'dist', 'assets', 'aistudio'),
    ];
    for (const baseDir of baseDirs) {
      const candidate = path.resolve(baseDir, safeName);
      if (
        candidate.startsWith(baseDir + path.sep) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        return candidate;
      }
    }
    return null;
  };

  app.head('/assets/aistudio/:filename', (req: Request, res: Response, next) => {
    const filePath = resolveMediaAssetPath(String(req.params.filename || ''));
    if (!filePath) {
      next();
      return;
    }
    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';
    res.status(200).set({
      'Content-Type': contentType,
      'Content-Length': String(stat.size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
    }).end();
  });

  app.get('/assets/aistudio/:filename', (req: Request, res: Response, next) => {
    const filePath = resolveMediaAssetPath(String(req.params.filename || ''));
    if (!filePath) {
      next();
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';
    const rangeHeader = req.headers.range;

    let start = 0;
    let end = Math.min(MEDIA_CHUNK_BYTES - 1, fileSize - 1);

    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const firstRange = rangeHeader.replace(/^bytes=/, '').split(',')[0].trim();
      const [rawStart, rawEnd] = firstRange.split('-');

      if (rawStart === '' && rawEnd) {
        const suffixLen = Number.parseInt(rawEnd, 10);
        if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
          res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        start = Math.max(0, fileSize - Math.min(suffixLen, MEDIA_CHUNK_BYTES));
        end = fileSize - 1;
      } else {
        start = Number.parseInt(rawStart, 10);
        if (!Number.isFinite(start) || start < 0 || start >= fileSize) {
          res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        const parsedEnd = rawEnd ? Number.parseInt(rawEnd, 10) : fileSize - 1;
        const requestedEnd = Number.isFinite(parsedEnd) ? Math.min(parsedEnd, fileSize - 1) : fileSize - 1;
        if (requestedEnd < start) {
          res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        end = Math.min(requestedEnd, start + MEDIA_CHUNK_BYTES - 1);
      }

      const chunkSize = end - start + 1;
      res.status(206).set({
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
      });
      const stream = fs.createReadStream(filePath, { start, end });
      req.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    if (fileSize <= 8 * 1024 * 1024) {
      res.status(200).set({
        'Content-Length': String(fileSize),
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600',
      });
      const stream = fs.createReadStream(filePath);
      req.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    const chunkSize = end - start + 1;
    res.status(206).set({
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(chunkSize),
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=3600',
    });
    const stream = fs.createReadStream(filePath, { start, end });
    req.on('close', () => stream.destroy());
    stream.pipe(res);
  });

  // Frontend serving: Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    // Vite 8's default /@vite/client unconditionally opens a WebSocket to port 24678
    // even when hmr/ws are disabled in middlewareMode. Serve a clean no-WS runtime shim
    // that provides Vite's exact 5 client exports (CSS injection + no-op HMR context).
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript; charset=utf-8').set('Cache-Control', 'no-cache').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== "." && url[0] !== "/")) return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay extends HTMLElement {
  constructor() { super(); }
}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
