import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Columns2,
  Maximize2,
  Plus,
  Radio,
  X,
} from 'lucide-react';
import { Match, Team } from '../types/tournament';
import { formatClock, getLiveRemainingSeconds } from '../lib/scoring';

interface Props {
  activeMatches: Match[];
  allMatches: Match[];
  teams: Team[];
  focusedMatchId: string;
  layout: 'tabs' | 'split';
  compact?: boolean;
  onFocusMatch: (matchId: string) => void;
  onAddMatch: (matchId: string, openSplit?: boolean) => void;
  onCloseMatch: (matchId: string) => void;
  onChangeLayout: (layout: 'tabs' | 'split') => void;
  onOpenAllLive: () => void;
  onBackToFixtures: () => void;
}

export const MultiCourtWorkspaceBar: React.FC<Props> = ({
  activeMatches,
  allMatches,
  teams,
  focusedMatchId,
  layout,
  compact = false,
  onFocusMatch,
  onAddMatch,
  onCloseMatch,
  onChangeLayout,
  onOpenAllLive,
  onBackToFixtures,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());
  const [pickerValue, setPickerValue] = useState('');

  const anyTimerRunning = activeMatches.some((m) => m.timerRunning);

  useEffect(() => {
    if (!anyTimerRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [anyTimerRunning]);

  const teamById = new Map(teams.map((t) => [t.id, t]));
  const openIdSet = new Set(activeMatches.map((m) => m.id));

  // Unopened matches sorted: live/tiebreak first, then scheduled, then completed
  const availableMatches = allMatches
    .filter((m) => !openIdSet.has(m.id))
    .sort((a, b) => {
      const rank = (s: Match['status']) =>
        s === 'live' || s === 'tiebreak' ? 0 : s === 'scheduled' ? 1 : 2;
      return rank(a.status) - rank(b.status);
    });

  const unopenedLiveCount = availableMatches.filter(
    (m) => m.status === 'live' || m.status === 'tiebreak'
  ).length;

  return (
    <div
      className={`no-print bg-white border border-[#E5E2D9] rounded-xl shadow-xs ${
        compact ? 'px-2 py-1.5 mb-2' : 'px-3 py-2 mb-3 sm:mb-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Back + Active Match Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 flex-1">
          <button
            type="button"
            onClick={onBackToFixtures}
            title="Back to All Fixtures"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-[#4B5867] hover:text-[#22364D] hover:bg-[#F2F0EA] rounded-lg shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fixtures</span>
          </button>

          <div className="h-5 w-px bg-[#E5E2D9] shrink-0" />

          {activeMatches.map((m) => {
            const t1 = teamById.get(m.team1Id);
            const t2 = teamById.get(m.team2Id);
            const isFocused = m.id === focusedMatchId;
            const isLive = m.status === 'live' || m.status === 'tiebreak';
            const rem = getLiveRemainingSeconds(m, nowMs);

            return (
              <div
                key={m.id}
                className={`inline-flex items-center rounded-lg border transition-colors shrink-0 ${
                  layout === 'split'
                    ? 'bg-[#EDF3F9] border-[#D5E2F0] text-[#22364D]'
                    : isFocused
                    ? 'bg-[#2D4561] border-[#2D4561] text-white'
                    : 'bg-[#FAF9F5] border-[#E5E2D9] text-[#3C4B5C] hover:bg-[#F2F0EA]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onFocusMatch(m.id)}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      m.timerRunning
                        ? 'bg-[#E58A54] animate-pulse'
                        : isLive
                        ? 'bg-[#C4963D]'
                        : m.status === 'completed'
                        ? 'bg-[#4E8B6E]'
                        : 'bg-[#9AA3AE]'
                    }`}
                  />
                  <span className="font-mono font-bold">{m.matchNo}</span>
                  <span className="opacity-85">
                    {t1?.shortCode || 'T1'}–{t2?.shortCode || 'T2'}
                  </span>
                  {m.status !== 'scheduled' && (
                    <span
                      className={`font-mono text-[11px] px-1.5 py-0.5 rounded tabular-nums ${
                        layout === 'tabs' && isFocused
                          ? 'bg-white/15 text-white'
                          : 'bg-[#ECEAE2] text-[#22364D]'
                      }`}
                    >
                      {m.team1TotalScore}:{m.team2TotalScore}
                    </span>
                  )}
                  {isLive && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        layout === 'tabs' && isFocused ? 'text-[#F4C49F]' : 'text-[#C96A3B]'
                      }`}
                    >
                      {formatClock(rem)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onCloseMatch(m.id)}
                  title={`Close ${m.matchNo} sheet`}
                  aria-label={`Close ${m.matchNo} sheet`}
                  className={`p-1.5 rounded-r-lg transition-colors cursor-pointer ${
                    layout === 'tabs' && isFocused
                      ? 'text-slate-300 hover:text-white hover:bg-white/10'
                      : 'text-[#7B8694] hover:text-[#22364D] hover:bg-[#E7E4DC]'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Right: Add Court Picker + Open All Live + Tabs/Split Toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          {unopenedLiveCount > 0 && (
            <button
              type="button"
              onClick={onOpenAllLive}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#A85932] bg-[#FBF1E8] hover:bg-[#F5E4D5] border border-[#EFD9C4] rounded-lg cursor-pointer whitespace-nowrap"
              title="Open all currently live matches side-by-side"
            >
              <Radio className="w-3.5 h-3.5 text-[#C96A3B]" />
              <span>+{unopenedLiveCount} Live</span>
            </button>
          )}

          {availableMatches.length > 0 && (
            <div className="relative inline-flex items-center">
              <Plus className="w-3.5 h-3.5 text-[#C96A3B] absolute left-2 pointer-events-none" />
              <select
                aria-label="Add another match to live workspace"
                value={pickerValue}
                onChange={(e) => {
                  const id = e.target.value;
                  if (id) {
                    const preferSplit = typeof window !== 'undefined' && window.innerWidth >= 1024;
                    onAddMatch(id, preferSplit);
                    setPickerValue('');
                  }
                }}
                className="pl-6 pr-2 py-1.5 text-xs font-semibold text-[#26303D] bg-[#FAF9F5] hover:bg-[#F2F0EA] border border-[#DCD8CD] rounded-lg cursor-pointer max-w-[150px] sm:max-w-[200px] truncate focus:outline-none focus:border-[#7B9BC2]"
              >
                <option value="">Add Match...</option>
                {availableMatches.map((m) => {
                  const t1 = teamById.get(m.team1Id)?.shortCode || 'T1';
                  const t2 = teamById.get(m.team2Id)?.shortCode || 'T2';
                  const tag =
                    m.status === 'live'
                      ? 'LIVE · '
                      : m.status === 'tiebreak'
                      ? 'TB · '
                      : m.status === 'completed'
                      ? 'FINAL · '
                      : '';
                  return (
                    <option key={m.id} value={m.id}>
                      {tag}
                      {m.matchNo}: {t1} vs {t2} ({m.court})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {activeMatches.length >= 2 && (
            <div className="inline-flex items-center p-0.5 bg-[#F2F0EA] border border-[#E5E2D9] rounded-lg">
              <button
                type="button"
                onClick={() => onChangeLayout('tabs')}
                title="Single focused court view (switch via tabs)"
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  layout === 'tabs'
                    ? 'bg-white text-[#22364D] shadow-xs'
                    : 'text-[#64707E] hover:text-[#22364D]'
                }`}
              >
                <Maximize2 className="w-3 h-3" />
                <span className="hidden sm:inline">Single</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeLayout('split')}
                title="Show active score sheets side-by-side"
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  layout === 'split'
                    ? 'bg-[#2D4561] text-white shadow-xs'
                    : 'text-[#64707E] hover:text-[#22364D]'
                }`}
              >
                <Columns2 className="w-3 h-3" />
                <span className="hidden sm:inline">Side-by-Side</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
