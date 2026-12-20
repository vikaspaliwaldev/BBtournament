import React, { useState } from 'react';
import { Download, Trash2, X } from 'lucide-react';
import { Tournament, TournamentFormat, TournamentStatus } from '../types/tournament';

interface Props {
  initial?: Tournament | null;
  onClose: () => void;
  onExportBackup?: () => void;
  onDelete?: () => Promise<void>;
  onSave: (data: {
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
    status: TournamentStatus;
  }) => Promise<void>;
}

export const TournamentModal: React.FC<Props> = ({
  initial,
  onClose,
  onExportBackup,
  onDelete,
  onSave,
}) => {
  const [name, setName] = useState(initial?.name || '7 PD Carnival 2026 — Basketball Shooting Challenge');
  const [edition, setEdition] = useState(initial?.edition || 'Carnival 2026');
  const [venue, setVenue] = useState(initial?.venue || '7 Plumeria Drive Full Basketball Court (Ring A & Ring B)');
  const [startDate, setStartDate] = useState(initial?.startDate || '2026-12-05');
  const [endDate, setEndDate] = useState(initial?.endDate || '2026-12-06');
  const [halfMins, setHalfMins] = useState(String(Math.round((initial?.halfDurationSeconds || 300) / 60)));
  const [winPoints, setWinPoints] = useState(String(initial?.winPoints ?? 2));
  const [lossPoints, setLossPoints] = useState(String(initial?.lossPoints ?? 0));
  const [format, setFormat] = useState<TournamentFormat>(initial?.format || 'swiss');
  const [swissRounds, setSwissRounds] = useState(String(initial?.swissRounds ?? 3));
  const [parallelCourts, setParallelCourts] = useState(String(initial?.parallelCourts ?? 2));
  const [dailyStartTime, setDailyStartTime] = useState(initial?.dailyStartTime || '07:30');
  const [slotDurationMinutes, setSlotDurationMinutes] = useState(String(initial?.slotDurationMinutes ?? 15));
  const [roundBreakMinutes, setRoundBreakMinutes] = useState(String(initial?.roundBreakMinutes ?? 10));
  const [status, setStatus] = useState<TournamentStatus>(initial?.status || 'upcoming');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Tournament name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({
        name: name.trim(),
        edition: edition.trim() || '2026',
        venue: venue.trim() || 'Main Court',
        startDate,
        endDate,
        halfDurationSeconds: Math.max(60, Math.min(1800, Math.round((Number(halfMins) || 5) * 60))),
        winPoints: Math.max(1, Math.min(10, Number(winPoints) || 2)),
        lossPoints: Math.max(0, Math.min(5, Number(lossPoints) || 0)),
        format,
        swissRounds: Math.max(1, Math.min(12, Math.round(Number(swissRounds) || 3))),
        parallelCourts: Math.max(1, Math.min(8, Math.round(Number(parallelCourts) || 2))),
        dailyStartTime: /^\d{2}:\d{2}$/.test(dailyStartTime) ? dailyStartTime : '07:30',
        slotDurationMinutes: Math.max(5, Math.min(60, Math.round(Number(slotDurationMinutes) || 15))),
        roundBreakMinutes: Math.max(0, Math.min(60, Math.round(Number(roundBreakMinutes) || 0))),
        status,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tournament.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#26303D]/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-[#E5E2D9] rounded-2xl w-full max-w-xl max-h-[92dvh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 border-b border-[#D5E2F0] bg-[#EDF3F9] text-[#22364D]">
          <h3 className="text-lg sm:text-xl font-bold tracking-tight">
            {initial ? 'Edit Tournament Details' : 'Create New Tournament'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#4B5867] hover:text-[#22364D] hover:bg-white/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-[#FAEDEE] border border-[#EACCD0] text-xs text-[#8E3C45] font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
              Tournament Name
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm text-[#26303D] bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30 focus:border-[#7B9BC2]"
              placeholder="e.g., 7 PD Carnival 2026 — Basketball Shooting Challenge"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
                Edition / Season
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-[#26303D] bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30 focus:border-[#7B9BC2]"
                placeholder="Carnival 2026"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
                Venue / Court
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-[#26303D] bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30 focus:border-[#7B9BC2]"
                placeholder="7 Plumeria Drive Sports Court"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-[#26303D] bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30 focus:border-[#7B9BC2]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
                End Date
              </label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-[#26303D] bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30 focus:border-[#7B9BC2]"
              />
            </div>
          </div>

          <div className="pt-1">
            <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
              Tournament Fixture Format
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFormat('round_robin')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  format === 'round_robin'
                    ? 'border-[#7B9BC2] bg-[#EDF3F9]'
                    : 'border-[#E5E2D9] hover:border-[#DCD8CD] bg-white'
                }`}
              >
                <div className="text-sm font-bold text-[#22364D]">Round-Robin (Groups)</div>
                <div className="text-[11px] text-[#64707E] mt-0.5">
                  Every team plays all others in its group, plus optional Knockout Semi-Finals & Final.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setFormat('swiss')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  format === 'swiss'
                    ? 'border-[#D9A782] bg-[#FBF1E8]'
                    : 'border-[#E5E2D9] hover:border-[#DCD8CD] bg-white'
                }`}
              >
                <div className="text-sm font-bold text-[#22364D]">Swiss System (Rounds)</div>
                <div className="text-[11px] text-[#64707E] mt-0.5">
                  Dynamic round-by-round pairings by score & Buchholz tiebreaker without rematches.
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
                Half Timer (min)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={halfMins}
                onChange={(e) => setHalfMins(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
                Win Points
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={winPoints}
                onChange={(e) => setWinPoints(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
                Loss Points
              </label>
              <input
                type="number"
                min={0}
                max={5}
                value={lossPoints}
                onChange={(e) => setLossPoints(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B5C] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TournamentStatus)}
                className="w-full px-2.5 py-2 text-sm border border-[#DCD8CD] rounded-lg bg-white text-[#26303D] focus:outline-none focus:border-[#7B9BC2]"
              >
                <option value="upcoming">Upcoming</option>
                <option value="live">Live</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-[#ECEAE2]">
            <div className="text-xs font-semibold text-[#3C4B5C] mb-2">
              Parallel Court & Swiss Day Schedule Settings
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Swiss Rounds
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={swissRounds}
                  onChange={(e) => setSwissRounds(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#DCD8CD] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Parallel Rings
                </label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={parallelCourts}
                  onChange={(e) => setParallelCourts(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#DCD8CD] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  value={dailyStartTime}
                  onChange={(e) => setDailyStartTime(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#DCD8CD] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Slot (min)
                </label>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={slotDurationMinutes}
                  onChange={(e) => setSlotDurationMinutes(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#DCD8CD] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#64707E] mb-1">
                  Break (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={roundBreakMinutes}
                  onChange={(e) => setRoundBreakMinutes(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#DCD8CD] rounded-lg"
                />
              </div>
            </div>
          </div>

          {initial && onExportBackup && (
            <div className="pt-2 border-t border-[#ECEAE2] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#FAF9F5] border border-[#E5E2D9] rounded-xl p-3.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#22364D]">Event Backup Snapshot</div>
                <div className="text-[11px] text-[#64707E]">
                  Download all teams, players, groups, and match scores as a JSON archive.
                </div>
              </div>
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#2D4561] bg-[#EDF3F9] hover:bg-[#E0EAF5] border border-[#D5E2F0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON Backup
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E5E2D9]">
            <div>
              {initial && onDelete && (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={async () => {
                        setDeleting(true);
                        setError('');
                        try {
                          await onDelete();
                          onClose();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to delete event.');
                          setConfirmDelete(false);
                        } finally {
                          setDeleting(false);
                        }
                      }}
                      className="px-3 py-2 text-xs font-bold text-white bg-[#A6444E] hover:bg-[#8E3C45] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                    >
                      {deleting ? 'Deleting...' : 'Confirm Delete Event'}
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-2 text-xs font-medium text-[#4B5867] hover:bg-[#F2F0EA] rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#8E3C45] hover:bg-[#FAEDEE] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Event
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-[#4B5867] hover:bg-[#F2F0EA] rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || deleting}
                className="px-5 py-2 text-sm font-semibold text-white bg-[#C96A3B] hover:bg-[#B2592E] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                {saving ? 'Saving...' : initial ? 'Save Changes' : 'Create Tournament'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
