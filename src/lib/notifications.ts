import type { Match, MatchStatus, Team } from '../types/tournament';

const STORAGE_KEY = '7pd_browser_notifications_v1';

export interface NotificationPrefs {
  enabled: boolean;
  /** Map of tournamentId -> selected teamId (or '__ALL__' for all teams in that event) */
  teamByTournament: Record<string, string>;
}

const DEFAULT_PREFS: NotificationPrefs = {
  enabled: false,
  teamByTournament: {},
};

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS, teamByTournament: {} };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      enabled: Boolean(parsed.enabled),
      teamByTournament:
        parsed.teamByTournament && typeof parsed.teamByTournament === 'object'
          ? { ...parsed.teamByTournament }
          : {},
    };
  } catch {
    return { ...DEFAULT_PREFS, teamByTournament: {} };
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export interface MatchStatusAlert {
  id: string;
  matchId: string;
  title: string;
  body: string;
  status: MatchStatus;
}

export function formatMatchStatusAlert(params: {
  match: Match;
  prevStatus: MatchStatus;
  team1?: Team;
  team2?: Team;
}): MatchStatusAlert {
  const { match, prevStatus, team1, team2 } = params;
  const t1Name = team1?.name || 'Team 1';
  const t2Name = match.isBye || match.team2Id === '__BYE__' ? 'BYE' : team2?.name || 'Team 2';
  const matchup = `${t1Name} vs ${t2Name}`;

  let title = `Match Update · ${match.matchNo}`;
  let body = `${matchup} changed from ${prevStatus} to ${match.status}.`;

  if (match.status === 'live') {
    title = `Match Live · ${match.matchNo}`;
    body = `${matchup} is now LIVE on ${match.court || 'Main Court'}!`;
  } else if (match.status === 'tiebreak') {
    title = `Tie-Breaker · ${match.matchNo}`;
    body = `${matchup} is tied ${match.team1BaseScore}–${match.team2BaseScore} and entering Sudden-Death Tie-Break!`;
  } else if (match.status === 'completed') {
    const winner =
      match.winnerTeamId === match.team1Id
        ? t1Name
        : match.winnerTeamId === match.team2Id
        ? t2Name
        : '';
    title = `Final Score · ${match.matchNo}`;
    body = match.walkoverReason
      ? `${matchup} completed (${match.walkoverReason}).${winner ? ` Winner: ${winner}.` : ''}`
      : `${t1Name} ${match.team1TotalScore} – ${match.team2TotalScore} ${t2Name}.${winner ? ` Winner: ${winner}!` : ''}`;
  } else if (match.status === 'scheduled') {
    title = `Match Reset · ${match.matchNo}`;
    body = `${matchup} status changed back to Scheduled.`;
  }

  return {
    id: `${match.id}_${match.status}_${Date.now()}`,
    matchId: match.id,
    title,
    body,
    status: match.status,
  };
}

export function dispatchBrowserNotification(
  title: string,
  body: string,
  options?: { tag?: string; onClick?: () => void }
): boolean {
  if (!isBrowserNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  try {
    const notif = new Notification(title, {
      body,
      icon: '/assets/aistudio/7SC_Logo_9fbe79d9.jpg',
      tag: options?.tag,
    });
    if (options?.onClick) {
      notif.onclick = () => {
        window.focus();
        options.onClick?.();
        notif.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}
