import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  Eye,
  FileDown,
  Flag,
  Grid3X3,
  LayoutGrid,
  Lock,
  Minimize2,
  Minus,
  Monitor,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Share2,
  Smartphone,
  Sparkles,
  Trophy,
  Tv,
  Undo2,
  Unlock,
  Users,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getShotColumns,
  Group,
  isKidsTournament,
  Match,
  Player,
  ScoreRow,
  ShotColumnMeta,
  ShotMark,
  Team,
  TieBreakRow,
  Tournament,
} from '../types/tournament';
import {
  auditMatchPairings,
  buildShareableMatchSummary,
  computeMatchTotals,
  computeRowStats,
  computeStandings,
  computeTeamTableTotals,
  formatClock,
  getLiveRemainingSeconds,
  playAudioCue,
  triggerHaptic,
} from '../lib/scoring';
import { resetMatchData, updateMatchData } from '../lib/apiService';
import { runAsAdmin } from '../lib/adminGuard';
import { exportSingleMatchCsv } from '../lib/csvExport';
import { exportMatchReportPdf } from '../lib/pdfExport';

type WorkflowStep = 'toss' | 'players' | 'half1' | 'half2' | 'result';
type SideKey = 'team1' | 'team2';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

interface Props {
  match: Match | null;
  allMatches: Match[];
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  players: Player[];
  isAdmin: boolean;
  onBack: () => void;
  onSelectMatch: (matchId: string) => void;
  onOpenBigScreen?: (matchId: string) => void;
  onOpenStreamOverlay?: (matchId: string) => void;
  onImmersiveChange?: (immersive: boolean) => void;
  isSplitPane?: boolean;
  isPanelVisible?: boolean;
}

interface ShotZoneTheme {
  groupHeader: string;
  subHeader: string;
  cellBg: string;
  missBtn: string;
  madeBtn: string;
  spectatorMiss: string;
  spectatorMade: string;
  totalCell: string;
  padAccent: string;
  padMissMeta: string;
  padMadeMeta: string;
}

const SHOT_ZONE_THEMES: Record<ShotColumnMeta['group'], ShotZoneTheme> = {
  ft: {
    groupHeader: 'bg-[#D8E9FA] text-[#1D4B7A]',
    subHeader: 'bg-[#E8F3FC] text-[#1F4E7E]',
    cellBg: 'bg-[#F1F7FE]',
    missBtn: 'bg-[#E7F2FC] hover:bg-[#D6E8FA] active:bg-[#C6DFFA] text-[#285680] border border-[#BBD5EE]',
    madeBtn: 'bg-[#2563A6] hover:bg-[#1E538D] text-white border border-[#1B4A7E]',
    spectatorMiss: 'bg-[#EBF4FD] text-[#4C7399] font-semibold border border-[#CEE0F3]',
    spectatorMade: 'bg-[#2563A6] text-white font-bold',
    totalCell: 'bg-[#DFEEFB] text-[#1D4B7A]',
    padAccent: 'border-t-[#2563A6]',
    padMissMeta: 'text-[#285680]',
    padMadeMeta: 'text-[#D6E8FA]',
  },
  '1p': {
    groupHeader: 'bg-[#D4EEDF] text-[#1B5A3C]',
    subHeader: 'bg-[#E5F5EC] text-[#1E6040]',
    cellBg: 'bg-[#EFF9F3]',
    missBtn: 'bg-[#E4F4EB] hover:bg-[#D2ECDD] active:bg-[#C0E4D0] text-[#236143] border border-[#B5DBC5]',
    madeBtn: 'bg-[#2D7A56] hover:bg-[#246647] text-white border border-[#1E573C]',
    spectatorMiss: 'bg-[#E8F6EE] text-[#477A60] font-semibold border border-[#C6E5D3]',
    spectatorMade: 'bg-[#2D7A56] text-white font-bold',
    totalCell: 'bg-[#D9F0E3] text-[#1B5A3C]',
    padAccent: 'border-t-[#2D7A56]',
    padMissMeta: 'text-[#236143]',
    padMadeMeta: 'text-[#D4EEDF]',
  },
  '2p': {
    groupHeader: 'bg-[#FBE2C8] text-[#944216]',
    subHeader: 'bg-[#FDEEE0] text-[#9C491B]',
    cellBg: 'bg-[#FEF6EE]',
    missBtn: 'bg-[#FCECDD] hover:bg-[#F8DCBF] active:bg-[#F3CCA5] text-[#96491E] border border-[#EBC49D]',
    madeBtn: 'bg-[#C96A3B] hover:bg-[#B2582C] text-white border border-[#9A4A23]',
    spectatorMiss: 'bg-[#FDF0E2] text-[#A2633D] font-semibold border border-[#F0D1B2]',
    spectatorMade: 'bg-[#C96A3B] text-white font-bold',
    totalCell: 'bg-[#FBE5CF] text-[#944216]',
    padAccent: 'border-t-[#C96A3B]',
    padMissMeta: 'text-[#96491E]',
    padMadeMeta: 'text-[#FDE8D6]',
  },
  '3p': {
    groupHeader: 'bg-[#E7DDFB] text-[#4C3288]',
    subHeader: 'bg-[#F0E9FD] text-[#533990]',
    cellBg: 'bg-[#F7F3FE]',
    missBtn: 'bg-[#EFE8FC] hover:bg-[#E2D6FA] active:bg-[#D5C4F7] text-[#553B91] border border-[#CEC0EE]',
    madeBtn: 'bg-[#6847B2] hover:bg-[#573A99] text-white border border-[#4A3084]',
    spectatorMiss: 'bg-[#F3EEFD] text-[#6B54A1] font-semibold border border-[#D8CCF2]',
    spectatorMade: 'bg-[#6847B2] text-white font-bold',
    totalCell: 'bg-[#EAE1FB] text-[#4C3288]',
    padAccent: 'border-t-[#6847B2]',
    padMissMeta: 'text-[#553B91]',
    padMadeMeta: 'text-[#E7DDFB]',
  },
};

function getShotZoneTheme(group: ShotColumnMeta['group']): ShotZoneTheme {
  return SHOT_ZONE_THEMES[group];
}

function getZoneDividerClass(colIdx: number, cols: ShotColumnMeta[]): string {
  if (colIdx === 0 || cols[colIdx]?.group !== cols[colIdx - 1]?.group) {
    return 'border-l-2 border-l-[#95A7BA]';
  }
  return '';
}

function findNextFocusAfter(
  startRow: number,
  startCol: number
): { rowIdx: number; colIdx: number } {
  const startFlat = startRow * 10 + startCol;
  const nextFlat = Math.min(49, startFlat + 1);
  return {
    rowIdx: Math.floor(nextFlat / 10),
    colIdx: nextFlat % 10,
  };
}

function shortPlayerLabel(name: string, order: number): string {
  const clean = name.trim();
  if (!clean) return `Player ${order}`;
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return clean;
  return `${parts[0]} ${parts[1][0]}.`;
}

function isMobileScoringDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const smallScreen = Math.min(window.innerWidth, window.innerHeight) <= 900;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return (coarsePointer && smallScreen) || (mobileUa && smallScreen) || window.innerWidth < 768;
}

export const LiveScoresheetPage: React.FC<Props> = ({
  match,
  allMatches,
  tournament,
  groups,
  teams,
  players,
  isAdmin,
  onBack,
  onSelectMatch,
  onOpenBigScreen,
  onOpenStreamOverlay,
  onImmersiveChange,
  isSplitPane = false,
  isPanelVisible = true,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [showSummaryPreview, setShowSummaryPreview] = useState(false);
  const [showFeedersLive, setShowFeedersLive] = useState(false);
  const [showFullSheetInHalf, setShowFullSheetInHalf] = useState(false);
  const [portraitViewMode, setPortraitViewMode] = useState<'pad' | 'grid'>('pad');
  const POST_FINISH_GRACE_MS = 5000;
  const [landscapeMode, setLandscapeMode] = useState(false);
  const [editScoreWhenPaused, setEditScoreWhenPaused] = useState(false);
  const [graceUnlockUntilMs, setGraceUnlockUntilMs] = useState<number | null>(null);
  const [graceRemainingSec, setGraceRemainingSec] = useState<number>(0);
  const [isPortraitViewport, setIsPortraitViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const [showPerPlayerTieBreak, setShowPerPlayerTieBreak] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  // Optimistic local rows for zero-latency rapid 1-tap / 2-tap shot scoring
  const [optimisticRows, setOptimisticRows] = useState<{
    matchId: string;
    team1Rows: ScoreRow[];
    team2Rows: ScoreRow[];
  } | null>(null);
  const [scoreSaveState, setScoreSaveState] = useState<'idle' | 'pending' | 'saving'>('idle');
  const pendingWritesRef = useRef<number>(0);
  const pendingScoreSaveRef = useRef<{
    matchId: string;
    patch: Parameters<typeof updateMatchData>[1];
  } | null>(null);
  const scoreSaveTimerRef = useRef<number | null>(null);

  // Guided step state for Admin
  const computeInitialStep = (m: Match | null): WorkflowStep => {
    if (!m) return 'toss';
    if (m.status === 'completed' || m.status === 'tiebreak') return 'result';
    if (m.status === 'live') return m.activeHalf === 2 ? 'half2' : 'half1';
    if (m.tossWinner && m.shootingFirst) return 'players';
    return 'toss';
  };

  const [step, setStep] = useState<WorkflowStep>(() => computeInitialStep(match));

  // Notify parent App when in active single-screen live scoring mode (half1 or half2)
  const isImmersiveLiveScoring = Boolean(isAdmin && match && (step === 'half1' || step === 'half2'));
  const onImmersiveChangeRef = useRef(onImmersiveChange);
  onImmersiveChangeRef.current = onImmersiveChange;

  useEffect(() => {
    onImmersiveChangeRef.current?.(isPanelVisible && isImmersiveLiveScoring);
    return () => {
      onImmersiveChangeRef.current?.(false);
    };
  }, [isPanelVisible, isImmersiveLiveScoring]);

  // Track viewport orientation so Landscape Mode never double-rotates if device rotates natively
  useEffect(() => {
    const updateOrientation = () => {
      setIsPortraitViewport(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  // Lock background scroll while full-viewport single-page Landscape Mode is open
  useEffect(() => {
    if (!landscapeMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [landscapeMode]);

  // Automatically close Landscape Mode if leaving active half scoring
  useEffect(() => {
    if (!isImmersiveLiveScoring && landscapeMode) {
      setLandscapeMode(false);
    }
  }, [isImmersiveLiveScoring, landscapeMode]);

  // Auto-reset paused manual edit mode & grace timer whenever clock resumes, step changes, or match switches
  useEffect(() => {
    if (match?.timerRunning) {
      setEditScoreWhenPaused(false);
      setGraceUnlockUntilMs(null);
      setGraceRemainingSec(0);
    }
  }, [match?.timerRunning]);

  useEffect(() => {
    setEditScoreWhenPaused(false);
    setGraceUnlockUntilMs(null);
    setGraceRemainingSec(0);
    setShowResetConfirm(false);
  }, [step, match?.id]);

  // 5-second post-finish grace countdown: keeps score entry open briefly after 50th shot or 00:00,
  // then automatically locks all shot cells until an admin explicitly clicks Edit Score.
  useEffect(() => {
    if (!graceUnlockUntilMs) {
      setGraceRemainingSec(0);
      return;
    }
    const tickGrace = () => {
      const msLeft = graceUnlockUntilMs - Date.now();
      if (msLeft <= 0) {
        setGraceUnlockUntilMs(null);
        setGraceRemainingSec(0);
        setEditScoreWhenPaused(false);
      } else {
        setGraceRemainingSec(Math.ceil(msLeft / 1000));
      }
    };
    tickGrace();
    const id = window.setInterval(tickGrace, 150);
    return () => window.clearInterval(id);
  }, [graceUnlockUntilMs]);

  // Screen Wake Lock: keep admin phone screen awake while 5-minute clock is running or Landscape Mode is open
  const shouldHoldWakeLock = Boolean(
    isPanelVisible && ((isImmersiveLiveScoring && match?.timerRunning) || landscapeMode)
  );
  useEffect(() => {
    if (!shouldHoldWakeLock) {
      setWakeLockActive(false);
      return;
    }

    let sentinel: WakeLockSentinelLike | null = null;
    let mounted = true;

    const acquire = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        };
        if (nav.wakeLock && mounted) {
          sentinel = await nav.wakeLock.request('screen');
          if (mounted) setWakeLockActive(true);
        }
      } catch {
        if (mounted) setWakeLockActive(false);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mounted = false;
      setWakeLockActive(false);
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel && !sentinel.released) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [shouldHoldWakeLock]);

  const handleEnterLandscapeMode = async () => {
    setLandscapeMode(true);
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // iOS Safari & embedded iframes may block fullscreen; CSS overlay handles it seamlessly
    }
    try {
      const orientation = screen.orientation as { lock?: (mode: string) => Promise<void> } | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Portrait-locked phones & iOS Safari use the 90-degree rotated full-viewport overlay
    }
  };

  const handleExitLandscapeMode = async () => {
    setLandscapeMode(false);
    try {
      const orientation = screen.orientation as { unlock?: () => void } | undefined;
      orientation?.unlock?.();
    } catch {
      // Ignore if unsupported
    }
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if not in fullscreen
    }
  };

  // Cleanup native fullscreen/orientation on unmount
  useEffect(() => {
    return () => {
      try {
        const orientation = screen.orientation as { unlock?: () => void } | undefined;
        orientation?.unlock?.();
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen();
        }
      } catch {
        // Ignore
      }
    };
  }, []);

  // Focused shot cell in active scoring half
  const [focusCell, setFocusCell] = useState<{ rowIdx: number; colIdx: number }>({
    rowIdx: 0,
    colIdx: 0,
  });

  // Pre-match toss & order local draft
  const [draftToss, setDraftToss] = useState<'' | SideKey>(match?.tossWinner || '');
  const [draftFirstShooter, setDraftFirstShooter] = useState<'' | SideKey>(
    match?.shootingFirst || match?.tossWinner || ''
  );
  const [customMinutes, setCustomMinutes] = useState(
    String(Math.round((match?.halfDurationSeconds || 300) / 60))
  );

  // Officials & signatures local inputs
  const [umpireName, setUmpireName] = useState(match?.umpireName || '');
  const [scoringJudgeName, setScoringJudgeName] = useState(match?.scoringJudgeName || '');
  const [timekeeperName, setTimekeeperName] = useState(match?.timekeeperName || '');
  const [court, setCourt] = useState(match?.court || '');
  const [scheduledAt, setScheduledAt] = useState(match?.scheduledAt || '');
  const [umpireSig, setUmpireSig] = useState(match?.umpireSignature || '');
  const [judgeSig, setJudgeSig] = useState(match?.judgeSignature || '');
  const [t1CapSig, setT1CapSig] = useState(match?.team1CaptainSignature || '');
  const [t2CapSig, setT2CapSig] = useState(match?.team2CaptainSignature || '');

  // Manual umpire tie-breaker extra points inputs
  const [manualExtraT1, setManualExtraT1] = useState<number>(match?.team1ExtraScore || 0);
  const [manualExtraT2, setManualExtraT2] = useState<number>(match?.team2ExtraScore || 0);
  const [reportDownloaded, setReportDownloaded] = useState(false);

  const buzzerFiredRef = useRef<string>('');
  const finishGraceKeyRef = useRef<string>('');
  const countdownCueRef = useRef<string>('');
  const lastMatchIdRef = useRef<string>(match?.id || '');

  // Reset step and draft state when switching to a different match
  useEffect(() => {
    if (!match) return;
    if (lastMatchIdRef.current !== match.id) {
      if (pendingScoreSaveRef.current) {
        void flushPendingScoreSaveRef.current();
      }
      lastMatchIdRef.current = match.id;
      setStep(computeInitialStep(match));
      setActionError('');
      setActionNotice('');
      setShowFullSheetInHalf(false);
      setOptimisticRows(null);
      setGraceUnlockUntilMs(null);
      setGraceRemainingSec(0);
      setEditScoreWhenPaused(false);
      finishGraceKeyRef.current = '';
      pendingWritesRef.current = 0;
    }
    setDraftToss(match.tossWinner || '');
    setDraftFirstShooter(match.shootingFirst || match.tossWinner || '');
    setUmpireName(match.umpireName);
    setScoringJudgeName(match.scoringJudgeName);
    setTimekeeperName(match.timekeeperName);
    setCourt(match.court);
    setScheduledAt(match.scheduledAt);
    setUmpireSig(match.umpireSignature);
    setJudgeSig(match.judgeSignature);
    setT1CapSig(match.team1CaptainSignature);
    setT2CapSig(match.team2CaptainSignature);
    setCustomMinutes(String(Math.round(match.halfDurationSeconds / 60)));
    setManualExtraT1(match.team1ExtraScore || 0);
    setManualExtraT2(match.team2ExtraScore || 0);
  }, [
    match?.id,
    match?.tossWinner,
    match?.shootingFirst,
    match?.umpireName,
    match?.scoringJudgeName,
    match?.timekeeperName,
    match?.court,
    match?.scheduledAt,
    match?.umpireSignature,
    match?.judgeSignature,
    match?.team1CaptainSignature,
    match?.team2CaptainSignature,
    match?.halfDurationSeconds,
    match?.team1ExtraScore,
    match?.team2ExtraScore,
  ]);

  // Clear optimistic override once Firestore catches up and no local writes or queued debounces remain
  useEffect(() => {
    if (
      pendingWritesRef.current === 0 &&
      !pendingScoreSaveRef.current &&
      optimisticRows &&
      match &&
      optimisticRows.matchId === match.id
    ) {
      setOptimisticRows(null);
    }
  }, [match?.team1Rows, match?.team2Rows, match?.id, optimisticRows]);

  // Live clock tick (synced across Admin & Spectators via server timerStartedAtMs) + Final-10s countdown audio
  useEffect(() => {
    if (!match?.timerRunning) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      const rem = getLiveRemainingSeconds(match, t);
      if (soundEnabled && rem > 0 && rem <= 10) {
        const cueKey = `${match.id}-${match.activeHalf}-${match.timerStartedAtMs}-${rem}`;
        if (countdownCueRef.current !== cueKey) {
          countdownCueRef.current = cueKey;
          playAudioCue(rem <= 3 ? 'countdown_final' : 'countdown_tick');
        }
      }
      if (rem === 0) {
        const key = `${match.id}-${match.activeHalf}-${match.timerStartedAtMs}`;
        if (buzzerFiredRef.current !== key) {
          buzzerFiredRef.current = key;
          if (soundEnabled) playAudioCue('buzzer');
          if (hapticsEnabled) triggerHaptic('action');
          if (isAdmin) {
            // Give a 5-second grace period after time expires so scorer can complete
            // or 2nd-tap the final shot, then auto-lock the score.
            if (finishGraceKeyRef.current !== key) {
              finishGraceKeyRef.current = key;
              setEditScoreWhenPaused(false);
              setGraceUnlockUntilMs(Date.now() + POST_FINISH_GRACE_MS);
            }
            void runAsAdmin(
              isAdmin,
              'stopping the match clock',
              () =>
                updateMatchData(match.id, {
                  timerRunning: false,
                  timerRemainingSec: 0,
                  timerStartedAtMs: 0,
                }),
              {
                onDenied: (err) => setActionError(err.message),
              }
            ).catch((err) => {
              setActionError(formatErr(err, 'Could not stop match clock'));
            });
          }
        }
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [match, isAdmin, soundEnabled, hapticsEnabled]);

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const team1 = useMemo(() => teams.find((t) => t.id === match?.team1Id), [teams, match?.team1Id]);
  const team2 = useMemo(() => teams.find((t) => t.id === match?.team2Id), [teams, match?.team2Id]);
  const group = useMemo(() => groups.find((g) => g.id === match?.groupId), [groups, match?.groupId]);

  const team1Players = useMemo(
    () => players.filter((p) => p.teamId === match?.team1Id),
    [players, match?.team1Id]
  );
  const team2Players = useMemo(
    () => players.filter((p) => p.teamId === match?.team2Id),
    [players, match?.team2Id]
  );

  // Effective rows combine optimistic local clicks with live Firestore match rows
  const liveTeam1Rows =
    optimisticRows && match && optimisticRows.matchId === match.id
      ? optimisticRows.team1Rows
      : match?.team1Rows || [];
  const liveTeam2Rows =
    optimisticRows && match && optimisticRows.matchId === match.id
      ? optimisticRows.team2Rows
      : match?.team2Rows || [];

  const shotColumns = useMemo(() => getShotColumns(tournament), [tournament]);

  // Subtle score flicker pulse counters per team side (increments only when points increase)
  const [scoreFlickerPulse, setScoreFlickerPulse] = useState<{ team1: number; team2: number }>({
    team1: 0,
    team2: 0,
  });
  const prevTrackedScoresRef = useRef<{ matchId: string; team1: number; team2: number } | null>(
    null
  );

  const trackedT1Total = useMemo(() => {
    if (!match) return 0;
    return computeTeamTableTotals(liveTeam1Rows, shotColumns).totalPoints + (match.team1ExtraScore || 0);
  }, [match, liveTeam1Rows, shotColumns]);

  const trackedT2Total = useMemo(() => {
    if (!match) return 0;
    return computeTeamTableTotals(liveTeam2Rows, shotColumns).totalPoints + (match.team2ExtraScore || 0);
  }, [match, liveTeam2Rows, shotColumns]);

  useEffect(() => {
    if (!match) {
      prevTrackedScoresRef.current = null;
      return;
    }
    const prev = prevTrackedScoresRef.current;
    if (!prev || prev.matchId !== match.id) {
      prevTrackedScoresRef.current = {
        matchId: match.id,
        team1: trackedT1Total,
        team2: trackedT2Total,
      };
      setScoreFlickerPulse({ team1: 0, team2: 0 });
      return;
    }
    const t1Scored = trackedT1Total > prev.team1;
    const t2Scored = trackedT2Total > prev.team2;
    if (t1Scored || t2Scored) {
      setScoreFlickerPulse((curr) => ({
        team1: t1Scored ? curr.team1 + 1 : curr.team1,
        team2: t2Scored ? curr.team2 + 1 : curr.team2,
      }));
    }
    prevTrackedScoresRef.current = {
      matchId: match.id,
      team1: trackedT1Total,
      team2: trackedT2Total,
    };
  }, [match?.id, trackedT1Total, trackedT2Total]);

  const pairingWarnings = useMemo(() => {
    if (!match) return [];
    return auditMatchPairings(
      { ...match, team1Rows: liveTeam1Rows, team2Rows: liveTeam2Rows },
      allMatches
    );
  }, [match, liveTeam1Rows, liveTeam2Rows, allMatches]);

  // Determine shooting order (which team shoots in 1st Half vs 2nd Half)
  const firstSide: SideKey = match?.shootingFirst === 'team2' ? 'team2' : 'team1';
  const secondSide: SideKey = firstSide === 'team1' ? 'team2' : 'team1';

  // Reset focus cursor to Player 1, Shot 1 when entering half1 or half2
  useEffect(() => {
    if (!match) return;
    if (step === 'half1' || step === 'half2') {
      setFocusCell({ rowIdx: 0, colIdx: 0 });
    }
  }, [step, match?.id, firstSide, secondSide]);

  const formatErr = (err: unknown, fallback: string) => {
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message);
        if (parsed?.error) return `${fallback}: ${parsed.error}`;
      } catch {
        return err.message;
      }
    }
    return fallback;
  };

  // Flush any debounced score save when tab hides, closes, or component unmounts
  const flushPendingScoreSaveRef = useRef<() => Promise<boolean>>(async () => true);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && pendingScoreSaveRef.current) {
        void flushPendingScoreSaveRef.current();
      }
    };
    const onPageHide = () => {
      if (pendingScoreSaveRef.current) {
        void flushPendingScoreSaveRef.current();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      if (scoreSaveTimerRef.current !== null) {
        window.clearTimeout(scoreSaveTimerRef.current);
        scoreSaveTimerRef.current = null;
      }
      if (pendingScoreSaveRef.current) {
        void flushPendingScoreSaveRef.current();
      }
    };
  }, []);

  // Desktop keyboard shortcuts for fast officiating (active during half1/half2)
  const liveKeyHandlersRef = useRef<{
    active: boolean;
    onSpace: () => void;
    onMade: () => void;
    onMiss: () => void;
    onUndo: () => void;
    onMove: (dr: number, dc: number) => void;
  }>({
    active: false,
    onSpace: () => {},
    onMade: () => {},
    onMiss: () => {},
    onUndo: () => {},
    onMove: () => {},
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!liveKeyHandlersRef.current.active) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        liveKeyHandlersRef.current.onSpace();
      } else if (e.key === '1') {
        e.preventDefault();
        liveKeyHandlersRef.current.onMade();
      } else if (e.key === '0' || e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        liveKeyHandlersRef.current.onMiss();
      } else if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace') {
        e.preventDefault();
        liveKeyHandlersRef.current.onUndo();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        liveKeyHandlersRef.current.onMove(0, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        liveKeyHandlersRef.current.onMove(0, -1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        liveKeyHandlersRef.current.onMove(1, 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        liveKeyHandlersRef.current.onMove(-1, 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!match) {
    return (
      <div className="bg-white border border-[#E5E2D9] rounded-xl p-6 sm:p-10 text-center space-y-4">
        <p className="text-sm text-[#64707E]">Select a match to open the Official Referee & Scoring Judge Scoresheet.</p>
        {allMatches.length > 0 && (
          <div className="max-w-md mx-auto">
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) onSelectMatch(e.target.value);
              }}
              className="w-full px-3 py-2.5 text-sm border border-[#E5E2D9] rounded-lg bg-white text-[#26303D]"
            >
              <option value="">Choose a match...</option>
              {allMatches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.matchNo}: {teamById.get(m.team1Id)?.name || 'Team 1'} vs {teamById.get(m.team2Id)?.name || 'Team 2'}
                </option>
              ))}
            </select>
          </div>
        )}
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Back to Fixtures
        </button>
      </div>
    );
  }

  const isKids = isKidsTournament(tournament);
  const firstScorePulse = scoreFlickerPulse[firstSide];
  const secondScorePulse = scoreFlickerPulse[secondSide];

  const getSideInfo = (side: SideKey) => {
    const rows = side === 'team1' ? liveTeam1Rows : liveTeam2Rows;
    const totals = computeTeamTableTotals(rows, shotColumns);
    const extraScore = side === 'team1' ? match.team1ExtraScore : match.team2ExtraScore;
    if (side === 'team1') {
      return {
        side,
        team: team1,
        teamId: match.team1Id,
        rows,
        tieBreak: match.team1TieBreak,
        roster: team1Players,
        baseScore: totals.totalPoints,
        extraScore,
        totalScore: totals.totalPoints + extraScore,
        totals,
      };
    }
    return {
      side,
      team: team2,
      teamId: match.team2Id,
      rows,
      tieBreak: match.team2TieBreak,
      roster: team2Players,
      baseScore: totals.totalPoints,
      extraScore,
      totalScore: totals.totalPoints + extraScore,
      totals,
    };
  };

  const firstInfo = getSideInfo(firstSide);
  const secondInfo = getSideInfo(secondSide);
  const remainingSec = getLiveRemainingSeconds(match, nowMs);

  const isHalf1Complete =
    step === 'half1' &&
    match.status !== 'scheduled' &&
    !match.timerRunning &&
    remainingSec === 0;

  const isHalf2Complete =
    step === 'half2' &&
    match.activeHalf === 2 &&
    !match.timerRunning &&
    remainingSec === 0;

  const liveT1Total = getSideInfo('team1').totalScore;
  const liveT2Total = getSideInfo('team2').totalScore;
  const isScoreTied = liveT1Total === liveT2Total;
  const isBaseTied = getSideInfo('team1').baseScore === getSideInfo('team2').baseScore;

  // ==================== SAFE FIRESTORE MUTATION WRAPPER ====================

  const runUpdate = async (
    patch: Parameters<typeof updateMatchData>[1],
    fallbackError = 'Could not update match'
  ): Promise<boolean> => {
    setActionError('');
    try {
      const result = await runAsAdmin(
        isAdmin,
        'updating match scores',
        async () => {
          await updateMatchData(match.id, patch);
          return true;
        },
        {
          onDenied: (err) => setActionError(err.message),
        }
      );
      return Boolean(result);
    } catch (err) {
      setActionError(formatErr(err, fallbackError));
      return false;
    }
  };

  const flushPendingScoreSave = async (): Promise<boolean> => {
    if (scoreSaveTimerRef.current !== null) {
      window.clearTimeout(scoreSaveTimerRef.current);
      scoreSaveTimerRef.current = null;
    }
    const queued = pendingScoreSaveRef.current;
    if (!queued) return true;
    pendingScoreSaveRef.current = null;

    pendingWritesRef.current += 1;
    setScoreSaveState('saving');
    try {
      const ok = await runAsAdmin(
        isAdmin,
        'updating match scores',
        async () => {
          await updateMatchData(queued.matchId, queued.patch);
          return true;
        },
        {
          onDenied: (err) => setActionError(err.message),
        }
      );
      if (!ok) {
        setOptimisticRows(null);
      }
      return Boolean(ok);
    } catch (err) {
      setActionError(formatErr(err, 'Could not save score update'));
      setOptimisticRows(null);
      return false;
    } finally {
      pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      if (pendingWritesRef.current === 0 && !pendingScoreSaveRef.current) {
        setScoreSaveState('idle');
      }
    }
  };

  flushPendingScoreSaveRef.current = flushPendingScoreSave;

  const persistScores = async (
    nextT1Rows: ScoreRow[],
    nextT2Rows: ScoreRow[],
    nextT1TB: TieBreakRow[],
    nextT2TB: TieBreakRow[],
    extraPatch: Record<string, unknown> = {},
    preserveManualExtra = true,
    options?: { debounceMs?: number }
  ) => {
    // Immediate optimistic local update so rapid 1-tap / 2-tap feels instant
    setOptimisticRows({
      matchId: match.id,
      team1Rows: nextT1Rows,
      team2Rows: nextT2Rows,
    });

    const totals = computeMatchTotals(
      match.team1Id,
      match.team2Id,
      nextT1Rows,
      nextT2Rows,
      nextT1TB,
      nextT2TB,
      shotColumns
    );

    const t1Extra =
      preserveManualExtra && totals.team1ExtraScore === 0
        ? match.team1ExtraScore
        : totals.team1ExtraScore;
    const t2Extra =
      preserveManualExtra && totals.team2ExtraScore === 0
        ? match.team2ExtraScore
        : totals.team2ExtraScore;

    const team1TotalScore = totals.team1BaseScore + t1Extra;
    const team2TotalScore = totals.team2BaseScore + t2Extra;
    const winnerTeamId =
      team1TotalScore > team2TotalScore
        ? match.team1Id
        : team2TotalScore > team1TotalScore
        ? match.team2Id
        : '';

    const clearPriorWalkover = !match.isBye && (team1TotalScore > 0 || team2TotalScore > 0);

    const fullPatch: Parameters<typeof updateMatchData>[1] = {
      team1Rows: nextT1Rows,
      team2Rows: nextT2Rows,
      team1TieBreak: nextT1TB,
      team2TieBreak: nextT2TB,
      team1BaseScore: totals.team1BaseScore,
      team2BaseScore: totals.team2BaseScore,
      team1ExtraScore: t1Extra,
      team2ExtraScore: t2Extra,
      team1TotalScore,
      team2TotalScore,
      winnerTeamId,
      ...(clearPriorWalkover ? { walkoverReason: '', isDoubleDisqualification: false } : {}),
      ...extraPatch,
    };

    const debounceMs = options?.debounceMs ?? 0;
    if (debounceMs > 0) {
      pendingScoreSaveRef.current = { matchId: match.id, patch: fullPatch };
      setScoreSaveState('pending');
      if (scoreSaveTimerRef.current !== null) {
        window.clearTimeout(scoreSaveTimerRef.current);
      }
      scoreSaveTimerRef.current = window.setTimeout(() => {
        scoreSaveTimerRef.current = null;
        void flushPendingScoreSaveRef.current();
      }, debounceMs);
      return true;
    }

    // Immediate write supersedes any older queued debounced payload
    if (scoreSaveTimerRef.current !== null) {
      window.clearTimeout(scoreSaveTimerRef.current);
      scoreSaveTimerRef.current = null;
    }
    pendingScoreSaveRef.current = null;

    pendingWritesRef.current += 1;
    setScoreSaveState('saving');
    try {
      const ok = await runUpdate(fullPatch, 'Could not save score update');
      if (!ok) {
        setOptimisticRows(null);
      }
      return ok;
    } finally {
      pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      if (pendingWritesRef.current === 0 && !pendingScoreSaveRef.current) {
        setScoreSaveState('idle');
      }
    }
  };

  // ==================== STEP 1: TOSS & SHOOTING ORDER ====================

  const handleFlipCoin = () => {
    const winner: SideKey = Math.random() < 0.5 ? 'team1' : 'team2';
    setDraftToss(winner);
    setDraftFirstShooter(winner);
  };

  const handleSaveTossAndProceed = async () => {
    if (!isAdmin) return;
    if (!draftToss) {
      setActionError('Select which team won the toss.');
      return;
    }
    if (!draftFirstShooter) {
      setActionError('Select which team is shooting first.');
      return;
    }
    setBusyAction(true);
    setActionError('');
    setActionNotice('');
    try {
      const secs = Math.max(60, Math.min(1800, Math.round((Number(customMinutes) || 5) * 60)));
      const ok = await runUpdate(
        {
          tossWinner: draftToss,
          shootingFirst: draftFirstShooter,
          halfDurationSeconds: secs,
          timerRemainingSec: match.status === 'scheduled' ? secs : match.timerRemainingSec,
          umpireName,
          scoringJudgeName,
          timekeeperName,
          court,
          scheduledAt,
        },
        'Could not save toss and match settings'
      );
      if (ok) {
        setStep('players');
      }
    } finally {
      setBusyAction(false);
    }
  };

  // ==================== STEP 2: PLAYER LINEUPS ====================

  const handleSelectPlayer = async (
    side: SideKey,
    rowIndex: number,
    role: 'shooter' | 'feeder',
    playerId: string
  ) => {
    if (!isAdmin) return;
    const roster = side === 'team1' ? team1Players : team2Players;
    const found = roster.find((p) => p.id === playerId);
    const rows = side === 'team1' ? [...liveTeam1Rows] : [...liveTeam2Rows];
    const row = { ...rows[rowIndex] };

    if (role === 'shooter') {
      row.shooterId = found ? found.id : '';
      row.shooterName = found ? found.name : '';
    } else {
      row.feederId = found ? found.id : '';
      row.feederName = found ? found.name : '';
    }
    rows[rowIndex] = row;

    const nextT1TB =
      side === 'team1'
        ? match.team1TieBreak.map((tb, idx) =>
            idx === rowIndex && role === 'shooter'
              ? { ...tb, shooterId: row.shooterId, shooterName: row.shooterName }
              : tb
          )
        : match.team1TieBreak;
    const nextT2TB =
      side === 'team2'
        ? match.team2TieBreak.map((tb, idx) =>
            idx === rowIndex && role === 'shooter'
              ? { ...tb, shooterId: row.shooterId, shooterName: row.shooterName }
              : tb
          )
        : match.team2TieBreak;

    await persistScores(
      side === 'team1' ? rows : liveTeam1Rows,
      side === 'team2' ? rows : liveTeam2Rows,
      nextT1TB,
      nextT2TB
    );
  };

  const handleAutoAssignLineup = async (side: SideKey) => {
    if (!isAdmin) return;
    const roster = side === 'team1' ? team1Players : team2Players;
    if (roster.length === 0) {
      setActionError('No registered players found for this team yet. Add players in Teams & Players tab.');
      return;
    }
    const existingRows = side === 'team1' ? liveTeam1Rows : liveTeam2Rows;
    const chosenShooters = roster.slice(0, 5);
    const nextRows: ScoreRow[] = [0, 1, 2, 3, 4].map((idx) => {
      const shooter = chosenShooters[idx];
      const feeder =
        chosenShooters.length >= 2
          ? chosenShooters[(idx + 1) % chosenShooters.length]
          : undefined;
      return {
        ...existingRows[idx],
        order: idx + 1,
        shooterId: shooter ? shooter.id : '',
        shooterName: shooter ? shooter.name : '',
        feederId: feeder && shooter && feeder.id !== shooter.id ? feeder.id : '',
        feederName: feeder && shooter && feeder.id !== shooter.id ? feeder.name : '',
      };
    });
    const nextTB: TieBreakRow[] = (side === 'team1' ? match.team1TieBreak : match.team2TieBreak).map(
      (tb, idx) => ({
        ...tb,
        shooterId: nextRows[idx].shooterId,
        shooterName: nextRows[idx].shooterName,
      })
    );

    await persistScores(
      side === 'team1' ? nextRows : liveTeam1Rows,
      side === 'team2' ? nextRows : liveTeam2Rows,
      side === 'team1' ? nextTB : match.team1TieBreak,
      side === 'team2' ? nextTB : match.team2TieBreak
    );
  };

  // ==================== OPEN 1ST HALF SCORING (TIMER PAUSED UNTIL ADMIN STARTS) ====================

  const handleStartHalf1Scoring = async () => {
    if (!isAdmin) return;
    const prevStep = step;
    const isFreshStart = match.status === 'scheduled';
    const targetHalf: 1 | 2 = !isFreshStart && match.activeHalf === 2 ? 2 : 1;
    const targetStep: WorkflowStep = targetHalf === 2 ? 'half2' : 'half1';
    const shouldOpenLandscape = isMobileScoringDevice();
    setActionError('');
    setActionNotice('');
    setGraceUnlockUntilMs(null);
    setGraceRemainingSec(0);
    setEditScoreWhenPaused(false);
    // Enter scoring step & request landscape mode synchronously inside the user tap gesture
    setStep(targetStep);
    setFocusCell({ rowIdx: 0, colIdx: 0 });
    if (shouldOpenLandscape) {
      void handleEnterLandscapeMode();
    }

    // If match was already started (e.g. paused to edit lineups), preserve the paused/running clock
    // and active half instead of resetting timerRemainingSec back to halfDurationSeconds.
    if (!isFreshStart) {
      if (!match.tossWinner || !match.shootingFirst) {
        setBusyAction(true);
        try {
          await runUpdate(
            {
              tossWinner: draftToss || match.tossWinner || firstSide,
              shootingFirst: draftFirstShooter || match.shootingFirst || firstSide,
            },
            'Could not save match setup'
          );
        } finally {
          setBusyAction(false);
        }
      }
      return;
    }

    setBusyAction(true);
    try {
      const ok = await runUpdate(
        {
          tossWinner: draftToss || match.tossWinner || firstSide,
          shootingFirst: draftFirstShooter || match.shootingFirst || firstSide,
          status: 'live',
          activeHalf: 1,
          timerRunning: false,
          timerRemainingSec: match.halfDurationSeconds,
          timerStartedAtMs: 0,
        },
        'Could not open 1st half scoring'
      );
      if (!ok) {
        setStep(prevStep);
        if (shouldOpenLandscape) {
          void handleExitLandscapeMode();
        }
      }
    } finally {
      setBusyAction(false);
    }
  };

  // Strict score lock state:
  // - Before the half timer has been started (timerRunning === false & full half clock remaining):
  //   scoring is STRICTLY locked (cannot be bypassed) until the admin taps Start Timer.
  // - During live halves after timer has started: unlocked while clock is running, during the
  //   5-second post-finish grace window after 00:00, or when an admin explicitly toggles Edit Score.
  // - Post-match navigation & submission (2nd Half, Finish, Declare Winner) are never blocked.
  const isWaitingToStartTimer =
    isImmersiveLiveScoring &&
    !match.timerRunning &&
    remainingSec === match.halfDurationSeconds;
  const isInPostFinishGrace = Boolean(graceUnlockUntilMs && graceRemainingSec > 0);
  const isLiveScoringLocked = isImmersiveLiveScoring
    ? isWaitingToStartTimer || (!match.timerRunning && !editScoreWhenPaused && !isInPostFinishGrace)
    : step === 'result'
    ? !editScoreWhenPaused
    : false;

  const handleToggleManualScoreEdit = () => {
    if (isWaitingToStartTimer) return;
    if (isInPostFinishGrace || editScoreWhenPaused) {
      // Lock score immediately (cancels any remaining grace countdown)
      setGraceUnlockUntilMs(null);
      setGraceRemainingSec(0);
      setEditScoreWhenPaused(false);
    } else {
      // Admin explicitly unlocks score editing until they click Lock Score again
      setEditScoreWhenPaused(true);
    }
  };

  // ==================== DEFAULT MISS (0) / 1ST-TAP MADE (1) / 2ND-TAP MISS (0) ====================

  const handleMarkShotValue = (
    side: SideKey,
    rowIndex: number,
    colIndex: number,
    value: ShotMark,
    advanceCursor = false
  ) => {
    if (!isAdmin || isLiveScoringLocked) return;
    if (hapticsEnabled) {
      triggerHaptic(value === 1 ? 'made' : 'miss');
    }
    const sourceT1 = liveTeam1Rows;
    const sourceT2 = liveTeam2Rows;
    const rows = side === 'team1' ? [...sourceT1] : [...sourceT2];
    const row = { ...rows[rowIndex], shots: [...rows[rowIndex].shots] as ShotMark[] };
    row.shots[colIndex] = value;
    rows[rowIndex] = row;

    setFocusCell(
      advanceCursor
        ? findNextFocusAfter(rowIndex, colIndex)
        : { rowIdx: rowIndex, colIdx: colIndex }
    );

    const nextStatus = match.status === 'scheduled' ? 'live' : match.status;
    void persistScores(
      side === 'team1' ? rows : sourceT1,
      side === 'team2' ? rows : sourceT2,
      match.team1TieBreak,
      match.team2TieBreak,
      { status: nextStatus },
      true,
      { debounceMs: 450 }
    );
  };

  // Instant direct cell toggle:
  // Default state is attempted & unsuccessful (0)
  // 1st tap -> 1 (Made / Successful!)
  // 2nd tap -> 0 (Missed / Unsuccessful)
  const handleCellTap = (side: SideKey, rowIndex: number, colIndex: number) => {
    if (!isAdmin || isLiveScoringLocked) return;
    const rows = side === 'team1' ? liveTeam1Rows : liveTeam2Rows;
    const current = rows[rowIndex].shots[colIndex];
    const nextVal: ShotMark = current === 1 ? 0 : 1;
    handleMarkShotValue(side, rowIndex, colIndex, nextVal, false);
  };

  // ==================== HALF TRANSITIONS & TIMER CONTROLS ====================

  const handleStartHalf2Scoring = async () => {
    if (!isAdmin) return;
    await flushPendingScoreSave();
    const prevStep = step;
    const isAlreadyInHalf2 = match.status !== 'scheduled' && match.activeHalf === 2;
    const shouldOpenLandscape = isMobileScoringDevice() && !landscapeMode;
    setGraceUnlockUntilMs(null);
    setGraceRemainingSec(0);
    setEditScoreWhenPaused(false);
    setActionError('');
    setActionNotice('');
    setStep('half2');
    setFocusCell({ rowIdx: 0, colIdx: 0 });
    if (shouldOpenLandscape) {
      void handleEnterLandscapeMode();
    }

    // If 2nd half is already underway (e.g. paused), return without resetting its clock
    if (isAlreadyInHalf2) {
      return;
    }

    setBusyAction(true);
    try {
      const ok = await runUpdate(
        {
          status: 'live',
          activeHalf: 2,
          timerRunning: false,
          timerRemainingSec: match.halfDurationSeconds,
          timerStartedAtMs: 0,
        },
        'Could not open 2nd half scoring'
      );
      if (!ok) {
        setStep(prevStep);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleEndHalf2AndShowResult = async () => {
    if (!isAdmin) return;
    await flushPendingScoreSave();
    setGraceUnlockUntilMs(null);
    setGraceRemainingSec(0);
    setEditScoreWhenPaused(false);
    setBusyAction(true);
    setActionError('');
    try {
      const currentRem = getLiveRemainingSeconds(match, Date.now());
      if (soundEnabled && match.timerRunning) playAudioCue('buzzer');
      const tied = liveT1Total === liveT2Total;
      const ok = await runUpdate(
        {
          status: tied ? 'tiebreak' : 'live',
          activeHalf: 2,
          timerRunning: false,
          timerRemainingSec: currentRem,
          timerStartedAtMs: 0,
        },
        'Could not finish 2nd half'
      );
      if (ok) {
        setStep('result');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleStartTimer = async () => {
    if (!isAdmin) return;
    await flushPendingScoreSave();
    setGraceUnlockUntilMs(null);
    setGraceRemainingSec(0);
    setEditScoreWhenPaused(false);
    if (soundEnabled) playAudioCue('whistle');
    const now = Date.now();
    setNowMs(now);
    const currentRem = getLiveRemainingSeconds(match, now);
    const startRemaining = currentRem > 0 ? currentRem : match.halfDurationSeconds;
    await runUpdate(
      {
        status: 'live',
        activeHalf: step === 'half2' ? 2 : step === 'half1' ? 1 : match.activeHalf,
        timerRunning: true,
        timerRemainingSec: startRemaining,
        timerStartedAtMs: now,
      },
      'Could not start match clock'
    );
  };

  const handlePauseTimer = async () => {
    if (!isAdmin) return;
    await flushPendingScoreSave();
    setGraceUnlockUntilMs(null);
    setGraceRemainingSec(0);
    setEditScoreWhenPaused(false);
    const currentRem = getLiveRemainingSeconds(match, Date.now());
    await runUpdate(
      {
        timerRunning: false,
        timerRemainingSec: currentRem,
        timerStartedAtMs: 0,
      },
      'Could not stop match clock'
    );
  };

  const handleResetHalfTimer = async () => {
    if (!isAdmin) return;
    await flushPendingScoreSave();
    setGraceUnlockUntilMs(null);
    setGraceRemainingSec(0);
    setEditScoreWhenPaused(false);
    await runUpdate(
      {
        timerRunning: false,
        timerRemainingSec: match.halfDurationSeconds,
        timerStartedAtMs: 0,
      },
      'Could not reset half clock'
    );
  };

  // ==================== DECLARE WINNER & MANUAL TIE-BREAKER ====================

  const handleSaveManualTieBreak = async (finalizeAfter = false) => {
    if (!isAdmin) return;
    await flushPendingScoreSave();
    setBusyAction(true);
    setActionError('');
    setActionNotice('');
    try {
      const e1 = Math.max(0, Math.min(50, Math.round(Number(manualExtraT1) || 0)));
      const e2 = Math.max(0, Math.min(50, Math.round(Number(manualExtraT2) || 0)));
      const b1 = getSideInfo('team1').baseScore;
      const b2 = getSideInfo('team2').baseScore;
      const total1 = b1 + e1;
      const total2 = b2 + e2;

      if (finalizeAfter && total1 === total2) {
        setActionError('Scores are still tied! Enter the winning tie-breaker points reported by the umpire before declaring a winner.');
        return;
      }

      const winnerId = total1 > total2 ? match.team1Id : total2 > total1 ? match.team2Id : '';
      const ok = await runUpdate(
        {
          team1ExtraScore: e1,
          team2ExtraScore: e2,
          team1TotalScore: total1,
          team2TotalScore: total2,
          winnerTeamId: winnerId,
          walkoverReason: '',
          isDoubleDisqualification: false,
          status: finalizeAfter ? 'completed' : 'tiebreak',
          timerRunning: false,
          timerStartedAtMs: 0,
          umpireSignature: umpireSig,
          judgeSignature: judgeSig,
          team1CaptainSignature: t1CapSig,
          team2CaptainSignature: t2CapSig,
        },
        'Could not save manual tie-breaker score'
      );
      if (ok) {
        const winName = winnerId === match.team1Id ? team1?.name : winnerId === match.team2Id ? team2?.name : '';
        setActionNotice(
          finalizeAfter && winName
            ? `Tie-breaker saved and ${winName} declared official winner! Group standings updated.`
            : 'Tie-breaker extra points updated.'
        );
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleSetTieBreakRowPoints = async (
    side: SideKey,
    rowIndex: number,
    pts: -1 | 0 | 1 | 2 | 3
  ) => {
    if (!isAdmin) return;
    const tb = side === 'team1' ? [...match.team1TieBreak] : [...match.team2TieBreak];
    tb[rowIndex] = { ...tb[rowIndex], points: pts };
    await persistScores(
      liveTeam1Rows,
      liveTeam2Rows,
      side === 'team1' ? tb : match.team1TieBreak,
      side === 'team2' ? tb : match.team2TieBreak,
      { status: match.status === 'completed' ? 'completed' : 'tiebreak' },
      false
    );
  };

  const handleSaveOfficialsAndSignOff = async () => {
    if (!isAdmin) return;
    await runUpdate(
      {
        umpireName,
        scoringJudgeName,
        timekeeperName,
        court,
        scheduledAt,
        umpireSignature: umpireSig,
        judgeSignature: judgeSig,
        team1CaptainSignature: t1CapSig,
        team2CaptainSignature: t2CapSig,
      },
      'Could not save official metadata'
    );
  };

  const handleDeclareWinnerAndFinalize = async () => {
    if (!isAdmin) return;
    await flushPendingScoreSave();
    if (liveT1Total === liveT2Total) {
      setActionError('Match is currently tied. Enter manual umpire tie-breaker points below to break the tie.');
      return;
    }
    setBusyAction(true);
    setActionError('');
    try {
      const winnerId = liveT1Total > liveT2Total ? match.team1Id : match.team2Id;
      const t1Info = getSideInfo('team1');
      const t2Info = getSideInfo('team2');
      const ok = await runUpdate(
        {
          status: 'completed',
          team1BaseScore: t1Info.baseScore,
          team2BaseScore: t2Info.baseScore,
          team1ExtraScore: t1Info.extraScore,
          team2ExtraScore: t2Info.extraScore,
          team1TotalScore: liveT1Total,
          team2TotalScore: liveT2Total,
          winnerTeamId: winnerId,
          walkoverReason: '',
          isDoubleDisqualification: false,
          timerRunning: false,
          timerRemainingSec: getLiveRemainingSeconds(match, Date.now()),
          timerStartedAtMs: 0,
          umpireName,
          scoringJudgeName,
          timekeeperName,
          umpireSignature: umpireSig,
          judgeSignature: judgeSig,
          team1CaptainSignature: t1CapSig,
          team2CaptainSignature: t2CapSig,
        },
        'Could not finalize match result'
      );
      if (ok) {
        const winName = winnerId === match.team1Id ? team1?.name : team2?.name;
        setActionNotice(`${winName || 'Winner'} declared official match winner based on points! Standings updated.`);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestartMatch = async (keepLineups: boolean) => {
    if (scoreSaveTimerRef.current !== null) {
      window.clearTimeout(scoreSaveTimerRef.current);
      scoreSaveTimerRef.current = null;
    }
    pendingScoreSaveRef.current = null;
    setScoreSaveState('idle');
    setBusyAction(true);
    setActionError('');
    setActionNotice('');
    try {
      await runAsAdmin(
        isAdmin,
        'resetting the match',
        async () => {
          await resetMatchData(match.id, keepLineups);
          setOptimisticRows(null);
          setShowResetConfirm(false);
          setEditScoreWhenPaused(false);
          setGraceUnlockUntilMs(null);
          setGraceRemainingSec(0);
          finishGraceKeyRef.current = '';
          setLandscapeMode(false);
          setStep('toss');
          setActionNotice(
            keepLineups
              ? `Match ${match.matchNo} reset to 0–0 (player lineups kept). Ready to restart.`
              : `Match ${match.matchNo} fully reset to 0–0 with cleared lineups.`
          );
        },
        {
          onDenied: (err) => setActionError(err.message),
        }
      );
    } catch (err) {
      setActionError(formatErr(err, 'Could not reset match'));
    } finally {
      setBusyAction(false);
    }
  };

  const getShareableSummaryText = () => {
    const poolTeams = group ? teams.filter((t) => t.groupId === group.id) : teams;
    const poolMatches = group ? allMatches.filter((x) => x.groupId === group.id) : allMatches;
    const standings = computeStandings(poolTeams, poolMatches, tournament, false);
    return buildShareableMatchSummary({
      tournament,
      match: {
        ...match,
        team1Rows: liveTeam1Rows,
        team2Rows: liveTeam2Rows,
        team1TotalScore: liveT1Total,
        team2TotalScore: liveT2Total,
      },
      group: group || null,
      team1,
      team2,
      standings,
    });
  };

  const handleCopyWhatsAppSummary = async () => {
    try {
      await navigator.clipboard.writeText(getShareableSummaryText());
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2400);
    } catch {
      setShowSummaryPreview(true);
      setActionError('Clipboard blocked by browser — copy the summary text from the preview box below.');
    }
  };

  const handleExportMatchCsv = () => {
    exportSingleMatchCsv({
      tournament,
      match: {
        ...match,
        team1Rows: liveTeam1Rows,
        team2Rows: liveTeam2Rows,
        team1BaseScore: getSideInfo('team1').baseScore,
        team2BaseScore: getSideInfo('team2').baseScore,
        team1TotalScore: liveT1Total,
        team2TotalScore: liveT2Total,
      },
      group: group || null,
      teams,
    });
  };

  const handleDownloadMatchReport = () => {
    exportMatchReportPdf({
      tournament,
      match: {
        ...match,
        court: court || match.court,
        scheduledAt: scheduledAt || match.scheduledAt,
        umpireName: umpireName || match.umpireName,
        scoringJudgeName: scoringJudgeName || match.scoringJudgeName,
        timekeeperName: timekeeperName || match.timekeeperName,
        umpireSignature: umpireSig || match.umpireSignature,
        judgeSignature: judgeSig || match.judgeSignature,
        team1CaptainSignature: t1CapSig || match.team1CaptainSignature,
        team2CaptainSignature: t2CapSig || match.team2CaptainSignature,
        team1Rows: liveTeam1Rows,
        team2Rows: liveTeam2Rows,
        team1BaseScore: getSideInfo('team1').baseScore,
        team2BaseScore: getSideInfo('team2').baseScore,
        team1TotalScore: liveT1Total,
        team2TotalScore: liveT2Total,
      },
      team1,
      team2,
      group: group || null,
    });
    setReportDownloaded(true);
    window.setTimeout(() => setReportDownloaded(false), 2400);
  };

  // ==================== COMPACT SINGLE-SCREEN LIVE SCORING VIEW (MOBILE LANDSCAPE & PORTRAIT) ====================

  const renderSingleScreenLiveScorer = (side: SideKey, halfNumber: 1 | 2) => {
    const info = getSideInfo(side);
    const activeRow = info.rows[focusCell.rowIdx] || info.rows[0];
    const activeCol = shotColumns[focusCell.colIdx] || shotColumns[0];
    const currentMark = activeRow.shots[focusCell.colIdx];
    const sideWarnings = pairingWarnings.filter((w) => w.teamSide === side);
    const isHalfDone = halfNumber === 1 ? isHalf1Complete : isHalf2Complete;

    const handleUndoLast = () => {
      if (isLiveScoringLocked) return;
      if (currentMark === 1) {
        handleMarkShotValue(side, focusCell.rowIdx, focusCell.colIdx, 0, false);
        return;
      }
      const flat = focusCell.rowIdx * 10 + focusCell.colIdx;
      if (flat > 0) {
        const prev = flat - 1;
        const pr = Math.floor(prev / 10);
        const pc = prev % 10;
        handleMarkShotValue(side, pr, pc, 0, false);
      }
    };

    const targetDiff = firstInfo.totals.totalPoints - secondInfo.totals.totalPoints;

    liveKeyHandlersRef.current = {
      active: Boolean(isAdmin && isPanelVisible),
      onSpace: () => {
        if (match.timerRunning) {
          void handlePauseTimer();
        } else if (!isHalfDone) {
          void handleStartTimer();
        }
      },
      onMade: () => handleMarkShotValue(side, focusCell.rowIdx, focusCell.colIdx, 1, true),
      onMiss: () => handleMarkShotValue(side, focusCell.rowIdx, focusCell.colIdx, 0, true),
      onUndo: () => handleUndoLast(),
      onMove: (dr, dc) =>
        setFocusCell((curr) => ({
          rowIdx: Math.max(0, Math.min(4, curr.rowIdx + dr)),
          colIdx: Math.max(0, Math.min(9, curr.colIdx + dc)),
        })),
    };

    return (
      <div className="space-y-1.5 sm:space-y-2 lg:space-y-4">
        {/* ULTRA-COMPACT STICKY CLOCK + SCORE + CONTROLS BAR (Soft Pastel Powder-Blue Surface) */}
        <div
          className={`no-print ${
            isSplitPane ? 'relative' : 'sticky top-0 z-30'
          } bg-[#EDF3F9] text-[#22364D] rounded-lg border border-[#D5E2F0] px-2 py-1.5 sm:px-3 sm:py-1.5 lg:px-4 lg:py-2.5 shadow-xs`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            {/* Left: Back + Half Badge + Score */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <button
                type="button"
                onClick={async () => {
                  await flushPendingScoreSave();
                  onBack();
                }}
                title="Exit to Fixtures"
                className="p-1.5 rounded-md bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#2D4561] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={async () => {
                  await flushPendingScoreSave();
                  setStep('players');
                }}
                title="Edit player lineups"
                className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[11px] font-semibold text-[#2D4561] cursor-pointer shrink-0"
              >
                <Users className="w-3.5 h-3.5" />
                Lineups
              </button>

              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-[#FBF1E8] border border-[#EFD9C4] text-[#A85932] text-[10px] sm:text-[11px] font-mono font-bold uppercase shrink-0">
                  H{halfNumber}
                </span>
                <div className="flex items-center gap-1 sm:gap-1.5 font-mono text-xs sm:text-sm lg:text-base font-bold tabular-nums truncate">
                  <span className={halfNumber === 1 ? 'text-[#A85932]' : 'text-[#64707E]'}>
                    {firstInfo.team?.shortCode || 'T1'}
                  </span>
                  <span
                    key={`hdr-f-${firstScorePulse}`}
                    className={`text-base sm:text-lg lg:text-xl text-[#22364D] ${
                      firstScorePulse > 0 ? 'animate-score-flicker-light' : ''
                    }`}
                  >
                    {firstInfo.totalScore}
                  </span>
                  <span className="text-[#9AA5B2]">:</span>
                  <span
                    key={`hdr-s-${secondScorePulse}`}
                    className={`text-base sm:text-lg lg:text-xl text-[#22364D] ${
                      secondScorePulse > 0 ? 'animate-score-flicker-light' : ''
                    }`}
                  >
                    {secondInfo.totalScore}
                  </span>
                  <span className={halfNumber === 2 ? 'text-[#A85932]' : 'text-[#64707E]'}>
                    {secondInfo.team?.shortCode || 'T2'}
                  </span>
                </div>
                {halfNumber === 2 && (
                  <span className="hidden sm:inline-block text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white border border-[#D5E2F0] text-[#2D4561] whitespace-nowrap">
                    {targetDiff < 0
                      ? `+${Math.abs(targetDiff)} Lead`
                      : targetDiff === 0
                      ? 'TIED'
                      : `Need ${targetDiff + 1}`}
                  </span>
                )}
              </div>
            </div>

            {/* Center: High-Contrast Running Clock + Play/Pause/Reset/Sound */}
            <div className="flex items-center gap-1 sm:gap-1.5">
              <div
                className={`font-mono text-xl sm:text-2xl lg:text-3xl font-bold tabular-nums tracking-tight px-2 sm:px-3 py-0.5 rounded-md border leading-none ${
                  remainingSec <= 30 && match.timerRunning
                    ? 'bg-[#7F2D36] border-[#5E1F26] text-[#FDECEF]'
                    : 'bg-[#22364D] border-[#1A2B3E] text-[#F9E7D2]'
                }`}
              >
                {formatClock(remainingSec)}
              </div>

              {!match.timerRunning ? (
                <button
                  type="button"
                  onClick={handleStartTimer}
                  disabled={isHalfDone}
                  title={isHalfDone ? 'Half finished — use Edit Score to adjust or Reset Clock to restart' : 'Start match timer to unlock scoring'}
                  aria-label="Start timer"
                  className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-xs font-bold rounded-md cursor-pointer min-h-[34px] disabled:opacity-40 disabled:cursor-not-allowed ${
                    isWaitingToStartTimer ? 'ring-2 ring-[#EFD9C4] shadow-sm' : ''
                  }`}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span className={isWaitingToStartTimer ? 'inline' : 'hidden lg:inline'}>
                    {isWaitingToStartTimer ? 'Start Timer' : 'Resume'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePauseTimer}
                  aria-label="Pause clock"
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-[#B88635] hover:bg-[#9F722B] text-white text-xs font-bold rounded-md cursor-pointer min-h-[34px]"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Pause</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleResetHalfTimer}
                title="Reset Half Clock"
                aria-label="Reset clock"
                className="p-1.5 bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#4B5868] rounded-md cursor-pointer min-h-[34px] min-w-[32px] flex items-center justify-center"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                title={soundEnabled ? 'Mute sound & 10s countdown beeps' : 'Enable sound & 10s countdown beeps'}
                aria-label="Toggle sound"
                className="hidden sm:flex p-1.5 bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#4B5868] rounded-md cursor-pointer min-h-[34px] min-w-[32px] items-center justify-center"
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setHapticsEnabled((h) => !h)}
                title={hapticsEnabled ? 'Disable haptic vibration on taps' : 'Enable haptic vibration on taps'}
                aria-label="Toggle haptic feedback"
                className={`hidden md:flex p-1.5 rounded-md border cursor-pointer min-h-[34px] min-w-[32px] items-center justify-center ${
                  hapticsEnabled
                    ? 'bg-[#FBF1E8] hover:bg-[#F5E4D4] border-[#EFD9C4] text-[#A85932]'
                    : 'bg-white hover:bg-[#FAF9F5] border-[#D5E2F0] text-[#9AA5B2]'
                }`}
              >
                <Vibrate className="w-3.5 h-3.5" />
              </button>

              {onOpenBigScreen && (
                <button
                  type="button"
                  onClick={() => onOpenBigScreen(match.id)}
                  title="Open Courtside Big-Screen Scoreboard"
                  aria-label="Open Big Screen"
                  className="hidden md:flex p-1.5 bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#2D4561] rounded-md cursor-pointer min-h-[34px] min-w-[32px] items-center justify-center"
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
              )}

              {isAdmin && onOpenStreamOverlay && (
                <button
                  type="button"
                  onClick={() => onOpenStreamOverlay(match.id)}
                  title="Admin Only: Get YouTube / PRISM Live Stream Overlay URL"
                  aria-label="Open Stream Overlay"
                  className="hidden md:flex p-1.5 bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#2D4561] rounded-md cursor-pointer min-h-[34px] min-w-[32px] items-center justify-center"
                >
                  <Tv className="w-3.5 h-3.5" />
                </button>
              )}

              {wakeLockActive && (
                <span
                  title="Screen Wake Lock active — display will stay awake"
                  className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EAF3EE] border border-[#CCE0D4] text-[10px] font-mono text-[#2E624A]"
                >
                  <Smartphone className="w-3 h-3" />
                  Awake
                </span>
              )}
            </div>

            {/* Right: Paused Edit Score Toggle + Landscape Single-Page Button + Portrait Mode Switcher + Feeders Toggle + Next Half CTA */}
            <div className="flex items-center gap-1 sm:gap-1.5">
              {/* When Clock Stopped (after timer has started): Explicit Edit Score / Lock Score toggle */}
              {!match.timerRunning && !isWaitingToStartTimer && (
                <button
                  type="button"
                  onClick={handleToggleManualScoreEdit}
                  title={
                    isInPostFinishGrace
                      ? `Auto-locking in ${graceRemainingSec}s — tap to lock immediately`
                      : editScoreWhenPaused
                      ? 'Lock score editing'
                      : 'Unlock score editing'
                  }
                  className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-bold rounded-md cursor-pointer whitespace-nowrap min-h-[34px] transition-colors ${
                    isInPostFinishGrace
                      ? 'bg-[#EAF3EE] hover:bg-[#D9ECDF] border border-[#B8D7C4] text-[#2E624A]'
                      : editScoreWhenPaused
                      ? 'bg-[#FCF6E6] hover:bg-[#F5E9C8] border border-[#EBDCBA] text-[#7F5E1E]'
                      : 'bg-white hover:bg-[#FAF9F5] border border-[#EBDCBA] text-[#7F5E1E]'
                  }`}
                >
                  {isInPostFinishGrace ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Lock ({graceRemainingSec}s)</span>
                    </>
                  ) : editScoreWhenPaused ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Lock Score</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Score</span>
                    </>
                  )}
                </button>
              )}

              {/* 1-Tap Full-Screen Landscape Single-Page Scoring Button */}
              <button
                type="button"
                onClick={() => void handleEnterLandscapeMode()}
                title="Open scoring grid in single-page Landscape Mode"
                className="lg:hidden inline-flex items-center gap-1 px-2 py-1.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-[11px] font-bold rounded-md cursor-pointer whitespace-nowrap min-h-[34px]"
              >
                <RotateCw className="w-3.5 h-3.5 text-[#F6C8A8]" />
                <span>Landscape</span>
              </button>

              {/* Mobile Portrait View Mode Switcher */}
              <button
                type="button"
                onClick={() => setPortraitViewMode((m) => (m === 'pad' ? 'grid' : 'pad'))}
                className="sm:hidden inline-flex items-center gap-1 px-2 py-1.5 bg-white border border-[#D5E2F0] text-[#2D4561] text-[11px] font-semibold rounded-md cursor-pointer min-h-[34px]"
              >
                {portraitViewMode === 'pad' ? (
                  <>
                    <Grid3X3 className="w-3.5 h-3.5" />
                    Grid
                  </>
                ) : (
                  <>
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Pad
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowFeedersLive((v) => !v)}
                className={`hidden sm:inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-semibold border cursor-pointer min-h-[34px] ${
                  showFeedersLive
                    ? 'bg-[#2D4561] border-[#2D4561] text-white'
                    : 'bg-white border-[#D5E2F0] text-[#2D4561] hover:bg-[#FAF9F5]'
                }`}
                title="Show or hide feeder partners column"
              >
                Feeders
              </button>

              {halfNumber === 1 ? (
                <button
                  type="button"
                  onClick={handleStartHalf2Scoring}
                  disabled={busyAction}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-[#3B7A5E] hover:bg-[#2F664D] text-white text-[11px] sm:text-xs font-bold rounded-md cursor-pointer whitespace-nowrap min-h-[34px]"
                >
                  <span>2nd Half</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleEndHalf2AndShowResult}
                  disabled={busyAction}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-[#3B7A5E] hover:bg-[#2F664D] text-white text-[11px] sm:text-xs font-bold rounded-md cursor-pointer whitespace-nowrap min-h-[34px]"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Finish</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* FULL-VIEWPORT SINGLE-PAGE LANDSCAPE SCORING OVERLAY (100% Fit on Any Mobile Phone) */}
        {landscapeMode && (
          <div
            className={`no-print z-60 bg-[#F7F6F2] overflow-hidden select-none ${
              isPortraitViewport
                ? 'landscape-rotated-viewport'
                : 'fixed inset-0 w-[100dvw] h-[100dvh]'
            }`}
          >
            <div className="h-full w-full flex flex-col p-1.5 gap-1 overflow-hidden">
              {/* Row 1: Ultra-Compact Single-Line Landscape Clock & Score Bar */}
              <div className="shrink-0 bg-[#EDF3F9] text-[#22364D] border border-[#D5E2F0] rounded-md px-2 py-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => void handleExitLandscapeMode()}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#2D4561] text-[11px] font-bold rounded cursor-pointer shrink-0"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    Exit
                  </button>
                  <span className="px-1.5 py-0.5 rounded bg-[#FBF1E8] border border-[#EFD9C4] text-[#A85932] text-[10px] font-mono font-bold uppercase shrink-0">
                    H{halfNumber}
                  </span>
                  <div className="flex items-center gap-1 font-mono text-xs font-bold tabular-nums truncate">
                    <span className={halfNumber === 1 ? 'text-[#A85932]' : 'text-[#64707E]'}>
                      {firstInfo.team?.shortCode || 'T1'}
                    </span>
                    <span
                      key={`lnd-f-${firstScorePulse}`}
                      className={`text-base text-[#22364D] ${
                        firstScorePulse > 0 ? 'animate-score-flicker-light' : ''
                      }`}
                    >
                      {firstInfo.totalScore}
                    </span>
                    <span className="text-[#9AA5B2]">:</span>
                    <span
                      key={`lnd-s-${secondScorePulse}`}
                      className={`text-base text-[#22364D] ${
                        secondScorePulse > 0 ? 'animate-score-flicker-light' : ''
                      }`}
                    >
                      {secondInfo.totalScore}
                    </span>
                    <span className={halfNumber === 2 ? 'text-[#A85932]' : 'text-[#64707E]'}>
                      {secondInfo.team?.shortCode || 'T2'}
                    </span>
                  </div>
                  {halfNumber === 2 && (
                    <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white border border-[#D5E2F0] text-[#A85932] whitespace-nowrap shrink-0">
                      {targetDiff < 0
                        ? `+${Math.abs(targetDiff)}`
                        : targetDiff === 0
                        ? 'TIE'
                        : `Need ${targetDiff + 1}`}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <div
                    className={`font-mono text-xl font-bold tabular-nums px-2.5 py-0.5 rounded border leading-none ${
                      remainingSec <= 30 && match.timerRunning
                        ? 'bg-[#7F2D36] border-[#5E1F26] text-[#FDECEF]'
                        : 'bg-[#22364D] border-[#1A2B3E] text-[#F9E7D2]'
                    }`}
                  >
                    {formatClock(remainingSec)}
                  </div>
                  {!match.timerRunning ? (
                    <button
                      type="button"
                      onClick={handleStartTimer}
                      disabled={isHalfDone}
                      title={isHalfDone ? 'Half finished — use Edit to adjust or Reset Clock to restart' : 'Start timer to unlock scoring'}
                      aria-label="Start timer"
                      className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-[11px] font-bold rounded cursor-pointer h-7 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
                        isWaitingToStartTimer ? 'ring-2 ring-[#EFD9C4]' : ''
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {isWaitingToStartTimer && <span>Start Timer</span>}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePauseTimer}
                      aria-label="Pause clock"
                      className="inline-flex items-center justify-center px-2.5 py-1 bg-[#B88635] hover:bg-[#9F722B] text-white rounded cursor-pointer h-7"
                    >
                      <Pause className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleResetHalfTimer}
                    aria-label="Reset clock"
                    className="inline-flex items-center justify-center px-2 py-1 bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#4B5868] rounded cursor-pointer h-7"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((s) => !s)}
                    aria-label="Toggle sound"
                    className="inline-flex items-center justify-center px-2 py-1 bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#4B5868] rounded cursor-pointer h-7"
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!match.timerRunning && !isWaitingToStartTimer && (
                    <button
                      type="button"
                      onClick={handleToggleManualScoreEdit}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded border cursor-pointer h-7 whitespace-nowrap ${
                        isInPostFinishGrace
                          ? 'bg-[#EAF3EE] hover:bg-[#D9ECDF] border-[#B8D7C4] text-[#2E624A]'
                          : editScoreWhenPaused
                          ? 'bg-[#FCF6E6] hover:bg-[#F5E9C8] border-[#EBDCBA] text-[#7F5E1E]'
                          : 'bg-white hover:bg-[#FAF9F5] border-[#EBDCBA] text-[#7F5E1E]'
                      }`}
                    >
                      {isInPostFinishGrace ? (
                        <>
                          <Lock className="w-3 h-3" />
                          Lock ({graceRemainingSec}s)
                        </>
                      ) : editScoreWhenPaused ? (
                        <>
                          <Lock className="w-3 h-3" />
                          Lock
                        </>
                      ) : (
                        <>
                          <Pencil className="w-3 h-3" />
                          Edit
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleUndoLast}
                    disabled={isLiveScoringLocked}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-[#FAF9F5] border border-[#D5E2F0] text-[#2D4561] text-[11px] font-semibold rounded cursor-pointer h-7 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Undo2 className="w-3 h-3" />
                    Undo
                  </button>
                  {halfNumber === 1 ? (
                    <button
                      type="button"
                      onClick={handleStartHalf2Scoring}
                      disabled={busyAction}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#3B7A5E] hover:bg-[#2F664D] text-white text-[11px] font-bold rounded cursor-pointer h-7 whitespace-nowrap"
                    >
                      2nd Half
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await handleExitLandscapeMode();
                        await handleEndHalf2AndShowResult();
                      }}
                      disabled={busyAction}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#3B7A5E] hover:bg-[#2F664D] text-white text-[11px] font-bold rounded cursor-pointer h-7 whitespace-nowrap"
                    >
                      <Flag className="w-3 h-3" />
                      Finish
                    </button>
                  )}
                </div>
              </div>

              {/* Row 2: 100%-Height & 100%-Width Single-Page 5-Player × 10-Shot Matrix */}
              <div
                className={`flex-1 min-h-0 bg-white rounded-md overflow-hidden border ${
                  editScoreWhenPaused
                    ? 'border-[#DFC68F] ring-1 ring-[#EBDCBA]'
                    : 'border-[#E5E2D9]'
                }`}
              >
                <table className="w-full h-full border-collapse table-fixed">
                  <thead>
                    <tr className="text-[9px] sm:text-[10px] font-bold leading-none">
                      <th
                        rowSpan={2}
                        className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] px-1.5 text-left w-[17%]"
                      >
                        <div className="truncate uppercase">
                          {info.team?.shortCode || `T${halfNumber}`} Shooters
                        </div>
                      </th>
                      <th
                        colSpan={2}
                        className={`${SHOT_ZONE_THEMES.ft.groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                      >
                        FT (1p)
                      </th>
                      <th
                        colSpan={3}
                        className={`${SHOT_ZONE_THEMES['1p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                      >
                        1P Key (1p)
                      </th>
                      {isKids ? (
                        <th
                          colSpan={5}
                          className={`${SHOT_ZONE_THEMES['2p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                        >
                          2P Mid (2p) · 5 Shots
                        </th>
                      ) : (
                        <>
                          <th
                            colSpan={3}
                            className={`${SHOT_ZONE_THEMES['2p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                          >
                            2P Mid (2p)
                          </th>
                          <th
                            colSpan={2}
                            className={`${SHOT_ZONE_THEMES['3p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                          >
                            3P Arc (3p)
                          </th>
                        </>
                      )}
                      <th
                        rowSpan={2}
                        className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] text-center w-[5.5%]"
                      >
                        Att
                      </th>
                      <th rowSpan={2} className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] text-center w-[5.5%]">
                        Md
                      </th>
                      <th rowSpan={2} className="bg-[#DCE8F4] text-[#22364D] border border-[#DCE3EB] text-center w-[6.5%]">
                        Pts
                      </th>
                    </tr>
                    <tr className="font-bold text-[9px] sm:text-[10px] leading-none">
                      {shotColumns.map((col, colIdx) => {
                        const zone = getShotZoneTheme(col.group);
                        return (
                          <th
                            key={col.index}
                            className={`border border-[#D8DFE8] py-0.5 text-center w-[6.55%] ${zone.subHeader} ${getZoneDividerClass(colIdx, shotColumns)}`}
                          >
                            {col.label.replace(' #', '')}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody>
                    {info.rows.map((row, rowIdx) => {
                      const stats = computeRowStats(row, shotColumns);
                      const isFocusedRow = focusCell.rowIdx === rowIdx;
                      return (
                        <tr
                          key={row.order}
                          className={isFocusedRow ? 'bg-[#FBF1E8]/35' : 'bg-white'}
                        >
                          <td className="border border-[#E5E2D9] px-1.5 bg-[#FAF9F5]">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="font-mono text-[10px] font-bold text-[#64707E] shrink-0">
                                P{row.order}
                              </span>
                              <span className="text-[11px] font-semibold text-[#26303D] truncate">
                                {shortPlayerLabel(row.shooterName, row.order)}
                              </span>
                            </div>
                          </td>

                          {row.shots.map((mark, colIdx) => {
                            const colMeta = shotColumns[colIdx];
                            const zone = getShotZoneTheme(colMeta.group);
                            const isFocusedCell =
                              focusCell.rowIdx === rowIdx && focusCell.colIdx === colIdx;
                            const isMade = mark === 1;
                            const cellStyle = isMade
                              ? `${zone.madeBtn} font-bold`
                              : `${zone.missBtn} font-semibold`;
                            return (
                              <td
                                key={colIdx}
                                className={`border border-[#DFE4EC] p-0.5 text-center ${zone.cellBg} ${getZoneDividerClass(colIdx, shotColumns)}`}
                              >
                                <button
                                  type="button"
                                  disabled={isLiveScoringLocked}
                                  onClick={() => handleCellTap(side, rowIdx, colIdx)}
                                  className={`w-full h-full min-h-[30px] rounded font-mono text-sm font-bold transition-colors tabular-nums flex items-center justify-center ${cellStyle} ${
                                    isLiveScoringLocked
                                      ? 'opacity-55 cursor-not-allowed'
                                      : 'active:scale-95 cursor-pointer'
                                  } ${
                                    isFocusedCell && !isLiveScoringLocked ? 'ring-2 ring-[#1E2F45]' : ''
                                  }`}
                                >
                                  {isMade ? '1' : '0'}
                                </button>
                              </td>
                            );
                          })}

                          <td className="border border-[#E5E2D9] border-l-2 border-l-[#95A7BA] text-center font-mono text-xs font-semibold text-[#4B5868] tabular-nums bg-[#FAF9F5]">
                            {stats.attempts}
                          </td>
                          <td className="border border-[#E5E2D9] text-center font-mono text-xs font-semibold text-[#2E624A] tabular-nums bg-[#FAF9F5]">
                            {stats.shotsMade}
                          </td>
                          <td className="border border-[#E5E2D9] text-center font-mono text-xs font-bold text-[#22364D] tabular-nums bg-[#EAF3EE]/70">
                            {stats.points}
                          </td>
                        </tr>
                      );
                    })}

                    <tr className="bg-[#EDF3F9] text-[#22364D] font-mono font-bold text-[11px] h-7">
                      <td className="border border-[#D5E2F0] px-1.5 text-left font-sans text-[10px] uppercase tracking-wide truncate">
                        {info.team?.shortCode || `T${halfNumber}`} TOTAL
                      </td>
                      {info.totals.columnMade.map((cnt, i) => {
                        const zone = getShotZoneTheme(shotColumns[i].group);
                        return (
                          <td
                            key={i}
                            className={`border border-[#D5E2F0] text-center tabular-nums ${zone.totalCell} ${getZoneDividerClass(i, shotColumns)}`}
                          >
                            {cnt}
                          </td>
                        );
                      })}
                      <td className="border border-[#D5E2F0] border-l-2 border-l-[#95A7BA] text-center tabular-nums">
                        {info.totals.totalAttempts}
                      </td>
                      <td className="border border-[#D5E2F0] text-center tabular-nums">
                        {info.totals.totalMade}
                      </td>
                      <td className="border border-[#22364D] text-center text-xs bg-[#2D4561] text-white tabular-nums">
                        <span
                          key={`lnd-tot-${side}-${scoreFlickerPulse[side]}`}
                          className={scoreFlickerPulse[side] > 0 ? 'animate-score-flicker' : ''}
                        >
                          {info.totals.totalPoints}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Row 3: Micro Footer Legend / Paused Lock Status + Half Complete Alert */}
              <div className="shrink-0 flex items-center justify-between gap-2 px-1 text-[10px] text-[#64707E]">
                <div className="flex items-center gap-1.5 truncate">
                  {isInPostFinishGrace ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#2E624A]">
                      <Unlock className="w-3 h-3 shrink-0" />
                      AUTO-LOCKING IN {graceRemainingSec}s · Adjust final shot now, or tap Lock
                    </span>
                  ) : isLiveScoringLocked ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#7F5E1E]">
                      <Lock className="w-3 h-3 shrink-0" />
                      {isWaitingToStartTimer
                        ? 'TIMER NOT STARTED · Scoring locked — Tap Start Timer above to begin'
                        : isHalfDone
                        ? 'SCORE LOCKED · Tap Edit to modify score, or proceed to next step'
                        : 'PAUSED · Score locked — Tap Play to resume or Edit to adjust'}
                    </span>
                  ) : editScoreWhenPaused ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#7F5E1E]">
                      <Unlock className="w-3 h-3 shrink-0" />
                      EDIT MODE · Tap cells to adjust score, then tap Lock
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#1D4B7A]">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#2563A6] inline-block" />
                        FT 1p
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#1B5A3C]">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#2D7A56] inline-block" />
                        1P 1p
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#944216]">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#C96A3B] inline-block" />
                        2P 2p
                      </span>
                      {!isKids && (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#4C3288]">
                          <span className="w-2.5 h-2.5 rounded-xs bg-[#6847B2] inline-block" />
                          3P 3p
                        </span>
                      )}
                      <span>· Light = 0 (Miss) · Solid = 1 (Made)</span>
                    </span>
                  )}
                </div>
                <div className="font-mono font-semibold text-[#4B5868] shrink-0 tabular-nums">
                  {isHalfDone ? (
                    <span className="text-[#2E624A] font-bold">
                      {halfNumber === 1 ? 'HALF 1 DONE — TAP 2ND HALF →' : 'HALF 2 DONE — TAP FINISH →'}
                    </span>
                  ) : (
                    <span>
                      {info.team?.name}: {info.totals.totalMade}/50 made · {info.totals.totalPoints} pts
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Compact Score-Lock / 5-Second Grace Status Strip (Normal View) */}
        {!match.timerRunning && !landscapeMode && (
          <div
            className={`no-print px-3 py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs ${
              isInPostFinishGrace
                ? 'bg-[#EAF3EE] border-[#CCE0D4] text-[#2E624A]'
                : editScoreWhenPaused
                ? 'bg-[#FCF6E6] border-[#EBDCBA] text-[#7F5E1E]'
                : 'bg-[#F2F0EA] border-[#E5E2D9] text-[#4B5868]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {isInPostFinishGrace || editScoreWhenPaused ? (
                <Unlock
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isInPostFinishGrace ? 'text-[#2E624A]' : 'text-[#7F5E1E]'
                  }`}
                />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[#64707E] shrink-0" />
              )}
              <span className="font-semibold truncate">
                {isWaitingToStartTimer
                  ? 'Timer Not Started · Scoring Locked — Tap Start Timer to begin scoring'
                  : isInPostFinishGrace
                  ? `Half Finished — Auto-locking score in ${graceRemainingSec}s (adjust any final shot now)`
                  : editScoreWhenPaused
                  ? 'Edit Mode Active — Score unlocked for admin changes (tap Lock Score when done)'
                  : isHalfDone
                  ? 'Half Finished · Score Locked — Tap Edit Score to make admin corrections'
                  : 'Match Paused · Score Locked — Resume clock or tap Edit Score to adjust'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {!isWaitingToStartTimer && (
                <button
                  type="button"
                  onClick={handleToggleManualScoreEdit}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                    isInPostFinishGrace || editScoreWhenPaused
                      ? 'bg-[#2D4561] hover:bg-[#22364D] text-white'
                      : 'bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] text-[#2D4561]'
                  }`}
                >
                  {isInPostFinishGrace ? (
                    <>
                      <Lock className="w-3 h-3" />
                      Lock Now ({graceRemainingSec}s)
                    </>
                  ) : editScoreWhenPaused ? (
                    <>
                      <Lock className="w-3 h-3" />
                      Lock Score
                    </>
                  ) : (
                    <>
                      <Pencil className="w-3 h-3" />
                      Edit Score
                    </>
                  )}
                </button>
              )}
              {remainingSec > 0 && (
                <button
                  type="button"
                  onClick={handleStartTimer}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#C96A3B] hover:bg-[#B2592E] text-white text-[11px] font-bold cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  {isWaitingToStartTimer ? 'Start Timer' : 'Resume'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Inline Completion Strip when clock expires or all 50 attempts are recorded */}
        {isHalfDone && (
          <div className="no-print px-3 py-2 bg-[#EAF3EE] border border-[#CCE0D4] text-[#2E624A] rounded-lg flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="truncate">
              {halfNumber === 1
                ? `1st Half Done · ${firstInfo.team?.name}: ${firstInfo.totals.totalPoints} pts (${firstInfo.totals.totalAttempts}/50)`
                : `2nd Half Done · Final: ${firstInfo.team?.shortCode} ${firstInfo.totalScore} - ${secondInfo.totalScore} ${secondInfo.team?.shortCode}`}
            </span>
            <button
              type="button"
              onClick={halfNumber === 1 ? handleStartHalf2Scoring : handleEndHalf2AndShowResult}
              disabled={busyAction}
              className="px-3 py-1 bg-[#3B7A5E] hover:bg-[#2F664D] text-white font-bold rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              {halfNumber === 1 ? `Start ${secondInfo.team?.shortCode || '2nd Half'} →` : 'Declare Winner →'}
            </button>
          </div>
        )}

        {actionError && (
          <div className="no-print px-3 py-1.5 bg-[#FAEDEE] border border-[#EACCD0] rounded-lg text-xs font-medium text-[#8E3C45]">
            {actionError}
          </div>
        )}

        {/* ==================== MOBILE PORTRAIT ACTIVE SHOOTER PAD (< 640px & pad mode) ==================== */}
        <div className={portraitViewMode === 'pad' ? 'sm:hidden space-y-2' : 'hidden'}>
          {/* Team Shooting Summary + 1-Tap Full-Screen Landscape Grid Launcher */}
          <div className="bg-white border border-[#E5E2D9] rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="font-display text-base font-bold text-[#22364D] uppercase">
                {info.team?.name || 'Shooting Team'}
              </span>
              <span className="ml-2 font-mono text-[#64707E] tabular-nums">
                {info.totals.totalMade}/50 made
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono font-bold text-[#22364D] tabular-nums">
                <span
                  key={`pad-tot-${side}-${scoreFlickerPulse[side]}`}
                  className={scoreFlickerPulse[side] > 0 ? 'animate-score-flicker-light' : ''}
                >
                  {info.totals.totalPoints} pts
                </span>
                {halfNumber === 2 && (
                  <span className="ml-1 text-[11px] text-[#A85932]">
                    ({targetDiff < 0 ? `+${Math.abs(targetDiff)}` : targetDiff === 0 ? 'TIE' : `-${targetDiff}`})
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => void handleEnterLandscapeMode()}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#2D4561] hover:bg-[#22364D] text-white text-[11px] font-bold rounded-md cursor-pointer"
              >
                <RotateCw className="w-3 h-3 text-[#F6C8A8]" />
                Landscape Grid
              </button>
            </div>
          </div>

          {/* 5-Player Quick Tabs */}
          <div className="grid grid-cols-5 gap-1">
            {info.rows.map((r, rIdx) => {
              const rStats = computeRowStats(r, shotColumns);
              const selected = focusCell.rowIdx === rIdx;
              return (
                <button
                  key={r.order}
                  type="button"
                  onClick={() => {
                    setFocusCell({ rowIdx: rIdx, colIdx: 0 });
                  }}
                  className={`py-1.5 px-1 rounded-lg border text-center transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#2D4561] text-white border-[#2D4561]'
                      : rStats.shotsMade > 0
                      ? 'bg-[#EAF3EE] text-[#2E624A] border-[#CCE0D4]'
                      : 'bg-white text-[#4B5868] border-[#E5E2D9]'
                  }`}
                >
                  <div className="text-[11px] font-bold truncate">
                    P{r.order} {r.shooterName ? r.shooterName.split(' ')[0].slice(0, 5) : ''}
                  </div>
                  <div className={`text-[10px] font-mono tabular-nums ${selected ? 'text-[#F6C8A8]' : 'text-[#64707E]'}`}>
                    {rStats.shotsMade}/10 · {rStats.points}p
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Shooter Info + 10-Shot Direct Tap Pad */}
          <div className="bg-white border border-[#E5E2D9] rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 border-b border-[#ECEAE2] pb-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#22364D] truncate">
                  P{activeRow.order}: {activeRow.shooterName || `Player ${activeRow.order}`}
                </div>
                {activeRow.feederName && (
                  <div className="text-[11px] text-[#64707E] truncate">
                    Feeder: {activeRow.feederName}
                  </div>
                )}
              </div>
              <div className="text-right font-mono text-xs tabular-nums shrink-0">
                <div className="font-bold text-[#22364D] text-sm">
                  {computeRowStats(activeRow, shotColumns).points} pts
                </div>
                <div className="text-[11px] text-[#64707E]">
                  {computeRowStats(activeRow, shotColumns).shotsMade}/10 made
                </div>
              </div>
            </div>

            {/* 2-Row × 5-Column Large Shot Touch Grid */}
            <div className="grid grid-cols-5 gap-1.5">
              {shotColumns.map((col) => {
                const zone = getShotZoneTheme(col.group);
                const mark = activeRow.shots[col.index];
                const isMade = mark === 1;
                const isFocused = focusCell.colIdx === col.index;
                const fillClass = isMade ? zone.madeBtn : zone.missBtn;

                return (
                  <button
                    key={col.index}
                    type="button"
                    disabled={isLiveScoringLocked}
                    onClick={() => handleCellTap(side, focusCell.rowIdx, col.index)}
                    className={`rounded-lg border-t-4 py-2 px-1 flex flex-col items-center justify-center min-h-[60px] transition-transform ${fillClass} ${zone.padAccent} ${
                      isLiveScoringLocked
                        ? 'opacity-55 cursor-not-allowed'
                        : 'active:scale-95 cursor-pointer'
                    } ${
                      isFocused && !isLiveScoringLocked ? 'ring-2 ring-[#1E2F45] ring-offset-1' : ''
                    }`}
                  >
                    <span className={`text-[10px] font-bold leading-none ${isMade ? zone.padMadeMeta : zone.padMissMeta}`}>
                      {col.label}
                    </span>
                    <span className="font-mono text-lg font-extrabold leading-tight my-0.5 tabular-nums">
                      {isMade ? '1' : '0'}
                    </span>
                    <span className={`text-[9px] font-mono font-semibold leading-none ${isMade ? zone.padMadeMeta : zone.padMissMeta}`}>
                      +{col.points}p
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Direct 1-Tap Made / Miss / Undo Controls for Focused Shot */}
            <div className="grid grid-cols-12 gap-1.5 pt-1">
              <button
                type="button"
                disabled={isLiveScoringLocked}
                onClick={() => handleMarkShotValue(side, focusCell.rowIdx, focusCell.colIdx, 1, true)}
                className="col-span-5 inline-flex items-center justify-center gap-1.5 py-3 px-2 bg-[#3B7A5E] hover:bg-[#2F664D] active:scale-[0.98] text-white text-xs font-bold rounded-lg cursor-pointer min-h-[46px] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Check className="w-4 h-4" />
                MADE (+{activeCol.points}) · {activeCol.label}
              </button>
              <button
                type="button"
                disabled={isLiveScoringLocked}
                onClick={() => handleMarkShotValue(side, focusCell.rowIdx, focusCell.colIdx, 0, true)}
                className="col-span-5 inline-flex items-center justify-center gap-1.5 py-3 px-2 bg-[#B4535C] hover:bg-[#9C444C] active:scale-[0.98] text-white text-xs font-bold rounded-lg cursor-pointer min-h-[46px] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <X className="w-4 h-4" />
                MISS (0) · Next
              </button>
              <button
                type="button"
                disabled={isLiveScoringLocked}
                onClick={handleUndoLast}
                aria-label="Undo shot"
                className="col-span-2 inline-flex items-center justify-center py-3 bg-[#F2F0EA] hover:bg-[#E7E4DC] text-[#2D4561] rounded-lg cursor-pointer min-h-[46px] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Undo2 className="w-4 h-4" />
              </button>
            </div>

            <div className="text-[11px] text-[#64707E] text-center">
              {isWaitingToStartTimer
                ? 'Timer not started — Tap Start Timer above to unlock scoring.'
                : isInPostFinishGrace
                ? `Auto-locking score in ${graceRemainingSec}s — adjust any final shot now, or tap Lock Score.`
                : isLiveScoringLocked
                ? 'Score locked — Tap Edit Score above to modify shots.'
                : 'Default: Miss (0) · 1st tap on any shot = Made (1) · 2nd tap = Miss (0)'}
            </div>
          </div>
        </div>

        {/* ==================== MOBILE LANDSCAPE & DESKTOP SINGLE-SCREEN 5-PLAYER MATRIX ==================== */}
        <div className={portraitViewMode === 'grid' ? 'block' : 'hidden sm:block'}>
          <div className="bg-white border border-[#E5E2D9] rounded-lg overflow-hidden shadow-xs">
            {/* Compact Pairing Warning Strip if any */}
            {sideWarnings.length > 0 && (
              <div className="px-2.5 py-1 bg-[#FCF6E6] border-b border-[#EBDCBA] flex items-center gap-1.5 text-[11px] text-[#7F5E1E] truncate">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{sideWarnings[0].message}</span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table
                className={`w-full border-collapse table-fixed ${
                  isSplitPane ? 'min-w-[540px]' : 'min-w-[600px]'
                }`}
              >
                <thead>
                  <tr className="text-[10px] sm:text-[11px] font-bold leading-tight">
                    <th
                      rowSpan={2}
                      className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] py-1 px-1.5 sm:px-2 text-left w-[108px] sm:w-[126px] md:w-[155px]"
                    >
                      <div className="truncate uppercase">
                        {info.team?.shortCode || `T${halfNumber}`} Shooters
                      </div>
                    </th>
                    {showFeedersLive && (
                      <th
                        rowSpan={2}
                        className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] py-1 px-1.5 text-left w-[98px] md:w-[125px]"
                      >
                        Feeder
                      </th>
                    )}
                    <th
                      colSpan={2}
                      className={`${SHOT_ZONE_THEMES.ft.groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                    >
                      FT (1p)
                    </th>
                    <th
                      colSpan={3}
                      className={`${SHOT_ZONE_THEMES['1p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                    >
                      1P Key (1p)
                    </th>
                    {isKids ? (
                      <th
                        colSpan={5}
                        className={`${SHOT_ZONE_THEMES['2p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                      >
                        2P Mid (2p) · 5 Shots
                      </th>
                    ) : (
                      <>
                        <th
                          colSpan={3}
                          className={`${SHOT_ZONE_THEMES['2p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                        >
                          2P Mid (2p)
                        </th>
                        <th
                          colSpan={2}
                          className={`${SHOT_ZONE_THEMES['3p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-0.5 text-center`}
                        >
                          3P Arc (3p)
                        </th>
                      </>
                    )}
                    <th
                      rowSpan={2}
                      className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-1 text-center w-8 sm:w-10"
                    >
                      Att
                    </th>
                    <th rowSpan={2} className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] py-1 text-center w-8 sm:w-10">
                      Md
                    </th>
                    <th rowSpan={2} className="bg-[#DCE8F4] text-[#22364D] border border-[#DCE3EB] py-1 text-center w-9 sm:w-12">
                      Pts
                    </th>
                  </tr>
                  <tr className="font-bold text-[10px] sm:text-[11px] leading-tight">
                    {shotColumns.map((col, colIdx) => {
                      const zone = getShotZoneTheme(col.group);
                      return (
                        <th
                          key={col.index}
                          className={`border border-[#D8DFE8] py-0.5 text-center ${zone.subHeader} ${getZoneDividerClass(colIdx, shotColumns)}`}
                        >
                          {col.label}
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody>
                  {info.rows.map((row, rowIdx) => {
                    const stats = computeRowStats(row, shotColumns);
                    const isFocusedRow = focusCell.rowIdx === rowIdx;
                    return (
                      <tr
                        key={row.order}
                        className={isFocusedRow ? 'bg-[#FBF1E8]/35' : 'bg-white'}
                      >
                        <td className="border border-[#E5E2D9] px-1.5 sm:px-2 py-0.5 bg-[#FAF9F5]">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="font-mono text-[10px] font-bold text-[#64707E] shrink-0">
                              P{row.order}
                            </span>
                            <span className="text-[11px] sm:text-xs font-semibold text-[#26303D] truncate">
                              {shortPlayerLabel(row.shooterName, row.order)}
                            </span>
                          </div>
                        </td>

                        {showFeedersLive && (
                          <td className="border border-[#E5E2D9] px-1.5 py-0.5 text-[11px] text-[#64707E] truncate">
                            {row.feederName ? shortPlayerLabel(row.feederName, row.order) : '—'}
                          </td>
                        )}

                        {row.shots.map((mark, colIdx) => {
                          const colMeta = shotColumns[colIdx];
                          const zone = getShotZoneTheme(colMeta.group);
                          const isFocusedCell =
                            focusCell.rowIdx === rowIdx && focusCell.colIdx === colIdx;
                          const isMade = mark === 1;
                          const cellStyle = isMade
                            ? `${zone.madeBtn} font-bold shadow-xs`
                            : `${zone.missBtn} font-semibold`;
                          return (
                            <td
                              key={colIdx}
                              className={`border border-[#DFE4EC] p-0.5 text-center ${zone.cellBg} ${getZoneDividerClass(colIdx, shotColumns)}`}
                            >
                              <button
                                type="button"
                                disabled={isLiveScoringLocked}
                                onClick={() => handleCellTap(side, rowIdx, colIdx)}
                                title={
                                  isLiveScoringLocked
                                    ? 'Score locked — tap Edit Score to modify'
                                    : `${colMeta.label} (${colMeta.points} pt): Default = Miss (0), 1st tap = Made (1), 2nd tap = Miss (0)`
                                }
                                className={`w-full h-[36px] lg:h-[42px] rounded font-mono text-sm sm:text-base transition-colors tabular-nums flex items-center justify-center select-none ${cellStyle} ${
                                  isLiveScoringLocked
                                    ? 'opacity-55 cursor-not-allowed'
                                    : 'active:scale-95 cursor-pointer'
                                } ${
                                  isFocusedCell && !isLiveScoringLocked ? 'ring-2 ring-[#1E2F45]' : ''
                                }`}
                              >
                                {isMade ? '1' : '0'}
                              </button>
                            </td>
                          );
                        })}

                        <td className="border border-[#E5E2D9] border-l-2 border-l-[#95A7BA] text-center font-mono text-xs font-semibold text-[#4B5868] tabular-nums bg-[#FAF9F5]">
                          {stats.attempts}
                        </td>
                        <td className="border border-[#E5E2D9] text-center font-mono text-xs font-semibold text-[#2E624A] tabular-nums bg-[#FAF9F5]">
                          {stats.shotsMade}
                        </td>
                        <td className="border border-[#E5E2D9] text-center font-mono text-xs sm:text-sm font-bold text-[#22364D] tabular-nums bg-[#EAF3EE]/70">
                          {stats.points}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Compact Team Totals Footer */}
                  <tr className="bg-[#EDF3F9] text-[#22364D] font-mono font-bold text-xs">
                    <td
                      colSpan={showFeedersLive ? 2 : 1}
                      className="border border-[#D5E2F0] py-1.5 px-2 text-left font-sans text-[11px] uppercase tracking-wide truncate"
                    >
                      {info.team?.shortCode || `T${halfNumber}`} TOTALS
                    </td>
                    {info.totals.columnMade.map((cnt, i) => {
                      const zone = getShotZoneTheme(shotColumns[i].group);
                      return (
                        <td
                          key={i}
                          className={`border border-[#D5E2F0] py-1.5 text-center tabular-nums ${zone.totalCell} ${getZoneDividerClass(i, shotColumns)}`}
                        >
                          {cnt}
                        </td>
                      );
                    })}
                    <td className="border border-[#D5E2F0] border-l-2 border-l-[#95A7BA] py-1.5 text-center tabular-nums">
                      {info.totals.totalAttempts}
                    </td>
                    <td className="border border-[#D5E2F0] py-1.5 text-center tabular-nums">
                      {info.totals.totalMade}
                    </td>
                    <td className="border border-[#22364D] py-1.5 text-center text-sm bg-[#2D4561] text-white tabular-nums">
                      <span
                        key={`grid-tot-${side}-${scoreFlickerPulse[side]}`}
                        className={scoreFlickerPulse[side] > 0 ? 'animate-score-flicker' : ''}
                      >
                        {info.totals.totalPoints}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Ultra-Compact Legend + Keyboard Hints + Quick Undo Footer Strip */}
          <div className="no-print mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#64707E]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 font-semibold text-[#1D4B7A]">
                <span className="inline-block w-3.5 h-3.5 rounded bg-[#2563A6]" />
                FT (1p)
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#1B5A3C]">
                <span className="inline-block w-3.5 h-3.5 rounded bg-[#2D7A56]" />
                1P (1p)
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#944216]">
                <span className="inline-block w-3.5 h-3.5 rounded bg-[#C96A3B]" />
                2P (2p)
              </span>
              {!isKids && (
                <span className="inline-flex items-center gap-1 font-semibold text-[#4C3288]">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-[#6847B2]" />
                  3P (3p)
                </span>
              )}
              <span className="text-[#4B5868]">
                · Light 0 = Miss · Solid 1 = Made
              </span>
              <span className="hidden xl:inline text-[#8C96A4] font-mono text-[10px]">
                · Keys: Space (Clock) · 1/0 · Arrows · Z (Undo)
              </span>
              {scoreSaveState !== 'idle' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#2D4561]">
                  · {scoreSaveState === 'saving' ? 'Saving…' : 'Syncing…'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isLiveScoringLocked}
                onClick={handleUndoLast}
                className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] text-[#2D4561] font-semibold rounded cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Undo2 className="w-3 h-3" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => setShowFullSheetInHalf((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] text-[#2D4561] font-semibold rounded cursor-pointer"
              >
                <Eye className="w-3 h-3" />
                {showFullSheetInHalf ? 'Hide Other Team' : 'Both Teams'}
              </button>
              {halfNumber === 2 && (
                <button
                  type="button"
                  onClick={async () => {
                    await flushPendingScoreSave();
                    setStep('half1');
                  }}
                  className="px-2 py-1 bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] text-[#4B5868] font-semibold rounded cursor-pointer"
                >
                  ← H1
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Optional Preview of Other Team's Sheet */}
        {showFullSheetInHalf && (
          <div className="pt-2">
            {renderOfficialTeamTable(
              halfNumber === 1 ? secondSide : firstSide,
              halfNumber === 1 ? '2nd Half' : '1st Half',
              halfNumber === 1 ? 'TEAM 2' : 'TEAM 1'
            )}
          </div>
        )}
      </div>
    );
  };

  // ==================== OFFICIAL PDF SCORESHEET TABLE RENDERER (FOR RESULT, SPECTATORS & PRINT) ====================

  const renderOfficialTeamTable = (
    side: SideKey,
    halfLabel: string,
    teamLabelPrefix: string
  ) => {
    const info = getSideInfo(side);
    const sideWarnings = pairingWarnings.filter((w) => w.teamSide === side);

    return (
      <div className="border border-[#E5E2D9] rounded-lg overflow-hidden bg-white">
        <div className="px-3 sm:px-4 py-2.5 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] flex flex-wrap items-center justify-between gap-2">
          <div className="font-display text-base sm:text-lg font-bold tracking-wide uppercase">
            {teamLabelPrefix}: {info.team?.name || teamLabelPrefix} ({halfLabel} — {Math.round(match.halfDurationSeconds / 60)} Mins)
          </div>
          <div className="text-xs font-mono text-[#4B5868] tabular-nums">
            {info.totals.totalAttempts}/50 Shots · {info.totals.totalMade} Made · {info.totals.totalPoints} Pts
          </div>
        </div>

        {sideWarnings.length > 0 && (
          <div className="px-4 py-2 bg-[#FCF6E6] border-b border-[#EBDCBA] space-y-1">
            {sideWarnings.map((w, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-2 text-xs font-medium ${
                  w.severity === 'error' ? 'text-[#8E3C45]' : 'text-[#7F5E1E]'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{w.message}</span>
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[820px]">
            <thead>
              <tr className="text-[11px] font-semibold">
                <th rowSpan={2} className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] py-2 px-2 text-center w-14">
                  Order
                </th>
                <th rowSpan={2} className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] py-2 px-2.5 text-left min-w-[130px]">
                  Shooter Name
                </th>
                <th rowSpan={2} className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] py-2 px-2.5 text-left min-w-[130px]">
                  Feeder Partner<br />(Under Board)
                </th>
                <th
                  colSpan={2}
                  className={`${SHOT_ZONE_THEMES.ft.groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-1.5 px-2 text-center`}
                >
                  Free Throws (1 Pt)
                </th>
                <th
                  colSpan={3}
                  className={`${SHOT_ZONE_THEMES['1p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-1.5 px-2 text-center`}
                >
                  1-Pointers: Green (1 Pt)
                </th>
                {isKids ? (
                  <th
                    colSpan={5}
                    className={`${SHOT_ZONE_THEMES['2p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-1.5 px-2 text-center`}
                  >
                    2-Pointers: Mid-Range (2 Pts · 5 Shots)
                  </th>
                ) : (
                  <>
                    <th
                      colSpan={3}
                      className={`${SHOT_ZONE_THEMES['2p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-1.5 px-2 text-center`}
                    >
                      2-Pointers: Mid-Range (2 Pts)
                    </th>
                    <th
                      colSpan={2}
                      className={`${SHOT_ZONE_THEMES['3p'].groupHeader} border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-1.5 px-2 text-center`}
                    >
                      3-Pointers: Arc (3 Pts)
                    </th>
                  </>
                )}
                <th
                  rowSpan={2}
                  className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] border-l-2 border-l-[#95A7BA] py-2 px-2 text-center w-14"
                >
                  Att
                </th>
                <th rowSpan={2} className="bg-[#EDF3F9] text-[#22364D] border border-[#DCE3EB] py-2 px-2 text-center w-14">
                  Made
                </th>
                <th rowSpan={2} className="bg-[#DCE8F4] text-[#22364D] border border-[#DCE3EB] py-2 px-2 text-center w-14">
                  Pts
                </th>
              </tr>
              <tr className="font-semibold text-[11px]">
                {shotColumns.map((col, colIdx) => {
                  const zone = getShotZoneTheme(col.group);
                  return (
                    <th
                      key={col.index}
                      className={`border border-[#D8DFE8] py-1.5 px-1 text-center w-10 whitespace-nowrap ${zone.subHeader} ${getZoneDividerClass(colIdx, shotColumns)}`}
                    >
                      {col.label}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {info.rows.map((row, rowIdx) => {
                const stats = computeRowStats(row, shotColumns);
                return (
                  <tr key={row.order} className="hover:bg-[#FAF9F5]/80">
                    <td className="border border-[#E5E2D9] py-2 px-2 text-center font-semibold text-[#4B5868] bg-[#FAF9F5] whitespace-nowrap">
                      P{row.order}
                    </td>

                    <td className="border border-[#E5E2D9] p-1.5">
                      {isAdmin ? (
                        <select
                          aria-label={`${side} Player ${row.order} Shooter`}
                          value={row.shooterId}
                          onChange={(e) => handleSelectPlayer(side, rowIdx, 'shooter', e.target.value)}
                          className="w-full px-2 py-1.5 text-xs bg-white border border-[#E5E2D9] rounded focus:outline-none focus:border-[#2D4561]"
                        >
                          <option value="">Select shooter...</option>
                          {info.roster.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}{p.jerseyNumber ? ` (#${p.jerseyNumber})` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="px-1.5 font-medium text-[#26303D]">
                          {row.shooterName || '—'}
                        </span>
                      )}
                    </td>

                    <td className="border border-[#E5E2D9] p-1.5">
                      {isAdmin ? (
                        <select
                          aria-label={`${side} Player ${row.order} Feeder Partner`}
                          value={row.feederId}
                          onChange={(e) => handleSelectPlayer(side, rowIdx, 'feeder', e.target.value)}
                          className="w-full px-2 py-1.5 text-xs bg-white border border-[#E5E2D9] rounded focus:outline-none focus:border-[#2D4561]"
                        >
                          <option value="">Select feeder...</option>
                          {info.roster.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}{p.jerseyNumber ? ` (#${p.jerseyNumber})` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="px-1.5 text-[#4B5868]">
                          {row.feederName || '—'}
                        </span>
                      )}
                    </td>

                    {row.shots.map((mark, colIdx) => {
                      const colMeta = shotColumns[colIdx];
                      const zone = getShotZoneTheme(colMeta.group);
                      const isMade = mark === 1;
                      const cellStyle = isMade
                        ? `${zone.madeBtn} font-bold`
                        : `${zone.missBtn} font-semibold`;
                      return (
                        <td
                          key={colIdx}
                          className={`border border-[#DFE4EC] p-0.5 text-center ${zone.cellBg} ${getZoneDividerClass(colIdx, shotColumns)}`}
                        >
                          {isAdmin ? (
                            <button
                              type="button"
                              disabled={isLiveScoringLocked}
                              onClick={() => handleCellTap(side, rowIdx, colIdx)}
                              title={
                                isLiveScoringLocked
                                  ? 'Score locked — tap Edit Score to modify'
                                  : `${colMeta.label} (${colMeta.points} pt): Default = Miss (0), 1st tap = Made (1), 2nd tap = Miss (0)`
                              }
                              className={`w-full min-h-[36px] min-w-[34px] rounded font-mono text-sm transition-colors tabular-nums flex items-center justify-center ${cellStyle} ${
                                isLiveScoringLocked ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                              }`}
                            >
                              {isMade ? '1' : '0'}
                            </button>
                          ) : (
                            <div
                              className={`w-full min-h-[34px] rounded font-mono text-sm tabular-nums flex items-center justify-center ${
                                isMade ? zone.spectatorMade : zone.spectatorMiss
                              }`}
                            >
                              {isMade ? '1' : '0'}
                            </div>
                          )}
                        </td>
                      );
                    })}

                    <td className="border border-[#E5E2D9] border-l-2 border-l-[#95A7BA] py-2 px-2 text-center font-mono font-semibold text-[#4B5868] tabular-nums bg-[#FAF9F5]">
                      {stats.attempts}
                    </td>
                    <td className="border border-[#E5E2D9] py-2 px-2 text-center font-mono font-semibold text-[#2E624A] tabular-nums bg-[#FAF9F5]">
                      {stats.shotsMade}
                    </td>
                    <td className="border border-[#E5E2D9] py-2 px-2 text-center font-mono font-bold text-sm text-[#22364D] tabular-nums bg-[#EAF3EE]/70">
                      {stats.points}
                    </td>
                  </tr>
                );
              })}

              <tr className="bg-[#EDF3F9] text-[#22364D] font-mono font-bold">
                <td colSpan={3} className="border border-[#D5E2F0] py-2 px-3 text-right font-sans text-xs tracking-wide uppercase">
                  {teamLabelPrefix} TOTALS
                </td>
                {info.totals.columnMade.map((cnt, i) => {
                  const zone = getShotZoneTheme(shotColumns[i].group);
                  return (
                    <td
                      key={i}
                      className={`border border-[#D5E2F0] py-2 px-1 text-center tabular-nums ${zone.totalCell} ${getZoneDividerClass(i, shotColumns)}`}
                    >
                      {cnt}
                    </td>
                  );
                })}
                <td className="border border-[#D5E2F0] border-l-2 border-l-[#95A7BA] py-2 px-2 text-center tabular-nums">
                  {info.totals.totalAttempts}
                </td>
                <td className="border border-[#D5E2F0] py-2 px-2 text-center tabular-nums">
                  {info.totals.totalMade}
                </td>
                <td className="border border-[#22364D] py-2 px-2 text-center text-sm bg-[#2D4561] text-white tabular-nums">
                  {info.totals.totalPoints}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // ==================== OFFICIAL METADATA & RULES FOOTER BLOCKS ====================

  const renderOfficialHeaderAndMeta = () => (
    <>
      <div className="text-center border-b border-[#E5E2D9] pb-3 sm:pb-4">
        <div className="bg-[#EDF3F9] text-[#22364D] border border-[#D5E2F0] py-2 px-3 sm:px-4 rounded-t-lg font-display text-lg sm:text-2xl font-bold tracking-wide uppercase">
          {tournament?.name || '7 PD CARNIVAL 2026 — BASKETBALL SHOOTING CHALLENGE'}
        </div>
        <div className="bg-[#FAF9F5] text-[#4B5868] py-1.5 px-3 sm:px-4 rounded-b-lg text-[11px] sm:text-xs font-bold tracking-wider uppercase border-x border-b border-[#E5E2D9]">
          OFFICIAL REFEREE & SCORING JUDGE MATCH SCORESHEET
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 text-xs">
        <div className="border border-[#E5E2D9] rounded-lg p-2.5 sm:p-3 bg-[#FAF9F5]">
          <div className="text-[#64707E] font-semibold mb-0.5">Match & Group</div>
          <div className="font-mono font-bold text-[#22364D]">
            {match.matchNo}{group ? ` · ${group.name}` : ''}
          </div>
        </div>
        <div className="border border-[#E5E2D9] rounded-lg p-2.5 sm:p-3 bg-[#FAF9F5]">
          <div className="text-[#64707E] font-semibold mb-0.5">Date & Time</div>
          <div className="font-semibold text-[#26303D] truncate">{match.scheduledAt}</div>
        </div>
        <div className="border border-[#E5E2D9] rounded-lg p-2.5 sm:p-3 bg-[#FAF9F5]">
          <div className="text-[#64707E] font-semibold mb-0.5">Court / Ring</div>
          <div className="font-semibold text-[#26303D] truncate">{match.court}</div>
        </div>
        <div className="border border-[#E5E2D9] rounded-lg p-2.5 sm:p-3 bg-[#FAF9F5]">
          <div className="text-[#64707E] font-semibold mb-0.5">Toss & Order</div>
          <div className="font-semibold text-[#26303D] truncate">
            {match.tossWinner
              ? `1st: ${firstInfo.team?.shortCode || firstInfo.team?.name}`
              : 'Pending Toss'}
          </div>
        </div>
      </div>
    </>
  );

  const renderOfficialRulesFooter = () => (
    <div className="border border-[#E5E2D9] rounded-lg overflow-hidden text-xs">
      <div className="px-4 py-2 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] font-semibold uppercase tracking-wider">
        OFFICIAL RULES & INSTRUCTIONS FOR REFEREE & SCORING JUDGE
      </div>
      <ol className="divide-y divide-[#ECEAE2] bg-white text-[#4B5868]">
        <li className="px-4 py-2">1. <strong>Tournament Format:</strong> Planned in Swiss format with 3 rounds of fixtures in each event (Men&apos;s, Women&apos;s &amp; Kid&apos;s).</li>
        <li className="px-4 py-2">2. <strong>Timing &amp; Full Quota:</strong> 5 minutes running clock per half (10 mins total). Both teams must complete their 50-shot or 5-minute quota (whichever finishes first); this may not be required in knockout rounds at later stages.</li>
        <li className="px-4 py-2">3. <strong>Feeding &amp; Rebounds:</strong> Feeder stands at a fixed out-of-bounds spot under the board and cannot step inside. Shooter retrieves their own rebound and passes out-of-bounds to the feeder before the next shot.</li>
        <li className="px-4 py-2">4. <strong>Dribble &amp; Unique Positions:</strong> Double dribble results in a failed attempt (0). No two shots from the same spot, EXCEPT for the two Free Throws.</li>
        <li className="px-4 py-2">5. <strong>Pairings Constraint:</strong> A player can pair with a teammate only ONCE per event; no feeder can pass to 2+ players in the same match.</li>
        <li className="px-4 py-2">6. <strong>Scoring Marks:</strong> All attempts default to 0 (Missed); 1st tap marks 1 (Made). {isKids ? 'Kid\'s Event: No 3-pointers — 2 additional 2-pointers instead (FT=1pt ×2, 1P=1pt ×3, 2P=2pts ×5; max 15 pts/player).' : 'Men\'s/Women\'s: FT=1pt (×2), 1P=1pt (×3), 2P=2pts (×3), 3P=3pts (×2). For Kid\'s: no 3-pointers (2 additional 2-pointers instead).'}</li>
        <li className="px-4 py-2">7. <strong>Tie-Breaker:</strong> In case of a tie, each of the 5 players takes 1 extra shot. Highest combined points wins.</li>
        <li className="px-4 py-2">8. <strong>Match Officials:</strong> Everyone must follow the instructions provided by the match officials at all times.</li>
      </ol>
    </div>
  );

  const workflowSteps: Array<{ id: WorkflowStep; num: number; label: string }> = [
    { id: 'toss', num: 1, label: 'Toss' },
    { id: 'players', num: 2, label: 'Players' },
    { id: 'half1', num: 3, label: `H1 (${firstInfo.team?.shortCode || 'T1'})` },
    { id: 'half2', num: 4, label: `H2 (${secondInfo.team?.shortCode || 'T2'})` },
    { id: 'result', num: 5, label: 'Result' },
  ];

  // ==================== RENDER ====================

  // Dedicated Single-Screen Mode during Admin Live Scoring (Half 1 & Half 2)
  if (isImmersiveLiveScoring) {
    return (
      <div>
        {step === 'half1'
          ? renderSingleScreenLiveScorer(firstSide, 1)
          : renderSingleScreenLiveScorer(secondSide, 2)}
      </div>
    );
  }

  liveKeyHandlersRef.current.active = false;

  const firstAssignedCount = firstInfo.rows.filter((r) => Boolean(r.shooterId)).length;
  const secondAssignedCount = secondInfo.rows.filter((r) => Boolean(r.shooterId)).length;
  const incompleteLineup = firstAssignedCount < 5 || secondAssignedCount < 5;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Bar: Back + Direct Match Selector + Sound/Print */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64707E] hover:text-[#22364D] cursor-pointer shrink-0 py-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            Fixtures
          </button>

          {allMatches.length > 1 && (
            <select
              aria-label="Switch match"
              value={match.id}
              onChange={(e) => onSelectMatch(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold text-[#26303D] bg-white border border-[#E5E2D9] rounded-lg max-w-full sm:max-w-xs truncate"
            >
              {allMatches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.matchNo}: {teamById.get(m.team1Id)?.shortCode || 'T1'} vs {teamById.get(m.team2Id)?.shortCode || 'T2'} ({m.status.toUpperCase()})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenBigScreen && (
            <button
              type="button"
              onClick={() => onOpenBigScreen(match.id)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold bg-[#2D4561] hover:bg-[#22364D] text-white rounded-lg cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5 text-[#F6C8A8]" />
              <span className="hidden sm:inline">Big Screen</span>
            </button>
          )}
          {isAdmin && onOpenStreamOverlay && (
            <button
              type="button"
              onClick={() => onOpenStreamOverlay(match.id)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] text-[#2D4561] rounded-lg cursor-pointer"
              title="Admin Only: Get YouTube / PRISM Live Stream Overlay Link"
            >
              <Tv className="w-3.5 h-3.5 text-[#C96A3B]" />
              <span className="hidden sm:inline">Stream Overlay</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E2D9] rounded-lg text-[#4B5868] hover:bg-[#FAF9F5] cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>
          {isAdmin && match.status !== 'scheduled' && (
            <button
              type="button"
              onClick={() => setShowResetConfirm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold bg-[#FCF6E6] border border-[#EBDCBA] rounded-lg text-[#7F5E1E] hover:bg-[#F5E9C8] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Match</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadMatchReport}
            title="Download print-ready PDF match report"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              reportDownloaded
                ? 'bg-[#3B7A5E] text-white border border-[#3B7A5E]'
                : 'bg-[#2D4561] hover:bg-[#22364D] text-white border border-[#2D4561]'
            }`}
          >
            {reportDownloaded ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Report Downloaded</span>
              </>
            ) : (
              <>
                <FileDown className="w-3.5 h-3.5 text-[#F6C8A8]" />
                <span className="hidden sm:inline">Download Match Report</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleExportMatchCsv}
            title="Download full match statistics as CSV"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold bg-white border border-[#E5E2D9] rounded-lg text-[#2D4561] hover:bg-[#FAF9F5] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#C96A3B]" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold bg-white border border-[#E5E2D9] rounded-lg text-[#2D4561] hover:bg-[#FAF9F5] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Print Sheet</span>
          </button>
        </div>
      </div>

      {/* Inline Match Reset / Restart Confirmation Strip */}
      {isAdmin && showResetConfirm && (
        <div className="no-print bg-[#FCF6E6] border border-[#EBDCBA] rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-[#5C4415]">
            <strong>Reset / Restart {match.matchNo}?</strong> This clears all recorded shots, tie-breaker points, signatures, and resets the clock to{' '}
            <span className="font-mono font-bold">{formatClock(match.halfDurationSeconds)}</span>.
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleRestartMatch(true)}
              className="px-3 py-2 bg-[#B88635] hover:bg-[#9F722B] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
            >
              Reset Scores (Keep Lineups)
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleRestartMatch(false)}
              className="px-3 py-2 bg-[#B4535C] hover:bg-[#9C444C] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
            >
              Full Reset (Clear Lineups)
            </button>
            <button
              type="button"
              onClick={() => setShowResetConfirm(false)}
              className="px-3 py-2 bg-white border border-[#E5E2D9] text-[#4B5868] font-medium rounded-lg hover:bg-[#FAF9F5] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Admin Guided Match Workflow Stepper (Horizontal scrollable on narrow mobile) */}
      {isAdmin && (
        <div className="no-print bg-white border border-[#E5E2D9] rounded-xl p-1.5 overflow-x-auto no-scrollbar">
          <div className="grid grid-cols-5 gap-1 min-w-[440px]">
            {workflowSteps.map((s) => {
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setActionError('');
                    setActionNotice('');
                    setStep(s.id);
                  }}
                  className={`px-2 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer min-h-[38px] ${
                    active
                      ? 'bg-[#2D4561] text-white'
                      : 'text-[#64707E] hover:bg-[#FAF9F5] hover:text-[#22364D]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-mono font-bold flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#C96A3B] text-white' : 'bg-[#EDF3F9] text-[#2D4561]'
                    }`}
                  >
                    {s.num}
                  </span>
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Alerts */}
      {actionNotice && (
        <div className="no-print px-4 py-2.5 bg-[#EAF3EE] border border-[#CCE0D4] rounded-lg text-xs font-medium text-[#2E624A]">
          {actionNotice}
        </div>
      )}
      {actionError && (
        <div className="no-print px-4 py-2.5 bg-[#FAEDEE] border border-[#EACCD0] rounded-lg text-xs font-medium text-[#8E3C45]">
          {actionError}
        </div>
      )}

      {/* SPECTATOR OR RESULT SCOREBOARD BEZEL (Soft Pastel Powder-Blue Card with High-Contrast Clock) */}
      {(!isAdmin || step === 'result') && (
        <section className="no-print bg-[#EDF3F9] text-[#22364D] rounded-xl border border-[#D5E2F0] p-4 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-center">
            <div className="lg:col-span-8 flex items-center justify-between gap-2 sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-[#64707E]">1st Half</div>
                <div className="font-display text-xl sm:text-2xl font-bold truncate text-[#22364D]">
                  {firstInfo.team?.name || 'Team 1'}
                </div>
                <div className="text-[11px] font-mono text-[#64707E] tabular-nums">
                  {firstInfo.totals.totalAttempts}/50 shots
                  {firstInfo.extraScore > 0 ? ` · TB +${firstInfo.extraScore}` : ''}
                </div>
              </div>

              <div className="text-center px-2 shrink-0">
                <div className="font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-[#22364D]">
                  <span
                    key={`top-f-${firstScorePulse}`}
                    className={firstScorePulse > 0 ? 'animate-score-flicker-light' : ''}
                  >
                    {firstInfo.totalScore}
                  </span>
                  <span className="text-[#9AA5B2] mx-1">:</span>
                  <span
                    key={`top-s-${secondScorePulse}`}
                    className={secondScorePulse > 0 ? 'animate-score-flicker-light' : ''}
                  >
                    {secondInfo.totalScore}
                  </span>
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider mt-0.5 text-[#A85932]">
                  {match.status === 'completed'
                    ? 'Final Result'
                    : match.status === 'tiebreak'
                    ? 'Tie-Breaker'
                    : match.status === 'live'
                    ? `Half ${match.activeHalf} Live`
                    : 'Scheduled'}
                </div>
              </div>

              <div className="min-w-0 flex-1 text-right">
                <div className="text-[11px] text-[#64707E]">2nd Half</div>
                <div className="font-display text-xl sm:text-2xl font-bold truncate text-[#22364D]">
                  {secondInfo.team?.name || 'Team 2'}
                </div>
                <div className="text-[11px] font-mono text-[#64707E] tabular-nums">
                  {secondInfo.totals.totalAttempts}/50 shots
                  {secondInfo.extraScore > 0 ? ` · TB +${secondInfo.extraScore}` : ''}
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 flex items-center justify-between lg:justify-end gap-4 border-t lg:border-t-0 lg:border-l border-[#D5E2F0] pt-3 lg:pt-0 lg:pl-6">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#4B5868] font-semibold">
                  Clock · H{match.activeHalf}
                </div>
                <div className="text-[11px] text-[#64707E]">
                  {match.timerRunning ? 'Live Running' : 'Stopped'}
                </div>
              </div>
              <div className="font-mono text-3xl sm:text-4xl font-bold tabular-nums px-4 py-1.5 rounded-lg bg-[#22364D] border border-[#1A2B3E] text-[#F9E7D2]">
                {formatClock(remainingSec)}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ==================== ADMIN STEP 1: TOSS & WHO SHOOTS FIRST ==================== */}
      {isAdmin && step === 'toss' && (
        <div className="no-print bg-white border border-[#E5E2D9] rounded-xl p-4 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECEAE2] pb-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#A85932]">
                Step 1 of 5 · Start Match Setup
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#22364D] mt-1">
                {match.matchNo}: {team1?.name || 'Team 1'} vs {team2?.name || 'Team 2'}
              </h1>
              <p className="text-xs text-[#64707E] mt-0.5">
                {group ? `${group.name} · ` : ''}{match.scheduledAt} · {match.court}
              </p>
            </div>

            <button
              type="button"
              onClick={handleFlipCoin}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#FBF1E8] hover:bg-[#F5E4D4] border border-[#EFD9C4] text-[#A85932] rounded-lg cursor-pointer min-h-[40px]"
            >
              <Coins className="w-4 h-4 text-[#C96A3B]" />
              Flip Coin
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#22364D]">
              1. Who Won the Toss?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([
                { key: 'team1' as const, team: team1 },
                { key: 'team2' as const, team: team2 },
              ]).map((item) => {
                const selected = draftToss === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setDraftToss(item.key);
                      if (!draftFirstShooter) setDraftFirstShooter(item.key);
                    }}
                    className={`p-3.5 sm:p-4 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between gap-2 min-h-[60px] ${
                      selected
                        ? 'border-[#2D4561] bg-[#EDF3F9]'
                        : 'border-[#E5E2D9] hover:border-[#D5E2F0] bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-display text-xl font-bold text-[#22364D] truncate">
                        {item.team?.name || item.key.toUpperCase()}
                      </div>
                      <div className="text-xs text-[#64707E] font-mono">
                        {item.team?.shortCode || ''}
                      </div>
                    </div>
                    {selected && (
                      <span className="px-2.5 py-1 rounded-md bg-[#2D4561] text-white text-xs font-bold shrink-0">
                        Toss Winner
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#22364D]">
              2. Which Team is Shooting First (1st Half)?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([
                { key: 'team1' as const, team: team1 },
                { key: 'team2' as const, team: team2 },
              ]).map((item) => {
                const selected = draftFirstShooter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setDraftFirstShooter(item.key)}
                    className={`p-3.5 sm:p-4 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between gap-2 min-h-[60px] ${
                      selected
                        ? 'border-[#C96A3B] bg-[#FBF1E8]'
                        : 'border-[#E5E2D9] hover:border-[#EFD9C4] bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-display text-xl font-bold text-[#22364D] truncate">
                        {item.team?.name || item.key.toUpperCase()}
                      </div>
                      <div className="text-xs text-[#64707E]">
                        {selected ? 'Shoots 1st (5 Mins)' : 'Shoots 2nd (5 Mins)'}
                      </div>
                    </div>
                    {selected && (
                      <span className="px-2.5 py-1 rounded-md bg-[#C96A3B] text-white text-xs font-bold shrink-0">
                        Shooting 1st
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-[#ECEAE2]">
            <div className="text-xs font-bold text-[#4B5868] mb-2.5">
              Match Officials & Half Timer (Optional)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Mins / Half
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E2D9] rounded-lg font-mono text-[#26303D]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Umpire
                </label>
                <input
                  type="text"
                  value={umpireName}
                  onChange={(e) => setUmpireName(e.target.value)}
                  placeholder="Referee name"
                  className="w-full px-3 py-2 text-sm border border-[#E5E2D9] rounded-lg text-[#26303D]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Scoring Judge
                </label>
                <input
                  type="text"
                  value={scoringJudgeName}
                  onChange={(e) => setScoringJudgeName(e.target.value)}
                  placeholder="Judge name"
                  className="w-full px-3 py-2 text-sm border border-[#E5E2D9] rounded-lg text-[#26303D]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Timekeeper
                </label>
                <input
                  type="text"
                  value={timekeeperName}
                  onChange={(e) => setTimekeeperName(e.target.value)}
                  placeholder="Timekeeper"
                  className="w-full px-3 py-2 text-sm border border-[#E5E2D9] rounded-lg text-[#26303D]"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={handleSaveTossAndProceed}
              disabled={busyAction}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-sm font-bold rounded-xl transition-colors disabled:opacity-50 cursor-pointer min-h-[46px]"
            >
              {busyAction ? 'Saving...' : 'Next: Select Match Players'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== ADMIN STEP 2: SELECT PLAYERS FOR BOTH TEAMS ==================== */}
      {isAdmin && step === 'players' && (
        <div className="no-print bg-white border border-[#E5E2D9] rounded-xl p-4 sm:p-7 space-y-5">
          <div className="border-b border-[#ECEAE2] pb-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#A85932]">
              Step 2 of 5 · Playing 5 Lineups & Feeders
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#22364D] mt-1">
              Select 5 Shooters & Feeder Partners
            </h1>
            <p className="text-xs text-[#64707E] mt-1">
              Rule 1 & Rule 6: 5 shooters per team (10 shots each). No feeder can feed 2+ players in the same match.
            </p>
          </div>

          {incompleteLineup && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#FCF6E6] border border-[#EBDCBA] text-[#7F5E1E] text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#B88635]" />
              <span>
                Lineup readiness: <strong>{firstInfo.team?.shortCode || 'Team 1'}</strong> ({firstAssignedCount}/5 shooters) ·{' '}
                <strong>{secondInfo.team?.shortCode || 'Team 2'}</strong> ({secondAssignedCount}/5 shooters). Use <strong>Auto-Fill 5</strong> below for quick assignment, or start scoring immediately.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {([
              { side: firstSide, badge: '1ST HALF · SHOOTING FIRST' },
              { side: secondSide, badge: '2ND HALF · SHOOTING SECOND' },
            ] as const).map(({ side, badge }) => {
              const info = getSideInfo(side);
              const sideWarnings = pairingWarnings.filter((w) => w.teamSide === side);
              return (
                <div key={side} className="border border-[#E5E2D9] rounded-xl overflow-hidden">
                  <div className="px-3.5 py-3 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#A85932]">
                        {badge}
                      </div>
                      <div className="font-display text-lg sm:text-xl font-bold truncate">
                        {info.team?.name || side.toUpperCase()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAutoAssignLineup(side)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0 min-h-[36px]"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#F6C8A8]" />
                      Auto-Fill 5
                    </button>
                  </div>

                  {sideWarnings.length > 0 && (
                    <div className="px-3.5 py-2 bg-[#FCF6E6] border-b border-[#EBDCBA] space-y-1">
                      {sideWarnings.map((w, idx) => (
                        <div
                          key={idx}
                          className={`flex items-start gap-2 text-xs font-medium ${
                            w.severity === 'error' ? 'text-[#8E3C45]' : 'text-[#7F5E1E]'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{w.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {info.roster.length === 0 ? (
                    <div className="p-5 text-center text-xs text-[#64707E]">
                      <Users className="w-6 h-6 text-[#B6BFC9] mx-auto mb-2" />
                      No registered players for {info.team?.name}. You can still start scoring now or add players under <strong>Teams</strong>.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#ECEAE2]">
                      {info.rows.map((row, rIdx) => (
                        <div key={row.order} className="p-2.5 sm:p-3 grid grid-cols-12 items-center gap-2">
                          <div className="col-span-2 text-xs font-mono font-bold text-[#4B5868]">
                            P{row.order}
                          </div>
                          <div className="col-span-5">
                            <label className="block text-[10px] font-semibold text-[#64707E] mb-0.5">
                              Shooter
                            </label>
                            <select
                              value={row.shooterId}
                              onChange={(e) => handleSelectPlayer(side, rIdx, 'shooter', e.target.value)}
                              className="w-full px-2 py-2 text-xs bg-white border border-[#E5E2D9] rounded-lg text-[#26303D]"
                            >
                              <option value="">Shooter...</option>
                              {info.roster.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}{p.jerseyNumber ? ` (#${p.jerseyNumber})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-5">
                            <label className="block text-[10px] font-semibold text-[#64707E] mb-0.5">
                              Feeder
                            </label>
                            <select
                              value={row.feederId}
                              onChange={(e) => handleSelectPlayer(side, rIdx, 'feeder', e.target.value)}
                              className="w-full px-2 py-2 text-xs bg-white border border-[#E5E2D9] rounded-lg text-[#26303D]"
                            >
                              <option value="">Feeder...</option>
                              {info.roster.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}{p.jerseyNumber ? ` (#${p.jerseyNumber})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-[#ECEAE2]">
            <button
              type="button"
              onClick={() => setStep('toss')}
              className="px-4 py-2.5 text-xs font-semibold text-[#64707E] hover:bg-[#FAF9F5] rounded-lg cursor-pointer text-center min-h-[42px]"
            >
              ← Back to Toss
            </button>

            <div className="flex flex-col items-stretch sm:items-end gap-1">
              <button
                type="button"
                onClick={handleStartHalf1Scoring}
                disabled={busyAction}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-sm font-bold rounded-xl transition-colors disabled:opacity-50 cursor-pointer min-h-[46px]"
              >
                <Play className="w-4 h-4 fill-current" />
                {busyAction
                  ? 'Opening...'
                  : match.status !== 'scheduled'
                  ? `Return to ${match.activeHalf === 2 ? '2nd Half' : '1st Half'} (${formatClock(remainingSec)})`
                  : `Start Match · Open Scoreboard (${firstInfo.team?.shortCode || firstInfo.team?.name})`}
              </button>
              <span className="text-[11px] text-[#64707E] text-center sm:text-right">
                {match.status !== 'scheduled'
                  ? match.timerRunning
                    ? `Clock running at ${formatClock(remainingSec)} · Lineup changes saved`
                    : `Clock preserved at ${formatClock(remainingSec)} · Tap ${
                        remainingSec === match.halfDurationSeconds ? 'Start Timer' : 'Resume'
                      } to continue`
                  : 'Opens in Landscape on mobile · Tap Start Timer to unlock scoring'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ==================== STEP 5 (ADMIN) OR FULL VIEW (SPECTATORS): RESULT, TIE-BREAK & FULL PDF SHEET ==================== */}
      {(!isAdmin || step === 'result') && (
        <div className="print-sheet bg-white border border-[#E5E2D9] rounded-xl p-4 sm:p-6 space-y-5 sm:space-y-6">
          {renderOfficialHeaderAndMeta()}

          {isAdmin && step === 'result' && (
            <div
              className={`no-print px-3.5 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs ${
                editScoreWhenPaused
                  ? 'bg-[#FCF6E6] border-[#EBDCBA] text-[#7F5E1E]'
                  : 'bg-[#F2F0EA] border-[#E5E2D9] text-[#4B5868]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {editScoreWhenPaused ? (
                  <Unlock className="w-3.5 h-3.5 text-[#7F5E1E] shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[#64707E] shrink-0" />
                )}
                <span className="font-semibold">
                  {editScoreWhenPaused
                    ? 'Edit Mode Active — Shot cells unlocked for admin corrections (tap Lock Score when done)'
                    : 'Final Scoresheet Locked — Tap Edit Score to modify any shot cell'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleManualScoreEdit}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer shrink-0 ${
                  editScoreWhenPaused
                    ? 'bg-[#2D4561] hover:bg-[#22364D] text-white'
                    : 'bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] text-[#2D4561]'
                }`}
              >
                {editScoreWhenPaused ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Lock Score
                  </>
                ) : (
                  <>
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Score
                  </>
                )}
              </button>
            </div>
          )}

          {renderOfficialTeamTable(firstSide, '1st Half', 'TEAM 1')}
          {renderOfficialTeamTable(secondSide, '2nd Half', 'TEAM 2')}

          {/* MANUAL UMPIRE TIE-BREAKER PANEL */}
          {(isScoreTied || isBaseTied || match.status === 'tiebreak' || match.team1ExtraScore > 0 || match.team2ExtraScore > 0) && (
            <div className="border-2 border-dashed border-[#E6C5A7] rounded-xl p-4 sm:p-5 bg-[#FBF1E8]/60 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#A85932]">
                    Rule 8 · Manual Umpire Tie-Breaker
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold text-[#22364D] mt-0.5">
                    {isScoreTied
                      ? 'Match Tied — Enter Manual Tie-Breaker Score'
                      : 'Tie-Breaker Extra Points Recorded'}
                  </h3>
                  <p className="text-xs text-[#64707E] mt-1">
                    Umpire conducts the tie-breaker manually on court (each of the 5 players takes 1 extra shot). Admin enters the extra tie-breaker points below.
                  </p>
                </div>
                <div className="font-mono text-xs sm:text-sm font-bold text-[#A85932] tabular-nums">
                  TB: {team1?.shortCode || 'T1'} +{match.team1ExtraScore} · {team2?.shortCode || 'T2'} +{match.team2ExtraScore}
                </div>
              </div>

              {isAdmin && (
                <div className="bg-white border border-[#EFD9C4] rounded-xl p-3.5 sm:p-4 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* Team 1 Manual Extra Points */}
                    <div className="p-3 rounded-lg bg-[#FAF9F5] border border-[#E5E2D9] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#22364D] truncate">{team1?.name || 'Team 1'}</div>
                        <div className="text-xs text-[#64707E] font-mono tabular-nums">
                          {getSideInfo('team1').baseScore} + {manualExtraT1} ={' '}
                          <strong className="text-[#22364D]">{getSideInfo('team1').baseScore + manualExtraT1}</strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setManualExtraT1((v) => Math.max(0, v - 1))}
                          className="w-9 h-9 rounded-lg bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] flex items-center justify-center cursor-pointer"
                          aria-label="Decrease Team 1 tie-break points"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={manualExtraT1}
                          onChange={(e) => setManualExtraT1(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                          className="w-14 px-2 py-1.5 text-center font-mono font-bold text-sm bg-white border border-[#E5E2D9] rounded-lg text-[#22364D]"
                        />
                        <button
                          type="button"
                          onClick={() => setManualExtraT1((v) => Math.min(50, v + 1))}
                          className="w-9 h-9 rounded-lg bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] flex items-center justify-center cursor-pointer"
                          aria-label="Increase Team 1 tie-break points"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Team 2 Manual Extra Points */}
                    <div className="p-3 rounded-lg bg-[#FAF9F5] border border-[#E5E2D9] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#22364D] truncate">{team2?.name || 'Team 2'}</div>
                        <div className="text-xs text-[#64707E] font-mono tabular-nums">
                          {getSideInfo('team2').baseScore} + {manualExtraT2} ={' '}
                          <strong className="text-[#22364D]">{getSideInfo('team2').baseScore + manualExtraT2}</strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setManualExtraT2((v) => Math.max(0, v - 1))}
                          className="w-9 h-9 rounded-lg bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] flex items-center justify-center cursor-pointer"
                          aria-label="Decrease Team 2 tie-break points"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={manualExtraT2}
                          onChange={(e) => setManualExtraT2(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                          className="w-14 px-2 py-1.5 text-center font-mono font-bold text-sm bg-white border border-[#E5E2D9] rounded-lg text-[#22364D]"
                        />
                        <button
                          type="button"
                          onClick={() => setManualExtraT2((v) => Math.min(50, v + 1))}
                          className="w-9 h-9 rounded-lg bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] flex items-center justify-center cursor-pointer"
                          aria-label="Increase Team 2 tie-break points"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowPerPlayerTieBreak((v) => !v)}
                      className="text-xs font-semibold text-[#2D4561] hover:underline text-left cursor-pointer"
                    >
                      {showPerPlayerTieBreak
                        ? 'Hide Per-Player Breakdown'
                        : 'Optional: Log Per-Player Sudden-Death Shots (5 × 1)'}
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveManualTieBreak(false)}
                        disabled={busyAction}
                        className="flex-1 sm:flex-none px-4 py-2.5 text-xs font-semibold bg-[#F2F0EA] hover:bg-[#E7E4DC] text-[#2D4561] rounded-lg cursor-pointer"
                      >
                        Update Score
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveManualTieBreak(true)}
                        disabled={busyAction}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-[#C96A3B] hover:bg-[#B2592E] text-white rounded-lg cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        Save & Declare Winner
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {showPerPlayerTieBreak && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(['team1', 'team2'] as const).map((side) => {
                    const tbRows = side === 'team1' ? match.team1TieBreak : match.team2TieBreak;
                    const tName = side === 'team1' ? team1?.name || 'Team 1' : team2?.name || 'Team 2';
                    return (
                      <div key={side} className="bg-white border border-[#E5E2D9] rounded-lg overflow-hidden">
                        <div className="px-3 py-2 bg-[#EDF3F9] border-b border-[#D5E2F0] text-xs font-bold text-[#22364D]">
                          {tName} — 5×1 Sudden-Death
                        </div>
                        <div className="divide-y divide-[#ECEAE2]">
                          {tbRows.map((tb, idx) => (
                            <div key={tb.order} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-[#26303D] truncate">
                                {tb.order}. {tb.shooterName || `Player ${tb.order}`}
                              </span>
                              {isAdmin ? (
                                <div className="flex items-center gap-1 shrink-0">
                                  {(isKids ? ([0, 1, 2] as const) : ([0, 1, 2, 3] as const)).map((pt) => (
                                    <button
                                      key={pt}
                                      type="button"
                                      onClick={() =>
                                        handleSetTieBreakRowPoints(side, idx, tb.points === pt ? -1 : pt)
                                      }
                                      className={`px-2.5 py-1.5 rounded font-mono font-bold text-xs cursor-pointer transition-colors ${
                                        tb.points === pt
                                          ? pt === 0
                                            ? 'bg-[#B4535C] text-white'
                                            : 'bg-[#3B7A5E] text-white'
                                          : 'bg-[#F2F0EA] text-[#4B5868] hover:bg-[#E7E4DC]'
                                      }`}
                                    >
                                      {pt === 0 ? '0' : `+${pt}`}
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <span className="font-mono font-bold text-[#4B5868]">
                                  {tb.points === -1 ? '—' : tb.points === 0 ? '0' : `+${tb.points}`}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* FINAL MATCH RESULT & OFFICIAL SIGN-OFF */}
          <div className="border border-[#E5E2D9] rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-[#EDF3F9] border-b border-[#D5E2F0] text-[#22364D] font-display text-base font-bold tracking-wide uppercase">
              FINAL MATCH RESULT & OFFICIAL SIGN-OFF
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#ECEAE2] bg-[#FAF9F5]">
              <div className="p-3.5 sm:p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-[#4B5868] uppercase">
                    {firstInfo.team?.name || 'Team 1'}
                  </div>
                  <div className="text-[11px] text-[#64707E]">
                    Base {firstInfo.baseScore}
                    {firstInfo.extraScore > 0 ? ` + TB ${firstInfo.extraScore}` : ''}
                  </div>
                </div>
                <div className="font-mono text-2xl sm:text-3xl font-bold text-[#22364D] tabular-nums">
                  {firstInfo.totalScore}
                </div>
              </div>

              <div className="p-3.5 sm:p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-[#4B5868] uppercase">
                    {secondInfo.team?.name || 'Team 2'}
                  </div>
                  <div className="text-[11px] text-[#64707E]">
                    Base {secondInfo.baseScore}
                    {secondInfo.extraScore > 0 ? ` + TB ${secondInfo.extraScore}` : ''}
                  </div>
                </div>
                <div className="font-mono text-2xl sm:text-3xl font-bold text-[#22364D] tabular-nums">
                  {secondInfo.totalScore}
                </div>
              </div>

              <div className="p-3.5 sm:p-4 flex items-center justify-between bg-[#FCF6E6]">
                <div className="text-xs font-bold text-[#7F5E1E] uppercase">WINNER</div>
                <div className="font-display text-xl font-bold text-[#22364D]">
                  {liveT1Total > liveT2Total
                    ? team1?.name || 'Team 1'
                    : liveT2Total > liveT1Total
                    ? team2?.name || 'Team 2'
                    : 'TIE (Tie-Break)'}
                </div>
              </div>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 bg-white border-t border-[#ECEAE2] text-xs">
              {[
                { label: 'Umpire Signature', val: umpireSig, set: setUmpireSig, saved: match.umpireSignature },
                { label: 'Scoring Judge Sig', val: judgeSig, set: setJudgeSig, saved: match.judgeSignature },
                { label: `${team1?.shortCode || 'Team 1'} Captain Sig`, val: t1CapSig, set: setT1CapSig, saved: match.team1CaptainSignature },
                { label: `${team2?.shortCode || 'Team 2'} Captain Sig`, val: t2CapSig, set: setT2CapSig, saved: match.team2CaptainSignature },
              ].map((sig) => (
                <div key={sig.label}>
                  <label className="block text-[#64707E] font-semibold mb-1">{sig.label}</label>
                  {isAdmin ? (
                    <input
                      type="text"
                      value={sig.val}
                      onChange={(e) => sig.set(e.target.value)}
                      onBlur={handleSaveOfficialsAndSignOff}
                      placeholder="Type full name to sign"
                      className="w-full px-2.5 py-1.5 border-b border-[#E5E2D9] focus:border-[#2D4561] focus:outline-none text-[#26303D] italic"
                    />
                  ) : (
                    <div className="py-1.5 border-b border-[#ECEAE2] text-[#26303D] italic min-h-[28px]">
                      {sig.saved || 'Pending'}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Shareable WhatsApp Match Summary Bar (Available to Admin & Spectators) */}
            <div className="no-print px-4 py-3 bg-white border-t border-[#ECEAE2] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-[#64707E] flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-[#C96A3B]" />
                  <span>Share formatted final score, top shooters & standings to WhatsApp groups.</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadMatchReport}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      reportDownloaded
                        ? 'bg-[#3B7A5E] text-white'
                        : 'bg-[#C96A3B] hover:bg-[#B2592E] text-white'
                    }`}
                  >
                    {reportDownloaded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        PDF Report Downloaded
                      </>
                    ) : (
                      <>
                        <FileDown className="w-3.5 h-3.5" />
                        Download Match Report (PDF)
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMatchCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2D4561] bg-[#F2F0EA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#C96A3B]" />
                    Export Match CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSummaryPreview((v) => !v)}
                    className="px-3 py-1.5 text-xs font-medium text-[#4B5868] bg-[#F2F0EA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer"
                  >
                    {showSummaryPreview ? 'Hide Text' : 'Preview'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyWhatsAppSummary()}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      copiedSummary
                        ? 'bg-[#3B7A5E] text-white'
                        : 'bg-[#2D4561] hover:bg-[#22364D] text-white'
                    }`}
                  >
                    {copiedSummary ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copied WhatsApp Summary!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Match Summary
                      </>
                    )}
                  </button>
                </div>
              </div>
              {showSummaryPreview && (
                <pre className="p-3 rounded-lg bg-[#FAF9F5] border border-[#E5E2D9] text-xs font-mono text-[#26303D] whitespace-pre-wrap overflow-x-auto select-all">
                  {getShareableSummaryText()}
                </pre>
              )}
            </div>

            {isAdmin && match.walkoverReason && !match.isBye && (
              <div className="no-print px-4 py-3 bg-[#FCF6E6] border-t border-[#EBDCBA] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="text-xs text-[#6E5434]">
                  <span className="font-bold text-[#7F5E1E]">Currently marked as Walkover:</span>{' '}
                  {match.walkoverReason}
                </div>
                <button
                  type="button"
                  onClick={handleDeclareWinnerAndFinalize}
                  disabled={busyAction || isScoreTied}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#3B7A5E] hover:bg-[#2F664D] rounded-lg disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isScoreTied
                    ? 'Enter Scores / Resolve Tie First'
                    : `Clear Walkover & Declare ${
                        liveT1Total > liveT2Total
                          ? team1?.name || 'Team 1'
                          : team2?.name || 'Team 2'
                      } Winner (${liveT1Total}–${liveT2Total})`}
                </button>
              </div>
            )}

            {isAdmin && (
              <div className="no-print px-4 py-3.5 bg-[#FAF9F5] border-t border-[#ECEAE2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-[#64707E]">
                  Declaring the winner marks the match Completed based on points and updates Standings immediately.
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowResetConfirm(true)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#7F5E1E] bg-[#FCF6E6] border border-[#EBDCBA] hover:bg-[#F5E9C8] rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset / Restart
                  </button>
                  {match.status === 'completed' ? (
                    <>
                      {!match.isBye &&
                        (Boolean(match.walkoverReason) ||
                          (!isScoreTied &&
                            match.winnerTeamId !==
                              (liveT1Total > liveT2Total ? match.team1Id : match.team2Id))) && (
                          <button
                            type="button"
                            onClick={handleDeclareWinnerAndFinalize}
                            disabled={busyAction || isScoreTied}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#3B7A5E] hover:bg-[#2F664D] rounded-lg disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {isScoreTied
                              ? 'Resolve Tie-Break First'
                              : `Update Winner by Points (${
                                  liveT1Total > liveT2Total
                                    ? team1?.name || 'Team 1'
                                    : team2?.name || 'Team 2'
                                })`}
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() =>
                          runUpdate(
                            { status: 'live', walkoverReason: '', isDoubleDisqualification: false },
                            'Could not reopen match'
                          )
                        }
                        className="w-full sm:w-auto px-4 py-2.5 text-xs font-semibold text-[#2D4561] bg-white border border-[#E5E2D9] hover:bg-[#FAF9F5] rounded-lg cursor-pointer"
                      >
                        Reopen Match for Editing
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleDeclareWinnerAndFinalize}
                      disabled={busyAction || isScoreTied}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-[#3B7A5E] hover:bg-[#2F664D] rounded-lg disabled:opacity-50 cursor-pointer min-h-[42px]"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {isScoreTied
                        ? 'Resolve Tie-Break Above First'
                        : `Declare ${
                            liveT1Total > liveT2Total
                              ? team1?.name || 'Team 1'
                              : team2?.name || 'Team 2'
                          } as Winner & Finalize`}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {renderOfficialRulesFooter()}
        </div>
      )}
    </div>
  );
};
