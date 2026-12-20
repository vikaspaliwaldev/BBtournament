import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Calendar,
  CheckCircle2,
  Cloud,
  Database,
  Info,
  RotateCcw,
  Server,
  ShieldCheck,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { Match, Player, Team, Tournament } from '../types/tournament';
import {
  CostEstimateInputs,
  deriveDefaultCostInputs,
  estimateGcpCosts,
  FIRESTORE_FREE_TIER,
  UsageMetricRow,
} from '../lib/gcpCostEstimator';

interface Props {
  tournaments: Tournament[];
  activeTournament: Tournament | null;
  teams: Team[];
  players: Player[];
  matches: Match[];
  onClose: () => void;
}

function formatCompact(value: number, unit: string): string {
  if (unit === 'GiB' || unit === 'MB') {
    return `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${unit}`;
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (value >= 10_000) {
    return `${(value / 1_000).toFixed(1)}k`;
  }
  return value.toLocaleString('en-US');
}

function formatUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

const MetricBar: React.FC<{ row: UsageMetricRow }> = ({ row }) => {
  const clampedPct = Math.min(100, Math.max(0, row.utilizationPct));
  const isOver = row.exceedsFreeTier;
  const isNear = !isOver && row.utilizationPct >= 75;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-[#3C4B5C]">{row.label}</span>
        <span className="tabular-nums text-[#586573]">
          <strong className={isOver ? 'text-[#7F5E1E]' : 'text-[#22364D]'}>
            {formatCompact(row.projected, row.unit)}
          </strong>{' '}
          <span className="text-[#7B8694]">/ {formatCompact(row.freeTierLimit, row.unit)} free</span>
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-[#EFECE4] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            isOver
              ? 'bg-[#C98D43]'
              : isNear
              ? 'bg-[#D6B06C]'
              : 'bg-[#5B9579]'
          }`}
          style={{ width: `${Math.max(clampedPct, row.projected > 0 ? 2 : 0)}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[11px] text-[#64707E]">
        <span>
          {row.utilizationPct.toFixed(row.utilizationPct < 1 ? 2 : 0)}% of free tier
        </span>
        {isOver ? (
          <span className="font-medium text-[#7F5E1E] tabular-nums">
            +{formatUsd(row.estimatedUsd)} est. overage
          </span>
        ) : (
          <span className="text-[#2E624A] font-medium">Within free tier ($0.00)</span>
        )}
      </div>
    </div>
  );
};

export const CloudCostSummaryModal: React.FC<Props> = ({
  tournaments,
  activeTournament,
  teams,
  players,
  matches,
  onClose,
}) => {
  const defaults = useMemo(
    () =>
      deriveDefaultCostInputs({
        tournaments,
        activeTournament,
        teams,
        players,
        matches,
      }),
    [tournaments, activeTournament, teams, players, matches]
  );

  const [inputs, setInputs] = useState<CostEstimateInputs>(defaults);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const estimate = useMemo(() => estimateGcpCosts(inputs), [inputs]);

  const handleReset = () => {
    setInputs(defaults);
  };

  const verdictStyles =
    estimate.status === 'free'
      ? {
          wrap: 'bg-[#EAF3EE] border-[#CCE0D4] text-[#2E624A]',
          badge: 'bg-white/80 text-[#2E624A] border-[#CCE0D4]',
          badgeText: 'Inside GCP Free Tier',
          Icon: CheckCircle2,
        }
      : estimate.status === 'low'
      ? {
          wrap: 'bg-[#FCF6E6] border-[#EBDCBA] text-[#7F5E1E]',
          badge: 'bg-white/80 text-[#7F5E1E] border-[#EBDCBA]',
          badgeText: 'Low Overage Expected',
          Icon: Info,
        }
      : {
          wrap: 'bg-[#FAEDEE] border-[#EACCD0] text-[#8E3C45]',
          badge: 'bg-white/80 text-[#8E3C45] border-[#EACCD0]',
          badgeText: 'Review Configuration',
          Icon: AlertTriangle,
        };

  const VerdictIcon = verdictStyles.Icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#26303D]/45 backdrop-blur-[2px] p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-cost-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-xl border border-[#E5E2D9] overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#EDF3F9] text-[#22364D] border-b border-[#D5E2F0] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-white border border-[#D5E2F0] text-[#3B7A5E] shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="cloud-cost-modal-title"
                  className="text-base sm:text-lg font-bold tracking-tight truncate"
                >
                  GCP Cloud Run &amp; Firestore Cost Summary
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2E624A]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Admin Only
                </span>
              </div>
              <p className="text-xs text-[#586573] mt-0.5 truncate">
                Projected usage through {estimate.endDateFormatted} ({estimate.daysRemaining} days
                remaining) against GCP Always-Free limits
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close GCP Cost Summary"
            className="p-1.5 rounded-lg text-[#4B5867] hover:text-[#22364D] hover:bg-white/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {/* Top Cost Verdict Banner */}
          <div
            className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${verdictStyles.wrap}`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${verdictStyles.badge}`}
                >
                  <VerdictIcon className="w-3.5 h-3.5" />
                  {verdictStyles.badgeText}
                </span>
                <span className="text-xs opacity-80">
                  Window: {estimate.daysRemaining} days ({estimate.tournamentDays} match{' '}
                  {estimate.tournamentDays === 1 ? 'day' : 'days'}
                  {estimate.testDays > 0 ? ' + 1 test round' : ''} + {estimate.quietDays} quiet{' '}
                  {estimate.quietDays === 1 ? 'day' : 'days'})
                </span>
              </div>
              <p className="text-xs sm:text-sm opacity-90 leading-relaxed max-w-2xl">
                {estimate.status === 'free'
                  ? `Projected Firestore and Cloud Run usage stays comfortably within Google Cloud's free-tier limits through ${estimate.endDateFormatted}.`
                  : inputs.cloudRunMinInstances === 1
                  ? `Running Cloud Run with an always-on instance (min-instances = 1) exceeds the monthly free vCPU/memory allowance. Switch back to scale-to-zero (0) to cut Cloud Run cost to $0.00.`
                  : `Peak match-day real-time viewers slightly exceed Firestore's 50,000 free daily reads, resulting in a very small Blaze pay-as-you-go overage.`}
              </p>
            </div>

            <div className="sm:text-right shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-current/15">
              <div className="text-[11px] uppercase tracking-wider font-semibold opacity-75">
                Estimated Total Until {estimate.endDateFormatted}
              </div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight mt-0.5">
                {formatUsd(estimate.totalUsd)}
              </div>
              <div className="text-xs font-medium opacity-80 tabular-nums">
                Approx. ₹{estimate.totalInr.toLocaleString('en-IN')} INR
              </div>
            </div>
          </div>

          {/* Interactive Scenario Controls */}
          <div className="rounded-xl border border-[#E5E2D9] bg-[#FAF9F5] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-[#22364D]">
                  Projected Usage Assumptions
                </h3>
                <p className="text-xs text-[#64707E]">
                  Pre-filled from your loaded event schedule ({teams.length} teams, {players.length}{' '}
                  players, {matches.length} scheduled matches). Adjust to test peak scenarios.
                </p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#3C4B5C] bg-white hover:bg-[#F2F0EA] border border-[#DCD8CD] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Target End Date */}
              <label className="block space-y-1">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#3C4B5C]">
                  <Calendar className="w-3.5 h-3.5 text-[#64707E]" />
                  Target End Date
                </span>
                <input
                  type="date"
                  value={inputs.endDate}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      endDate: e.target.value || defaults.endDate,
                    }))
                  }
                  className="w-full rounded-lg border border-[#DCD8CD] bg-white px-2.5 py-1.5 text-xs font-medium text-[#26303D] focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30"
                />
              </label>

              {/* Total Matches */}
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-xs font-semibold text-[#3C4B5C]">
                  <span>Projected Matches</span>
                  <span className="text-[11px] font-normal text-[#64707E]">
                    across {inputs.tournamentDays}d
                  </span>
                </span>
                <input
                  type="number"
                  min={1}
                  max={250}
                  value={inputs.projectedMatches}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      projectedMatches: Math.max(1, Math.min(250, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-full rounded-lg border border-[#DCD8CD] bg-white px-2.5 py-1.5 text-xs font-medium text-[#26303D] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30"
                />
              </label>

              {/* Peak Concurrent Viewers */}
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-xs font-semibold text-[#3C4B5C]">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-[#64707E]" />
                    Peak Live Viewers
                  </span>
                  <span className="tabular-nums text-[#2D4561] font-bold">
                    {inputs.peakConcurrentViewers}
                  </span>
                </span>
                <input
                  type="range"
                  min={10}
                  max={500}
                  step={10}
                  value={inputs.peakConcurrentViewers}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      peakConcurrentViewers: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#2D4561] cursor-pointer mt-1.5"
                />
              </label>

              {/* Active Stream Overlays */}
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-xs font-semibold text-[#3C4B5C]">
                  <span className="inline-flex items-center gap-1">
                    <Tv className="w-3.5 h-3.5 text-[#64707E]" />
                    PRISM Overlays
                  </span>
                  <span className="tabular-nums text-[#2D4561] font-bold">
                    {inputs.activeOverlays} {inputs.activeOverlays === 1 ? 'stream' : 'streams'}
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={1}
                  value={inputs.activeOverlays}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      activeOverlays: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#2D4561] cursor-pointer mt-1.5"
                />
              </label>
            </div>

            {/* Toggles Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E2D9] bg-white px-3 py-2 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#22364D]">
                    Include 1× Test Round
                  </div>
                  <div className="text-[11px] text-[#64707E]">
                    Pre-event dress rehearsal day
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={inputs.includeTestRound}
                  onChange={(e) =>
                    setInputs((prev) => ({ ...prev, includeTestRound: e.target.checked }))
                  }
                  className="w-4 h-4 rounded accent-[#2D4561] cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E2D9] bg-white px-3 py-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#22364D]">
                    Match Days
                  </div>
                  <div className="text-[11px] text-[#64707E]">
                    Active tournament days
                  </div>
                </div>
                <select
                  value={inputs.tournamentDays}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      tournamentDays: Number(e.target.value),
                    }))
                  }
                  className="rounded-md border border-[#DCD8CD] bg-[#FAF9F5] px-2 py-1 text-xs font-semibold text-[#26303D] cursor-pointer"
                >
                  {[1, 2, 3, 4, 5, 7].map((d) => (
                    <option key={d} value={d}>
                      {d} {d === 1 ? 'day' : 'days'}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E2D9] bg-white px-3 py-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#22364D] flex items-center gap-1">
                    <Server className="w-3.5 h-3.5 text-[#64707E]" />
                    Cloud Run Scaling
                  </div>
                  <div className="text-[11px] text-[#64707E]">
                    {inputs.cloudRunMinInstances === 0
                      ? 'Scale-to-zero (Recommended)'
                      : 'Always-on (min-instances = 1)'}
                  </div>
                </div>
                <div className="inline-flex rounded-md border border-[#E5E2D9] bg-[#F2F0EA] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setInputs((prev) => ({ ...prev, cloudRunMinInstances: 0 }))
                    }
                    className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer transition-colors ${
                      inputs.cloudRunMinInstances === 0
                        ? 'bg-[#2D4561] text-white'
                        : 'text-[#64707E] hover:text-[#22364D]'
                    }`}
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInputs((prev) => ({ ...prev, cloudRunMinInstances: 1 }))
                    }
                    className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer transition-colors ${
                      inputs.cloudRunMinInstances === 1
                        ? 'bg-[#7F5E1E] text-white'
                        : 'text-[#64707E] hover:text-[#22364D]'
                    }`}
                  >
                    1
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Two Service Breakdown Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Cloud Firestore Card */}
            <div className="rounded-xl border border-[#E5E2D9] bg-white p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-[#EAF3EE] text-[#2E624A] border border-[#CCE0D4]">
                      <Database className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-[#22364D]">Cloud Firestore</h4>
                      <p className="text-[11px] text-[#64707E]">
                        Daily reset: {FIRESTORE_FREE_TIER.readsPerDay.toLocaleString()} reads /{' '}
                        {FIRESTORE_FREE_TIER.writesPerDay.toLocaleString()} writes
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold text-[#22364D] tabular-nums">
                      {formatUsd(estimate.firestore.subtotalUsd)}
                    </div>
                    <div className="text-[11px] text-[#64707E]">
                      {estimate.firestore.withinFreeTier ? 'Free tier' : 'Est. overage'}
                    </div>
                  </div>
                </div>

                <div className="space-y-3.5">
                  {estimate.firestore.metrics.map((row) => (
                    <MetricBar key={row.label} row={row} />
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#ECEAE2] grid grid-cols-3 gap-2 text-center bg-[#FAF9F5] rounded-lg p-2.5">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#64707E] font-semibold">
                    Total Reads
                  </div>
                  <div className="text-xs font-bold text-[#22364D] tabular-nums mt-0.5">
                    {formatCompact(estimate.firestore.totalPeriodReads, 'reads')}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#64707E] font-semibold">
                    Total Writes
                  </div>
                  <div className="text-xs font-bold text-[#22364D] tabular-nums mt-0.5">
                    {formatCompact(estimate.firestore.totalPeriodWrites, 'writes')}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#64707E] font-semibold">
                    Est. Egress
                  </div>
                  <div className="text-xs font-bold text-[#22364D] tabular-nums mt-0.5">
                    {estimate.firestore.egressGB.toFixed(2)} GiB
                  </div>
                </div>
              </div>
            </div>

            {/* Google Cloud Run Card */}
            <div className="rounded-xl border border-[#E5E2D9] bg-white p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-[#EDF3F9] text-[#2D4561] border border-[#D5E2F0]">
                      <Cloud className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-[#22364D]">Google Cloud Run</h4>
                      <p className="text-[11px] text-[#64707E]">
                        Monthly free: 2M req · 180k vCPU-s · 360k GiB-s
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold text-[#22364D] tabular-nums">
                      {formatUsd(estimate.cloudRun.subtotalUsd)}
                    </div>
                    <div className="text-[11px] text-[#64707E]">
                      {estimate.cloudRun.withinFreeTier ? 'Free tier' : 'Est. overage'}
                    </div>
                  </div>
                </div>

                <div className="space-y-3.5">
                  {estimate.cloudRun.metrics.map((row) => (
                    <MetricBar key={row.label} row={row} />
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#ECEAE2] rounded-lg bg-[#FAF9F5] p-2.5 text-xs text-[#586573] flex items-center justify-between gap-2">
                <span>
                  {inputs.cloudRunMinInstances === 0
                    ? 'Scale-to-zero active: pays $0 when idle.'
                    : 'Always-on active: billed 24×7 while idle.'}
                </span>
                {inputs.cloudRunMinInstances === 0 && (
                  <span className="text-[11px] font-semibold text-[#2E624A] shrink-0">
                    Saves ~{formatUsd(estimate.cloudRun.alwaysOnComparisonUsd)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Free-Tier Safeguards */}
          <div className="rounded-xl border border-[#E5E2D9] bg-[#FAF9F5] p-4 space-y-2">
            <h4 className="text-xs font-bold text-[#22364D]">
              Cost Safeguards Through {estimate.endDateFormatted}
            </h4>
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-[#586573]">
              <li className="rounded-lg bg-white border border-[#E5E2D9] p-2.5">
                <strong className="text-[#22364D] block mb-0.5">Keep min-instances = 0</strong>
                Let Cloud Run scale to zero overnight and between match days to stay inside the
                monthly Always-Free compute allowance.
              </li>
              <li className="rounded-lg bg-white border border-[#E5E2D9] p-2.5">
                <strong className="text-[#22364D] block mb-0.5">Close Unused Overlays</strong>
                Each live PRISM overlay writes a heartbeat every 12s (~300 writes/hr). Close test
                browser tabs when not actively streaming.
              </li>
              <li className="rounded-lg bg-white border border-[#E5E2D9] p-2.5">
                <strong className="text-[#22364D] block mb-0.5">Set a $5 Billing Alert</strong>
                In GCP Billing, configure email alerts at 50% and 100% of a $5 budget so you are
                notified instantly if spectator traffic spikes.
              </li>
            </ul>
            <p className="text-[11px] text-[#7B8694] pt-1">
              Estimates use published Google Cloud Always-Free quotas and standard Pay-As-You-Go
              rates ($0.06/100k Firestore reads, $0.18/100k writes; Cloud Run Tier-1 pricing; ₹85 =
              $1 reference). Actual billing depends on region, caching, and live spectator behavior.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
