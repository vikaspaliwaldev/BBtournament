import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Calculator,
  Calendar,
  Columns2,
  LayoutDashboard,
  Lock,
  LogOut,
  Maximize2,
  Monitor,
  Plus,
  Radio,
  Settings,
  ShieldCheck,
  Trophy,
  Tv,
  Users,
  X,
} from 'lucide-react';
import {
  Group,
  isKidsTournament,
  Match,
  MatchStatus,
  NavTab,
  Player,
  Team,
  Tournament,
} from './types/tournament';
import { auth, FIRESTORE_DATABASE_ID, FIRESTORE_PROJECT_ID } from './lib/firebase';
import {
  createTournament,
  deleteTournament,
  replaceDummyWithCarnival2026,
  seedOfficialCarnivalTournament,
  subscribeTournaments,
  subscribeTournamentState,
  subscribeUserAdminStatus,
  updateTournament,
} from './lib/apiService';
import { CARNIVAL_2026_EVENTS } from './lib/carnival2026Data';
import { exportTournamentBackupJson } from './lib/backupExport';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewPage } from './components/OverviewPage';
import { AdminAuthModal } from './components/AdminAuthModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineSyncBanner } from './components/OfflineSyncBanner';
import { MultiCourtWorkspaceBar } from './components/MultiCourtWorkspaceBar';
import { NotificationSettingsModal } from './components/NotificationSettingsModal';
import { AdminGuardProvider, withAdminProtection } from './components/withAdminProtection';
import { clearAdminAuthState, runAsAdmin, syncAdminAuthState } from './lib/adminGuard';
import { parseOverlayParams } from './lib/broadcastOverlay';
import {
  dispatchBrowserNotification,
  formatMatchStatusAlert,
  getBrowserNotificationPermission,
  loadNotificationPrefs,
  type MatchStatusAlert,
  type NotificationPrefs,
  saveNotificationPrefs,
} from './lib/notifications';

const FixturesPage = lazy(() =>
  import('./components/FixturesPage').then((m) => ({ default: m.FixturesPage }))
);
const StandingsPage = lazy(() =>
  import('./components/StandingsPage').then((m) => ({ default: m.StandingsPage }))
);
const TeamsPlayersPage = lazy(() =>
  import('./components/TeamsPlayersPage').then((m) => ({ default: m.TeamsPlayersPage }))
);
const RulesGuidePage = lazy(() =>
  import('./components/RulesGuidePage').then((m) => ({ default: m.RulesGuidePage }))
);
const LiveScoresheetPage = lazy(() =>
  import('./components/LiveScoresheetPage').then((m) => ({ default: m.LiveScoresheetPage }))
);
const BigScreenScoreboard = lazy(() =>
  import('./components/BigScreenScoreboard').then((m) => ({ default: m.BigScreenScoreboard }))
);
const BroadcastOverlayPage = lazy(() =>
  import('./components/BroadcastOverlayView').then((m) => ({ default: m.BroadcastOverlayPage }))
);
const BroadcastStudioModal = lazy(() =>
  import('./components/BroadcastStudioModal').then((m) => ({ default: m.BroadcastStudioModal }))
);
const CloudCostSummaryModal = lazy(() =>
  import('./components/CloudCostSummaryModal').then((m) => ({ default: m.CloudCostSummaryModal }))
);
const TournamentModal = lazy(() =>
  import('./components/TournamentModal').then((m) => ({ default: m.TournamentModal }))
);

const ProtectedTournamentModal = withAdminProtection(TournamentModal, {
  operationLabel: 'Tournament Management',
});

const ProtectedBroadcastStudioModal = withAdminProtection(BroadcastStudioModal, {
  operationLabel: 'YouTube Stream Overlay',
});

const ProtectedCloudCostModal = withAdminProtection(CloudCostSummaryModal, {
  operationLabel: 'GCP Cloud Cost Summary',
});

const VALID_NAV_TABS: ReadonlySet<NavTab> = new Set([
  'overview',
  'fixtures',
  'standings',
  'teams',
  'rules',
  'scoresheet',
]);

function readInitialUrlDeepLink(): { tab: NavTab; eventId: string; matchId: string } {
  if (typeof window === 'undefined') {
    return { tab: 'overview', eventId: '', matchId: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab') as NavTab | null;
  const eventId = (params.get('event') || '').trim();
  const matchId = (params.get('match') || '').trim();
  const tab: NavTab =
    matchId
      ? 'scoresheet'
      : rawTab && VALID_NAV_TABS.has(rawTab)
      ? rawTab
      : 'overview';
  return { tab, eventId, matchId };
}

const LazyPageFallback: React.FC = () => (
  <div className="no-print space-y-5 animate-pulse py-2">
    <div className="h-32 bg-[#ECEAE2] rounded-2xl border border-[#E5E2D9]" />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <div className="h-24 bg-[#ECEAE2] rounded-2xl border border-[#E5E2D9]" />
      <div className="h-24 bg-[#ECEAE2] rounded-2xl border border-[#E5E2D9]" />
      <div className="h-24 bg-[#ECEAE2] rounded-2xl border border-[#E5E2D9]" />
      <div className="h-24 bg-[#ECEAE2] rounded-2xl border border-[#E5E2D9]" />
    </div>
  </div>
);

function formatFirestoreUiError(err: Error): string {
  const msg = err.message || '';
  if (msg.includes('Free daily read units per project')) {
    return `Firestore daily free-tier read quota exceeded. Upgrade or review limits at https://console.firebase.google.com/project/${FIRESTORE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;
  }
  if (msg.toLowerCase().includes('quota exceeded') || msg.includes('resource-exhausted')) {
    return 'Firestore daily free-tier quota exceeded. Quota resets tomorrow, or upgrade under Firebase pricing.';
  }
  return msg;
}

function MainApp() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [showAdminAuthModal, setShowAdminAuthModal] = useState(false);

  const initialDeepLink = useMemo(() => readInitialUrlDeepLink(), []);

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [activeTournamentId, setActiveTournamentId] = useState<string>(initialDeepLink.eventId);
  const [groups, setGroups] = useState<Group[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [loadingTournaments, setLoadingTournaments] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [syncSuccessMsg, setSyncSuccessMsg] = useState('');

  const [activeTab, setActiveTab] = useState<NavTab>(initialDeepLink.tab);
  // Multi-court live workspace: supports multiple independent score sheets open simultaneously
  const [activeMatchIds, setActiveMatchIds] = useState<string[]>(() =>
    initialDeepLink.matchId ? [initialDeepLink.matchId] : []
  );
  const [focusedMatchId, setFocusedMatchId] = useState<string>(initialDeepLink.matchId);
  const [scoresheetLayout, setScoresheetLayout] = useState<'tabs' | 'split'>('tabs');
  const [immersiveMatchIds, setImmersiveMatchIds] = useState<Record<string, boolean>>({});
  const [bigScreenMatchId, setBigScreenMatchId] = useState<string>('');
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [broadcastInitialMatchId, setBroadcastInitialMatchId] = useState<string>('');
  const [showCostModal, setShowCostModal] = useState(false);
  const [showTournamentModal, setShowTournamentModal] = useState(false);
  const [editingTournament, setEditingTournament] = useState<Tournament | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Browser notification preferences & live status-change alert banner
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [liveAlertToast, setLiveAlertToast] = useState<MatchStatusAlert | null>(null);
  const prevMatchStatusesRef = useRef<Map<string, MatchStatus>>(new Map());
  const statusTrackedTournamentRef = useRef<string>('');

  const activeTournamentIdRef = useRef<string>('');

  const currentTournamentId = useMemo(() => {
    if (activeTournamentId && tournaments.some((t) => t.id === activeTournamentId)) {
      return activeTournamentId;
    }
    return tournaments[0]?.id || '';
  }, [activeTournamentId, tournaments]);

  activeTournamentIdRef.current = currentTournamentId;

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === currentTournamentId) || null,
    [tournaments, currentTournamentId]
  );

  // Track Firebase Auth state & subscribe in real time to Admin / Co-Admin privileges
  useEffect(() => {
    let active = true;
    let unsubRole: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setAuthUser(user);
      if (unsubRole) {
        unsubRole();
        unsubRole = null;
      }
      if (!user) {
        clearAdminAuthState();
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        return;
      }
      unsubRole = subscribeUserAdminStatus(user, (role) => {
        if (!active) return;
        syncAdminAuthState({
          uid: user.uid,
          isAdmin: role.isAdmin,
          isPrimaryAdmin: role.isPrimaryAdmin,
        });
        setIsAdmin(role.isAdmin);
        setIsPrimaryAdmin(role.isPrimaryAdmin);
      });
    });

    return () => {
      active = false;
      if (unsubRole) unsubRole();
      unsubAuth();
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    clearAdminAuthState();
    await signOut(auth);
    setImmersiveMatchIds({});
  }, []);

  // Real-time Firestore listener for all public tournaments
  useEffect(() => {
    const unsub = subscribeTournaments(
      (list) => {
        setTournaments(list);
        setLoadingTournaments(false);
        setLoadError('');
      },
      (err) => {
        setLoadingTournaments(false);
        setLoadError(formatFirestoreUiError(err));
      }
    );
    return unsub;
  }, []);

  // One-time admin sync: migrate any existing Kids Swiss tournament previously saved with 4 rounds to 3 rounds
  const kidsRoundsSyncAttemptedRef = useRef(false);
  useEffect(() => {
    if (!isAdmin || tournaments.length === 0 || kidsRoundsSyncAttemptedRef.current) return;
    const MIGRATION_KEY = 'carnival2026_kids_3rounds_v1';
    try {
      if (window.localStorage.getItem(MIGRATION_KEY) === '1') {
        kidsRoundsSyncAttemptedRef.current = true;
        return;
      }
    } catch {
      // Ignore storage restrictions
    }
    const kidsToUpdate = tournaments.filter(
      (t) => isKidsTournament(t) && t.format === 'swiss' && (t.swissRounds ?? 3) === 4
    );
    kidsRoundsSyncAttemptedRef.current = true;
    if (kidsToUpdate.length === 0) {
      try {
        window.localStorage.setItem(MIGRATION_KEY, '1');
      } catch {
        // Ignore
      }
      return;
    }
    void Promise.all(
      kidsToUpdate.map((t) => updateTournament(t.id, { swissRounds: 3 }))
    )
      .then(() => {
        try {
          window.localStorage.setItem(MIGRATION_KEY, '1');
        } catch {
          // Ignore
        }
      })
      .catch(() => {
        kidsRoundsSyncAttemptedRef.current = false;
      });
  }, [isAdmin, tournaments]);

  // Real-time Firestore delta listeners for the active tournament (groups, teams, players, matches)
  useEffect(() => {
    const unsub = subscribeTournamentState(currentTournamentId, {
      onGroups: setGroups,
      onTeams: setTeams,
      onPlayers: setPlayers,
      onMatches: setMatches,
      onError: (err) => setLoadError(formatFirestoreUiError(err)),
    });
    return unsub;
  }, [currentTournamentId]);

  // Resolve activeMatches in preserved user order, automatically pruning any deleted match IDs
  const activeMatches = useMemo(() => {
    const byId = new Map(matches.map((m) => [m.id, m]));
    return activeMatchIds.map((id) => byId.get(id)).filter((m): m is Match => Boolean(m));
  }, [matches, activeMatchIds]);

  const effectiveFocusedMatchId = useMemo(() => {
    if (focusedMatchId && activeMatches.some((m) => m.id === focusedMatchId)) {
      return focusedMatchId;
    }
    return activeMatches[0]?.id || '';
  }, [focusedMatchId, activeMatches]);

  // Keep shareable URL deep-link in sync (?event=...&tab=...&match=...) without breaking overlay links
  useEffect(() => {
    if (typeof window === 'undefined' || !currentTournamentId) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('overlay')) return;
    params.set('event', currentTournamentId);
    if (activeTab === 'overview') {
      params.delete('tab');
    } else {
      params.set('tab', activeTab);
    }
    if (activeTab === 'scoresheet' && effectiveFocusedMatchId) {
      params.set('match', effectiveFocusedMatchId);
    } else {
      params.delete('match');
    }
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [currentTournamentId, activeTab, effectiveFocusedMatchId]);

  const liveMatches = useMemo(
    () => matches.filter((m) => m.status === 'live' || m.status === 'tiebreak'),
    [matches]
  );

  const bigScreenMatch = useMemo(
    () => matches.find((m) => m.id === bigScreenMatchId) || null,
    [matches, bigScreenMatchId]
  );

  const liveMatchForQuickLaunch = useMemo(
    () => liveMatches[0] || matches[0] || null,
    [liveMatches, matches]
  );

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const handleMatchImmersiveChange = useCallback((matchId: string, immersive: boolean) => {
    setImmersiveMatchIds((prev) => {
      if (Boolean(prev[matchId]) === immersive) return prev;
      const next = { ...prev };
      if (immersive) {
        next[matchId] = true;
      } else {
        delete next[matchId];
      }
      return next;
    });
  }, []);

  // Open a match while preserving any other currently live/open courts in activeMatchIds
  const handleOpenMatch = useCallback(
    (matchId: string, options?: { openSplit?: boolean }) => {
      setActiveMatchIds((prev) => {
        if (prev.includes(matchId)) return prev;
        // Keep any currently open live/tiebreak matches plus up to 3 previous courts so multiple courts stay alive
        const liveOpen = prev.filter((id) => {
          const found = matches.find((m) => m.id === id);
          return found && (found.status === 'live' || found.status === 'tiebreak');
        });
        const base = options?.openSplit ? prev : liveOpen.length > 0 ? prev : [];
        return [...base, matchId];
      });
      setFocusedMatchId(matchId);
      if (options?.openSplit) {
        setScoresheetLayout('split');
      }
      setActiveTab('scoresheet');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [matches]
  );

  const handleAddMatchSideBySide = useCallback((matchId: string, preferSplit = true) => {
    setActiveMatchIds((prev) => (prev.includes(matchId) ? prev : [...prev, matchId]));
    setFocusedMatchId(matchId);
    if (preferSplit) {
      setScoresheetLayout('split');
    }
    setActiveTab('scoresheet');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleCloseMatch = useCallback((matchId: string) => {
    setImmersiveMatchIds((prev) => {
      if (!prev[matchId]) return prev;
      const next = { ...prev };
      delete next[matchId];
      return next;
    });
    setActiveMatchIds((prev) => {
      const next = prev.filter((id) => id !== matchId);
      if (next.length <= 1) {
        setScoresheetLayout('tabs');
      }
      if (next.length === 0) {
        setFocusedMatchId('');
        setActiveTab('fixtures');
      } else {
        setFocusedMatchId((curr) => (curr === matchId ? next[next.length - 1] : curr));
      }
      return next;
    });
  }, []);

  const handleOpenAllLiveMatches = useCallback(() => {
    const liveIds = matches
      .filter((m) => m.status === 'live' || m.status === 'tiebreak')
      .map((m) => m.id);
    if (liveIds.length === 0) return;
    setActiveMatchIds((prev) => {
      const merged = [...prev];
      for (const id of liveIds) {
        if (!merged.includes(id)) merged.push(id);
      }
      return merged;
    });
    setFocusedMatchId(liveIds[0]);
    setScoresheetLayout(liveIds.length >= 2 ? 'split' : 'tabs');
    setActiveTab('scoresheet');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [matches]);

  const handleOpenBigScreen = (matchId?: string) => {
    const target = matchId || liveMatchForQuickLaunch?.id || '';
    if (target) {
      setBigScreenMatchId(target);
    }
  };

  const handleOpenStreamOverlay = useCallback(
    (matchId?: string) => {
      if (!isAdmin) {
        setShowAdminAuthModal(true);
        return;
      }
      setBroadcastInitialMatchId(matchId || '');
      setShowBroadcastModal(true);
    },
    [isAdmin]
  );

  const handleUpdateNotifPrefs = useCallback((next: NotificationPrefs) => {
    setNotifPrefs(next);
    saveNotificationPrefs(next);
  }, []);

  // Detect real-time match status transitions (e.g. scheduled -> live) for the user's followed team
  useEffect(() => {
    if (!currentTournamentId) return;
    const scopedMatches = matches.filter((m) => m.tournamentId === currentTournamentId);

    // Switching tournaments: reset snapshot tracking so we never fire stale alerts
    if (statusTrackedTournamentRef.current !== currentTournamentId) {
      statusTrackedTournamentRef.current = currentTournamentId;
      const seeded = new Map<string, MatchStatus>();
      for (const m of scopedMatches) seeded.set(m.id, m.status);
      prevMatchStatusesRef.current = seeded;
      return;
    }

    // First populated snapshot for this tournament: seed without alerting
    if (prevMatchStatusesRef.current.size === 0) {
      if (scopedMatches.length > 0) {
        const seeded = new Map<string, MatchStatus>();
        for (const m of scopedMatches) seeded.set(m.id, m.status);
        prevMatchStatusesRef.current = seeded;
      }
      return;
    }

    const chosenTeamId = notifPrefs.teamByTournament[currentTournamentId] || '';
    const shouldAlert = notifPrefs.enabled && Boolean(chosenTeamId);

    if (shouldAlert) {
      for (const m of scopedMatches) {
        const prevStatus = prevMatchStatusesRef.current.get(m.id);
        if (!prevStatus || prevStatus === m.status) continue;
        const involvesChosenTeam =
          chosenTeamId === '__ALL__' || m.team1Id === chosenTeamId || m.team2Id === chosenTeamId;
        if (!involvesChosenTeam) continue;

        const alert = formatMatchStatusAlert({
          match: m,
          prevStatus,
          team1: teamById.get(m.team1Id),
          team2: teamById.get(m.team2Id),
        });
        dispatchBrowserNotification(alert.title, alert.body, {
          tag: `7pd-match-${m.id}-${m.status}`,
          onClick: () => handleOpenMatch(m.id),
        });
        setLiveAlertToast(alert);
      }
    }

    const nextMap = new Map<string, MatchStatus>();
    for (const m of scopedMatches) nextMap.set(m.id, m.status);
    prevMatchStatusesRef.current = nextMap;
  }, [matches, currentTournamentId, notifPrefs, teamById, handleOpenMatch]);

  // Auto-dismiss in-app alert toast after 8 seconds
  useEffect(() => {
    if (!liveAlertToast) return;
    const timer = window.setTimeout(() => {
      setLiveAlertToast((curr) => (curr?.id === liveAlertToast.id ? null : curr));
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [liveAlertToast]);

  const notificationsActive =
    notifPrefs.enabled && getBrowserNotificationPermission() === 'granted';

  const officialCarnivalNames = useMemo(
    () => new Set(CARNIVAL_2026_EVENTS.map((ev) => ev.name.toLowerCase())),
    []
  );

  const hasDummyTournaments = useMemo(
    () => tournaments.some((t) => !officialCarnivalNames.has(t.name.toLowerCase())),
    [tournaments, officialCarnivalNames]
  );

  const missingCarnivalEvents = useMemo(
    () =>
      CARNIVAL_2026_EVENTS.some(
        (ev) => !tournaments.some((t) => t.name.toLowerCase() === ev.name.toLowerCase())
      ),
    [tournaments]
  );

  const handleSeedOfficial = async () => {
    await runAsAdmin(
      isAdmin,
      'loading official Carnival 2026 tournaments',
      async () => {
        setSeeding(true);
        setLoadError('');
        setSyncSuccessMsg('');
        try {
          const id = await seedOfficialCarnivalTournament();
          if (id) setActiveTournamentId(id);
          setActiveMatchIds([]);
          setFocusedMatchId('');
          setSyncSuccessMsg(
            "Loaded all 3 official 7 PD Carnival 2026 events (Men's, Women's & Kid's — 29 teams & 162 players) into Firebase."
          );
        } catch (err) {
          setLoadError(
            err instanceof Error ? formatFirestoreUiError(err) : 'Could not load Carnival 2026 events.'
          );
        } finally {
          setSeeding(false);
        }
      },
      {
        onDenied: (err) => {
          setLoadError(err.message);
          setShowAdminAuthModal(true);
        },
      }
    );
  };

  const handleReplaceDummyWithCarnival = async () => {
    await runAsAdmin(
      isAdmin,
      'syncing Carnival 2026 tournaments',
      async () => {
        setSeeding(true);
        setLoadError('');
        setSyncSuccessMsg('');
        try {
          const res = await replaceDummyWithCarnival2026();
          if (res.activeTournamentId) setActiveTournamentId(res.activeTournamentId);
          setActiveMatchIds([]);
          setFocusedMatchId('');
          setSyncSuccessMsg(
            `Removed ${res.deletedTournaments} dummy event${res.deletedTournaments === 1 ? '' : 's'} (${res.deletedDocs} records) and synced all 3 official Carnival 2026 Swiss events (29 teams & 162 players) to Firebase.`
          );
        } catch (err) {
          setLoadError(
            err instanceof Error
              ? formatFirestoreUiError(err)
              : 'Could not replace dummy data with Carnival 2026 events.'
          );
        } finally {
          setSeeding(false);
        }
      },
      {
        onDenied: (err) => {
          setLoadError(err.message);
          setShowAdminAuthModal(true);
        },
      }
    );
  };

  const navItems: Array<{
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
    { id: 'fixtures', label: 'Live & Fixtures', shortLabel: 'Fixtures', icon: Calendar },
    { id: 'standings', label: 'Standings & MVP', shortLabel: 'Tables', icon: Trophy },
    { id: 'teams', label: 'Teams & Players', shortLabel: 'Teams', icon: Users },
    { id: 'rules', label: 'Rules & Guide', shortLabel: 'Rules', icon: BookOpen },
  ];

  const isSplitViewActive =
    activeTab === 'scoresheet' && scoresheetLayout === 'split' && activeMatches.length >= 2;

  const isAnyOpenSheetImmersive =
    activeMatches.some((m) => Boolean(immersiveMatchIds[m.id])) &&
    (!isSplitViewActive || activeMatches.length === 1);

  // Hide global chrome on mobile/tablet during single-court live scoring so Clock + Scoresheet fit 100% on 1 screen
  const hideChromeOnMobile = isAnyOpenSheetImmersive && activeTab === 'scoresheet';
  const followedTeamId = currentTournamentId
    ? notifPrefs.teamByTournament[currentTournamentId] || ''
    : '';

  return (
    <AdminGuardProvider
      isAdmin={isAdmin}
      isPrimaryAdmin={isPrimaryAdmin}
      onRequireAdminSignIn={() => setShowAdminAuthModal(true)}
    >
      <div
        className={`print-root-shell min-h-screen flex flex-col bg-[#F7F6F2] text-[#26303D] ${
          hideChromeOnMobile ? 'pb-1 lg:pb-0' : 'pb-20 md:pb-0'
        }`}
      >
      {/* Top Bar */}
      <header
        className={`no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E5E2D9] ${
          hideChromeOnMobile ? 'hidden lg:block' : ''
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 cursor-pointer min-w-0"
          >
            <img
              src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
              alt="7PD Sports Committee"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-[#E5E2D9] shrink-0"
            />
            <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#2D4561]">
              <span className="sm:hidden">7 PD Basketball</span>
              <span className="hidden sm:inline">7 PD Carnival Basketball</span>
            </span>
          </button>

          {/* Zone 2: Desktop Nav Links */}
          <nav className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium text-[#5A6775]">
            {navItems.map((item) => {
              const isActive =
                activeTab === item.id || (activeTab === 'scoresheet' && item.id === 'fixtures');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-[#C96A3B] text-[#22364D] font-semibold'
                      : 'border-transparent hover:text-[#22364D] hover:border-[#D5E2F0]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Admin Auth Action */}
          <div className="shrink-0 flex items-center gap-1.5">
            {isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowAdminAuthModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#2E624A] bg-[#EAF3EE] hover:bg-[#DCECE3] border border-[#CCE0D4] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
                  title="Admin Account & Co-Admin Scorers"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#3B7A5E]" />
                  <span className="hidden sm:inline">Admin</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#3C4B5C] bg-[#F2F0EA] hover:bg-[#E7E4DC] border border-[#E5E2D9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAdminAuthModal(true)}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
              >
                <Lock className="w-3.5 h-3.5" />
                {authUser ? 'Switch to Admin' : 'Admin Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Contextual Tournament Switcher Bar */}
      <div
        className={`no-print bg-[#FAF9F5] border-b border-[#E5E2D9] ${
          hideChromeOnMobile ? 'hidden lg:block' : ''
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 w-full sm:w-auto">
            <label htmlFor="tournament-select" className="text-xs font-semibold text-[#64707E] whitespace-nowrap shrink-0">
              Event:
            </label>
            {tournaments.length > 0 ? (
              <select
                id="tournament-select"
                value={currentTournamentId}
                onChange={(e) => {
                  setActiveTournamentId(e.target.value);
                  setActiveMatchIds([]);
                  setFocusedMatchId('');
                  setScoresheetLayout('tabs');
                  setImmersiveMatchIds({});
                  if (activeTab === 'scoresheet') setActiveTab('overview');
                }}
                className="flex-1 sm:flex-none text-xs sm:text-sm font-semibold text-[#26303D] bg-white border border-[#DCD8CD] rounded-lg px-2.5 sm:px-3 py-1.5 sm:max-w-md truncate focus:outline-none focus:border-[#7B9BC2] min-w-0"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.edition}) · {t.format === 'swiss' ? 'Swiss' : 'Round-Robin'}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs text-[#64707E]">
                {loadingTournaments ? 'Loading tournaments...' : 'No active tournament'}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 text-xs shrink-0 flex-wrap">
            {activeTab !== 'scoresheet' && (activeMatches.length > 0 || liveMatches.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  if (activeMatches.length > 0) {
                    setActiveTab('scoresheet');
                  } else {
                    handleOpenAllLiveMatches();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                title="Jump back to active live match score sheets"
              >
                <Radio className="w-3.5 h-3.5 text-[#F4B88E] animate-pulse" />
                <span>
                  {activeMatches.length > 0
                    ? `Open Courts (${activeMatches.length})`
                    : `Live Courts (${liveMatches.length})`}
                </span>
              </button>
            )}
            <PWAInstallButton />
            {liveMatchForQuickLaunch && (
              <button
                type="button"
                onClick={() => handleOpenBigScreen(liveMatchForQuickLaunch.id)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#2D4561] bg-[#EDF3F9] hover:bg-[#E0EAF5] border border-[#D5E2F0] rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                title="Open Courtside Big-Screen / Projector Scoreboard"
              >
                <Monitor className="w-3.5 h-3.5 text-[#C96A3B]" />
                <span>Big Screen</span>
              </button>
            )}
            {isAdmin && activeTournament && (
              <button
                type="button"
                onClick={() => handleOpenStreamOverlay(liveMatchForQuickLaunch?.id)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#2D4561] bg-[#EDF3F9] hover:bg-[#E0EAF5] border border-[#D5E2F0] rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                title="Admin Only: Get Transparent YouTube / PRISM Live Scoreboard Overlay Link"
              >
                <Tv className="w-3.5 h-3.5 text-[#C96A3B]" />
                <span>Stream Overlay</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                notificationsActive
                  ? 'text-[#A85932] bg-[#FBF1E8] hover:bg-[#F6E6D7] border border-[#EFD9C4] font-semibold'
                  : 'text-[#4B5867] hover:bg-[#F1EFE9]'
              }`}
              title="Settings & Browser Match Notifications"
            >
              <Bell
                className={`w-3.5 h-3.5 ${
                  notificationsActive ? 'text-[#C96A3B]' : 'text-[#64707E]'
                }`}
              />
              <span>Settings</span>
            </button>
            {isAdmin && (
              <>
                {(hasDummyTournaments || missingCarnivalEvents) && (
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() =>
                      void (hasDummyTournaments
                        ? handleReplaceDummyWithCarnival()
                        : handleSeedOfficial())
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#A85932] bg-[#FBF1E8] hover:bg-[#F5E4D5] border border-[#EFD9C4] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    title="Delete dummy events/teams/players from Firebase and load all 3 official 7 PD Carnival 2026 Swiss events (29 teams & 162 players)"
                  >
                    <Trophy className="w-3.5 h-3.5 text-[#C96A3B]" />
                    <span>
                      {seeding
                        ? 'Syncing Carnival 2026...'
                        : hasDummyTournaments
                        ? 'Sync Carnival 2026 & Remove Dummy Data'
                        : 'Load Carnival 2026'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCostModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#4B5867] hover:bg-[#F1EFE9] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  title="Admin Only: Projected GCP Cloud Run & Firestore Cost Summary through Dec 20"
                >
                  <Calculator className="w-3.5 h-3.5 text-[#3B7A5E]" />
                  <span>Cloud Cost</span>
                </button>
                {activeTournament && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTournament(activeTournament);
                      setShowTournamentModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#4B5867] hover:bg-[#F1EFE9] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Event Settings
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingTournament(null);
                    setShowTournamentModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#C96A3B] hover:bg-[#B2592E] rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Event
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Offline & Sync Queue Banner (hidden when online with 0 pending updates) */}
      <OfflineSyncBanner
        onRequestAdminSignIn={() => setShowAdminAuthModal(true)}
        compact={hideChromeOnMobile}
      />

      {/* Main Content Container */}
      <main
        className={`print-main-container flex-1 w-full mx-auto ${
          isSplitViewActive ? 'max-w-[1680px]' : 'max-w-7xl'
        } ${
          hideChromeOnMobile
            ? 'p-1.5 sm:p-2 lg:px-6 lg:py-5'
            : isSplitViewActive
            ? 'px-3 sm:px-5 py-3 sm:py-5'
            : 'px-3 sm:px-6 py-4 sm:py-8'
        }`}
      >
        {syncSuccessMsg && (
          <div className="no-print mb-4 px-4 py-3 rounded-xl bg-[#EAF3EE] border border-[#CCE0D4] text-xs font-medium text-[#2E624A] flex items-center justify-between gap-3">
            <span>{syncSuccessMsg}</span>
            <button
              type="button"
              onClick={() => setSyncSuccessMsg('')}
              className="text-[#2E624A] hover:text-[#1D4231] font-semibold cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {loadError && (
          <div className="no-print mb-4 px-4 py-3 rounded-xl bg-[#FAEDEE] border border-[#EACCD0] text-xs font-medium text-[#8E3C45]">
            {loadError}
          </div>
        )}

        {loadingTournaments ? (
          <LazyPageFallback />
        ) : (
          <Suspense fallback={<LazyPageFallback />}>
            {activeTab === 'overview' && (
              <OverviewPage
                tournament={activeTournament}
                groups={groups}
                teams={teams}
                players={players}
                matches={matches}
                isAdmin={isAdmin}
                onNavigate={setActiveTab}
                onOpenMatch={(id) => handleOpenMatch(id)}
                onOpenAllLiveMatches={handleOpenAllLiveMatches}
                onOpenBigScreen={handleOpenBigScreen}
                onCreateTournament={() => {
                  setEditingTournament(null);
                  setShowTournamentModal(true);
                }}
                onSeedOfficial={handleSeedOfficial}
                seeding={seeding}
              />
            )}

            {activeTab === 'fixtures' && (
              <FixturesPage
                tournament={activeTournament}
                groups={groups}
                teams={teams}
                players={players}
                matches={matches}
                isAdmin={isAdmin}
                activeMatchIds={activeMatchIds}
                followedTeamId={followedTeamId && followedTeamId !== '__ALL__' ? followedTeamId : ''}
                onOpenMatch={(id) => handleOpenMatch(id)}
                onAddMatchSideBySide={(id) => handleAddMatchSideBySide(id, true)}
                onOpenAllLiveMatches={handleOpenAllLiveMatches}
                onOpenBigScreen={handleOpenBigScreen}
              />
            )}

            {activeTab === 'standings' && (
              <StandingsPage
                tournament={activeTournament}
                tournaments={tournaments}
                groups={groups}
                teams={teams}
                players={players}
                matches={matches}
                isAdmin={isAdmin}
                onOpenMatch={(id) => handleOpenMatch(id)}
              />
            )}

            {activeTab === 'teams' && (
              <TeamsPlayersPage
                tournament={activeTournament}
                groups={groups}
                teams={teams}
                players={players}
                matches={matches}
                isAdmin={isAdmin}
              />
            )}

            {activeTab === 'rules' && <RulesGuidePage />}

            {activeTab === 'scoresheet' && (
              <div>
                {/* Multi-Court Live Workspace Dock: switch tabs, add courts, or toggle side-by-side split */}
                {activeMatches.length > 0 && (
                  <MultiCourtWorkspaceBar
                    activeMatches={activeMatches}
                    allMatches={matches}
                    teams={teams}
                    focusedMatchId={effectiveFocusedMatchId}
                    layout={scoresheetLayout}
                    compact={hideChromeOnMobile}
                    onFocusMatch={(id) => {
                      setFocusedMatchId(id);
                      if (scoresheetLayout === 'split') {
                        const el = document.getElementById(`court-pane-${id}`);
                        el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      }
                    }}
                    onAddMatch={(id, preferSplit) => handleAddMatchSideBySide(id, preferSplit)}
                    onCloseMatch={handleCloseMatch}
                    onChangeLayout={setScoresheetLayout}
                    onOpenAllLive={handleOpenAllLiveMatches}
                    onBackToFixtures={() => setActiveTab('fixtures')}
                  />
                )}

                {activeMatches.length === 0 ? (
                  <LiveScoresheetPage
                    match={null}
                    allMatches={matches}
                    tournament={activeTournament}
                    groups={groups}
                    teams={teams}
                    players={players}
                    isAdmin={isAdmin}
                    onBack={() => setActiveTab('fixtures')}
                    onSelectMatch={(id) => handleOpenMatch(id)}
                    onOpenBigScreen={handleOpenBigScreen}
                    onOpenStreamOverlay={handleOpenStreamOverlay}
                  />
                ) : (
                  <div
                    className={
                      isSplitViewActive
                        ? 'grid grid-cols-1 xl:grid-cols-2 gap-4 items-start'
                        : 'block'
                    }
                  >
                    {activeMatches.map((m) => {
                      const isVisible = isSplitViewActive || m.id === effectiveFocusedMatchId;
                      const t1 = teamById.get(m.team1Id);
                      const t2 = teamById.get(m.team2Id);

                      return (
                        <div
                          key={m.id}
                          id={`court-pane-${m.id}`}
                          className={
                            !isVisible
                              ? 'hidden'
                              : isSplitViewActive
                              ? 'bg-white border border-[#E5E2D9] rounded-xl shadow-xs overflow-hidden'
                              : 'block'
                          }
                        >
                          {isSplitViewActive && (
                            <div className="no-print px-3 py-2 bg-[#EDF3F9] text-[#22364D] flex items-center justify-between gap-2 border-b border-[#D5E2F0]">
                              <div className="flex items-center gap-2 min-w-0">
                                <Columns2 className="w-3.5 h-3.5 text-[#C96A3B] shrink-0" />
                                <span className="font-mono text-xs font-bold shrink-0">
                                  {m.matchNo}
                                </span>
                                <span className="text-xs font-semibold truncate">
                                  {t1?.shortCode || 'T1'} vs {t2?.shortCode || 'T2'}
                                </span>
                                <span className="hidden sm:inline text-[11px] text-[#64707E] truncate">
                                  · {m.court}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenBigScreen(m.id)}
                                  title="Open Big Screen for this match"
                                  className="p-1.5 rounded bg-white/80 hover:bg-white text-[#2D4561] border border-[#D5E2F0] cursor-pointer"
                                >
                                  <Monitor className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFocusedMatchId(m.id);
                                    setScoresheetLayout('tabs');
                                  }}
                                  title="Focus solo view for this match"
                                  className="p-1.5 rounded bg-white/80 hover:bg-white text-[#2D4561] border border-[#D5E2F0] cursor-pointer"
                                >
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCloseMatch(m.id)}
                                  title={`Close ${m.matchNo}`}
                                  className="p-1.5 rounded bg-white/80 hover:bg-[#FAEDEE] text-[#64707E] hover:text-[#8E3C45] border border-[#D5E2F0] cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}

                          <div className={isSplitViewActive ? 'p-2.5 sm:p-3' : ''}>
                            <LiveScoresheetPage
                              match={m}
                              allMatches={matches}
                              tournament={activeTournament}
                              groups={groups}
                              teams={teams}
                              players={players}
                              isAdmin={isAdmin}
                              isSplitPane={isSplitViewActive}
                              isPanelVisible={isVisible}
                              onBack={() =>
                                activeMatches.length > 1
                                  ? handleCloseMatch(m.id)
                                  : setActiveTab('fixtures')
                              }
                              onSelectMatch={(id) => handleOpenMatch(id)}
                              onOpenBigScreen={handleOpenBigScreen}
                              onOpenStreamOverlay={handleOpenStreamOverlay}
                              onImmersiveChange={(imm) => handleMatchImmersiveChange(m.id, imm)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </Suspense>
        )}
      </main>

      {/* Quiet Footer */}
      <footer
        className={`no-print border-t border-[#E5E2D9] bg-white/90 mt-auto ${
          hideChromeOnMobile ? 'hidden lg:block' : ''
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64707E] text-center sm:text-left">
          <div>
            7PD Sports Committee · 7 Plumeria Drive - Carnival 2026 · Unite. Play. Thrive.
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('rules')}
              className="hover:text-[#22364D] cursor-pointer transition-colors"
            >
              Official Rules & Video
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('standings')}
              className="hover:text-[#22364D] cursor-pointer transition-colors"
            >
              Standings & MVP Awards
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Navigation (Hidden during immersive live scoring!) */}
      {!hideChromeOnMobile && (
        <nav className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5E2D9] pb-safe">
          <div className="grid grid-cols-5 h-16">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id || (activeTab === 'scoresheet' && item.id === 'fixtures');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                    active ? 'text-[#C96A3B] font-semibold' : 'text-[#64707E]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate max-w-[68px]">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Courtside Big-Screen / Projector Scoreboard Overlay */}
      {bigScreenMatch && (
        <Suspense fallback={null}>
          <BigScreenScoreboard
            match={bigScreenMatch}
            allMatches={matches}
            tournament={activeTournament}
            groups={groups}
            teams={teams}
            onSelectMatch={(id) => setBigScreenMatchId(id)}
            onClose={() => setBigScreenMatchId('')}
          />
        </Suspense>
      )}

      {/* YouTube / PRISM Live Transparent Stream Overlay Studio Modal (Admin-Only HOC Protected) */}
      {showBroadcastModal && (
        <Suspense fallback={null}>
          <ProtectedBroadcastStudioModal
            isAdmin={isAdmin}
            isPrimaryAdmin={isPrimaryAdmin}
            tournament={activeTournament}
            groups={groups}
            teams={teams}
            matches={matches}
            initialMatchId={broadcastInitialMatchId}
            onClose={() => setShowBroadcastModal(false)}
          />
        </Suspense>
      )}

      {/* GCP Cloud Run & Firestore Projected Cost Summary Modal (Admin-Only HOC Protected) */}
      {showCostModal && (
        <Suspense fallback={null}>
          <ProtectedCloudCostModal
            isAdmin={isAdmin}
            isPrimaryAdmin={isPrimaryAdmin}
            tournaments={tournaments}
            activeTournament={activeTournament}
            teams={teams}
            players={players}
            matches={matches}
            onClose={() => setShowCostModal(false)}
          />
        </Suspense>
      )}

      {/* Firebase Google Admin Sign-In & Co-Admin Modal */}
      {showAdminAuthModal && (
        <AdminAuthModal
          user={authUser}
          isAdmin={isAdmin}
          isPrimaryAdmin={isPrimaryAdmin}
          onClose={() => setShowAdminAuthModal(false)}
        />
      )}

      {/* User Settings & Browser Match Notifications Modal */}
      {showSettingsModal && (
        <NotificationSettingsModal
          tournament={activeTournament}
          teams={teams}
          prefs={notifPrefs}
          onUpdatePrefs={handleUpdateNotifPrefs}
          onTriggerPreviewToast={(title, body) =>
            setLiveAlertToast({
              id: `preview_${Date.now()}`,
              matchId: liveMatchForQuickLaunch?.id || '',
              title,
              body,
              status: 'live',
            })
          }
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* Floating In-App Match Status Alert Toast */}
      {liveAlertToast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-50 w-[calc(100vw-1.5rem)] max-w-sm bg-white text-[#26303D] rounded-2xl shadow-lg border border-[#EFD9C4] p-4 flex items-start gap-3"
        >
          <div className="p-2 rounded-xl bg-[#FBF1E8] text-[#C96A3B] border border-[#EFD9C4] shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-sm font-bold leading-snug text-[#22364D]">{liveAlertToast.title}</div>
            <p className="text-xs text-[#586573] leading-relaxed">{liveAlertToast.body}</p>
            {liveAlertToast.matchId && (
              <button
                type="button"
                onClick={() => {
                  handleOpenMatch(liveAlertToast.matchId);
                  setLiveAlertToast(null);
                }}
                className="mt-1 inline-flex items-center text-xs font-semibold text-[#C96A3B] hover:text-[#A85932] underline underline-offset-2 cursor-pointer"
              >
                Open Match Scoreboard
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setLiveAlertToast(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg text-[#64707E] hover:text-[#26303D] hover:bg-[#F2F0EA] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Create / Edit Tournament Modal (HOC-protected with withAdminProtection) */}
      {showTournamentModal && (
        <Suspense fallback={null}>
          <ProtectedTournamentModal
            isAdmin={isAdmin}
            isPrimaryAdmin={isPrimaryAdmin}
            initial={editingTournament}
            onClose={() => {
              setShowTournamentModal(false);
              setEditingTournament(null);
            }}
            onExportBackup={
              editingTournament && activeTournament && editingTournament.id === activeTournament.id
                ? () => {
                    const filename = exportTournamentBackupJson({
                      tournament: activeTournament,
                      groups,
                      teams,
                      players,
                      matches,
                      exportedBy: authUser?.email || 'Admin',
                    });
                    setSyncSuccessMsg(`Downloaded full event JSON backup: ${filename}`);
                  }
                : undefined
            }
            onDelete={
              editingTournament
                ? async () => {
                    await runAsAdmin(isAdmin, 'deleting a tournament', async () => {
                      const deletedId = editingTournament.id;
                      await deleteTournament(deletedId);
                      if (activeTournamentId === deletedId) {
                        setActiveTournamentId('');
                        setActiveMatchIds([]);
                        setFocusedMatchId('');
                      }
                    });
                  }
                : undefined
            }
            onSave={async (data) => {
              await runAsAdmin(
                isAdmin,
                editingTournament ? 'updating tournament settings' : 'creating a tournament',
                async () => {
                  if (editingTournament) {
                    await updateTournament(editingTournament.id, data);
                  } else {
                    const id = await createTournament(data);
                    setActiveTournamentId(id);
                  }
                }
              );
            }}
          />
        </Suspense>
      )}
      </div>
    </AdminGuardProvider>
  );
}

export default function App() {
  const overlayParams = useMemo(
    () => (typeof window !== 'undefined' ? parseOverlayParams(window.location.search) : null),
    []
  );

  if (overlayParams) {
    return (
      <ErrorBoundary>
        <Suspense fallback={null}>
          <BroadcastOverlayPage params={overlayParams} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
