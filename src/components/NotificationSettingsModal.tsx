import React, { useState } from 'react';
import { Bell, BellOff, Check, Send, Settings, X } from 'lucide-react';
import type { Team, Tournament } from '../types/tournament';
import {
  dispatchBrowserNotification,
  getBrowserNotificationPermission,
  isBrowserNotificationSupported,
  type NotificationPrefs,
  requestBrowserNotificationPermission,
} from '../lib/notifications';

interface Props {
  tournament: Tournament | null;
  teams: Team[];
  prefs: NotificationPrefs;
  onUpdatePrefs: (next: NotificationPrefs) => void;
  onTriggerPreviewToast: (title: string, body: string) => void;
  onClose: () => void;
}

export const NotificationSettingsModal: React.FC<Props> = ({
  tournament,
  teams,
  prefs,
  onUpdatePrefs,
  onTriggerPreviewToast,
  onClose,
}) => {
  const supported = isBrowserNotificationSupported();
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );
  const [feedback, setFeedback] = useState('');
  const [testSent, setTestSent] = useState(false);

  const tournamentId = tournament?.id || '';
  const selectedTeamId = tournamentId ? prefs.teamByTournament[tournamentId] || '' : '';

  const handleToggle = async () => {
    setFeedback('');

    if (prefs.enabled) {
      onUpdatePrefs({ ...prefs, enabled: false });
      return;
    }

    if (!supported) {
      setFeedback('Browser notifications are not supported on this device or browser.');
      return;
    }

    const result = await requestBrowserNotificationPermission();
    setPermission(result);

    if (result === 'granted') {
      const nextMap = { ...prefs.teamByTournament };
      // If user hasn't picked a team yet for the active event, default to first team if available
      if (tournamentId && !nextMap[tournamentId] && teams.length > 0) {
        nextMap[tournamentId] = teams[0].id;
      }
      onUpdatePrefs({ enabled: true, teamByTournament: nextMap });
    } else if (result === 'denied') {
      setFeedback(
        'Notification permission is blocked in your browser. Enable notifications for this site in your browser settings and try again.'
      );
    } else {
      setFeedback('Permission was dismissed. Please allow notifications to receive live match alerts.');
    }
  };

  const handleTeamChange = (teamId: string) => {
    if (!tournamentId) return;
    onUpdatePrefs({
      ...prefs,
      teamByTournament: {
        ...prefs.teamByTournament,
        [tournamentId]: teamId,
      },
    });
  };

  const handleSendTest = () => {
    const team = teams.find((t) => t.id === selectedTeamId);
    const title = 'Match Live · Test Alert';
    const body = team
      ? `${team.name} (${team.shortCode}) match status changed from scheduled to live!`
      : 'Selected event match status changed from scheduled to live!';
    dispatchBrowserNotification(title, body, { tag: '7pd-test-alert' });
    onTriggerPreviewToast(title, body);
    setTestSent(true);
    window.setTimeout(() => setTestSent(false), 2500);
  };

  const isToggleOn = prefs.enabled && permission === 'granted';

  return (
    <div className="fixed inset-0 z-50 bg-[#26303D]/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-[#E5E2D9] rounded-2xl w-full max-w-md max-h-[92dvh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-[#D5E2F0] bg-[#EDF3F9] text-[#22364D]">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#C96A3B] shrink-0" />
            <h3 className="font-display text-xl font-bold tracking-tight">
              Settings &amp; Match Alerts
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-[#4B5867] hover:text-[#22364D] hover:bg-white/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Browser Notification Toggle */}
          <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-[#FAF9F5] border border-[#E5E2D9]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-[#22364D]">
                {isToggleOn ? (
                  <Bell className="w-4 h-4 text-[#C96A3B]" />
                ) : (
                  <BellOff className="w-4 h-4 text-[#7B8694]" />
                )}
                <span>Browser Notifications</span>
              </div>
              <p className="text-xs text-[#586573] leading-relaxed">
                Get alerted automatically when your chosen team&apos;s match changes status (for
                example, from <strong>Scheduled</strong> to <strong>Live</strong>,{' '}
                <strong>Tie-Break</strong>, or <strong>Completed</strong>).
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isToggleOn}
              aria-label="Toggle Browser Notifications"
              disabled={!supported}
              onClick={() => void handleToggle()}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 mt-0.5 ${
                isToggleOn ? 'bg-[#C96A3B]' : 'bg-[#D5D2C8]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  isToggleOn ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {feedback && (
            <div className="p-3 rounded-xl bg-[#FCF6E6] border border-[#EBDCBA] text-xs text-[#7F5E1E] font-medium leading-relaxed">
              {feedback}
            </div>
          )}

          {/* Chosen Team Selector */}
          <div className="space-y-2">
            <label
              htmlFor="alert-team-select"
              className="block text-xs font-semibold text-[#3C4B5C]"
            >
              Follow Team{tournament ? ` (${tournament.edition || tournament.name})` : ''}
            </label>

            {tournament && teams.length > 0 ? (
              <select
                id="alert-team-select"
                value={selectedTeamId}
                onChange={(e) => handleTeamChange(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-medium text-[#26303D] bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30 focus:border-[#7B9BC2]"
              >
                <option value="">-- Select a team to follow --</option>
                <option value="__ALL__">All Teams in This Event</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.shortCode})
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-xs text-[#64707E] bg-[#FAF9F5] border border-[#E5E2D9] rounded-lg p-3">
                Select an event with teams to choose a team for match status alerts.
              </div>
            )}

            {isToggleOn && !selectedTeamId && teams.length > 0 && (
              <p className="text-xs text-[#7F5E1E]">
                Choose a team above so we know which matches to alert you about.
              </p>
            )}
          </div>

          {/* Test Notification & Status */}
          {isToggleOn && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs text-[#2E624A] font-medium">
                Alerts active while this tab is open.
              </span>
              <button
                type="button"
                onClick={handleSendTest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2D4561] bg-[#EDF3F9] hover:bg-[#E0EAF5] border border-[#D5E2F0] rounded-lg transition-colors cursor-pointer shrink-0"
              >
                {testSent ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#2E624A]" />
                    Test Sent
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Test Alert
                  </>
                )}
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-[#E5E2D9] flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
