import { Match, Player, Team, Tournament } from '../types/tournament';

/**
 * Published Google Cloud Always-Free / Spark & Blaze Free-Tier allowances
 * and conservative Pay-As-You-Go overage rates (USD).
 */
export const FIRESTORE_FREE_TIER = {
  readsPerDay: 50_000,
  writesPerDay: 20_000,
  deletesPerDay: 20_000,
  storageGiB: 1,
  egressGiBPerMonth: 10,
} as const;

export const FIRESTORE_PRICING_USD = {
  per100kReads: 0.06,
  per100kWrites: 0.18,
  per100kDeletes: 0.02,
  perGiBStorageMonth: 0.18,
  perGiBEgress: 0.12,
} as const;

export const CLOUD_RUN_FREE_TIER = {
  requestsPerMonth: 2_000_000,
  vCpuSecondsPerMonth: 180_000,
  memGiBSecondsPerMonth: 360_000,
  egressGiBPerMonth: 1,
} as const;

export const CLOUD_RUN_PRICING_USD = {
  perMillionRequests: 0.4,
  perVCpuSecond: 0.000024,
  perMemGiBSecond: 0.0000025,
  perGiBEgress: 0.12,
} as const;

export const USD_TO_INR_RATE = 85;
export const DEFAULT_TARGET_END_DATE = '2026-12-20';

export interface CostEstimateInputs {
  /** Target end date in YYYY-MM-DD format (default: 2026-12-20) */
  endDate: string;
  /** Projected total tournament matches (group + knockouts) */
  projectedMatches: number;
  /** Number of active tournament match days */
  tournamentDays: number;
  /** Peak concurrent spectators/players opening the app on match day */
  peakConcurrentViewers: number;
  /** Simultaneous PRISM Live / OBS stream overlays active during matches */
  activeOverlays: number;
  /** Average active streaming hours per tournament day */
  streamHoursPerDay: number;
  /** Whether to include 1 full pre-tournament dress-rehearsal test day */
  includeTestRound: boolean;
  /** Cloud Run minimum instances: 0 (scale-to-zero) vs 1 (always-on) */
  cloudRunMinInstances: 0 | 1;
  /** Approximate document count loaded per visitor session (teams + players + matches) */
  docsPerSessionLoad: number;
}

export interface UsageMetricRow {
  label: string;
  projected: number;
  freeTierLimit: number;
  unit: string;
  utilizationPct: number;
  exceedsFreeTier: boolean;
  billableUnits: number;
  estimatedUsd: number;
}

export interface CostEstimateResult {
  daysRemaining: number;
  tournamentDays: number;
  testDays: number;
  quietDays: number;
  endDateFormatted: string;
  firestore: {
    peakDayReads: number;
    peakDayWrites: number;
    totalPeriodReads: number;
    totalPeriodWrites: number;
    totalPeriodDeletes: number;
    storageMB: number;
    egressGB: number;
    peakDayReadsPct: number;
    peakDayWritesPct: number;
    storagePct: number;
    subtotalUsd: number;
    withinFreeTier: boolean;
    metrics: UsageMetricRow[];
  };
  cloudRun: {
    totalRequests: number;
    totalVCpuSeconds: number;
    totalMemGiBSeconds: number;
    egressGB: number;
    requestsPct: number;
    vCpuPct: number;
    memPct: number;
    egressPct: number;
    subtotalUsd: number;
    withinFreeTier: boolean;
    alwaysOnComparisonUsd: number;
    metrics: UsageMetricRow[];
  };
  totalUsd: number;
  totalInr: number;
  status: 'free' | 'low' | 'watch';
}

export function calculateDaysUntilDate(endDateIso: string, now: Date = new Date()): number {
  const parts = endDateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return 22;
  }
  const [year, month, day] = parts;
  const startMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endMidnight = new Date(year, month - 1, day);
  const diffMs = endMidnight.getTime() - startMidnight.getTime();
  // Inclusive of both today and the target date, clamped to at least 1 day
  const inclusiveDays = Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.min(365, inclusiveDays));
}

export function formatEndDateLabel(endDateIso: string): string {
  const parts = endDateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return 'Dec 20, 2026';
  }
  const [year, month, day] = parts;
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function deriveDefaultCostInputs(params: {
  tournaments: Tournament[];
  teams: Team[];
  players: Player[];
  matches: Match[];
  activeTournament: Tournament | null;
}): CostEstimateInputs {
  const { tournaments, teams, players, matches } = params;

  // Estimate total projected matches across active schedule + standard 4 knockout matches
  // (2 Semi-Finals + 3rd Place + Final) if not already scheduled.
  const hasKnockouts = matches.some(
    (m) =>
      m.stage === 'semifinal' ||
      m.stage === 'third_place' ||
      m.stage === 'final'
  );
  const activeEventProjected = Math.max(12, matches.length + (hasKnockouts ? 0 : 4));

  // If multiple tournament categories exist (e.g. Men's, Women's, Kids Carnival events),
  // scale default projection gently to represent the full Carnival weekend.
  const eventMultiplier = Math.max(1, Math.min(3, tournaments.length || 1));
  const projectedMatches =
    tournaments.length > 1
      ? Math.max(activeEventProjected, Math.round(activeEventProjected * eventMultiplier * 0.75))
      : activeEventProjected;

  // Approximate Firestore docs fetched on an initial visitor session
  const loadedDocs = Math.max(
    45,
    (tournaments.length || 1) + teams.length + players.length + matches.length + 6
  );

  return {
    endDate: DEFAULT_TARGET_END_DATE,
    projectedMatches,
    tournamentDays: 2,
    peakConcurrentViewers: 120,
    activeOverlays: 2,
    streamHoursPerDay: 6,
    includeTestRound: true,
    cloudRunMinInstances: 0,
    docsPerSessionLoad: loadedDocs,
  };
}

function computeCloudRunSubtotal(params: {
  daysRemaining: number;
  totalRequests: number;
  activeRequestsCpuSec: number;
  activeRequestsMemGiBSec: number;
  egressGB: number;
  minInstances: 0 | 1;
}) {
  const {
    daysRemaining,
    totalRequests,
    activeRequestsCpuSec,
    activeRequestsMemGiBSec,
    egressGB,
    minInstances,
  } = params;

  // Conservative: apply 1x monthly Always-Free allowance for windows <= 31 days
  const monthlyPeriods = Math.max(1, daysRemaining / 30);
  const freeRequests = Math.round(CLOUD_RUN_FREE_TIER.requestsPerMonth * monthlyPeriods);
  const freeVCpuSec = Math.round(CLOUD_RUN_FREE_TIER.vCpuSecondsPerMonth * monthlyPeriods);
  const freeMemGiBSec = Math.round(CLOUD_RUN_FREE_TIER.memGiBSecondsPerMonth * monthlyPeriods);
  const freeEgressGB = CLOUD_RUN_FREE_TIER.egressGiBPerMonth * monthlyPeriods;

  // 1 vCPU / 512 MiB container. If minInstances === 1, instance runs 24x7.
  const totalVCpuSeconds =
    minInstances === 1
      ? Math.max(activeRequestsCpuSec, daysRemaining * 86_400)
      : activeRequestsCpuSec;

  const totalMemGiBSeconds =
    minInstances === 1
      ? Math.max(activeRequestsMemGiBSec, daysRemaining * 86_400 * 0.5)
      : activeRequestsMemGiBSec;

  const billableRequests = Math.max(0, totalRequests - freeRequests);
  const billableVCpuSec = Math.max(0, totalVCpuSeconds - freeVCpuSec);
  const billableMemGiBSec = Math.max(0, totalMemGiBSeconds - freeMemGiBSec);
  const billableEgressGB = Math.max(0, egressGB - freeEgressGB);

  const requestsUsd = (billableRequests / 1_000_000) * CLOUD_RUN_PRICING_USD.perMillionRequests;
  const vCpuUsd = billableVCpuSec * CLOUD_RUN_PRICING_USD.perVCpuSecond;
  const memUsd = billableMemGiBSec * CLOUD_RUN_PRICING_USD.perMemGiBSecond;
  const egressUsd = billableEgressGB * CLOUD_RUN_PRICING_USD.perGiBEgress;

  const subtotalUsd = requestsUsd + vCpuUsd + memUsd + egressUsd;

  return {
    freeRequests,
    freeVCpuSec,
    freeMemGiBSec,
    freeEgressGB,
    totalVCpuSeconds,
    totalMemGiBSeconds,
    billableRequests,
    billableVCpuSec,
    billableMemGiBSec,
    billableEgressGB,
    requestsUsd,
    vCpuUsd,
    memUsd,
    egressUsd,
    subtotalUsd,
  };
}

export function estimateGcpCosts(
  inputs: CostEstimateInputs,
  now: Date = new Date()
): CostEstimateResult {
  const daysRemaining = calculateDaysUntilDate(inputs.endDate, now);
  const tournamentDays = Math.max(1, Math.min(daysRemaining, Math.round(inputs.tournamentDays)));
  const testDays = inputs.includeTestRound && daysRemaining > tournamentDays ? 1 : 0;
  const quietDays = Math.max(0, daysRemaining - tournamentDays - testDays);

  const projectedMatches = Math.max(1, Math.round(inputs.projectedMatches));
  const viewers = Math.max(5, Math.round(inputs.peakConcurrentViewers));
  const overlays = Math.max(0, Math.round(inputs.activeOverlays));
  const streamHours = Math.max(0, inputs.streamHoursPerDay);
  const docsPerLoad = Math.max(25, Math.round(inputs.docsPerSessionLoad));

  // --- 1. CLOUD FIRESTORE PROJECTION ---
  // Each 7-a-side match averages ~130 Firestore writes:
  // lineup/toss (3) + ~100 shot marks + round/clock controls (20) + sign-off/tiebreak (7)
  const WRITES_PER_MATCH = 130;
  const matchesPerTournamentDay = Math.ceil(projectedMatches / tournamentDays);
  const scoringWritesPerMatchDay = matchesPerTournamentDay * WRITES_PER_MATCH;

  // BroadcastOverlayView pings /overlayHeartbeats/{channelId} every 12 seconds while live
  const heartbeatWritesPerOverlayDay = Math.round((streamHours * 3600) / 12);
  const overlayWritesPerMatchDay = overlays * heartbeatWritesPerOverlayDay;

  const peakDayWrites = scoringWritesPerMatchDay + overlayWritesPerMatchDay;

  // Peak match-day reads:
  // (a) Initial full tournament load per visitor session (assume ~1.6 sessions/reloads per peak viewer)
  const initialLoadReadsPerMatchDay = Math.round(viewers * 1.6 * docsPerLoad);
  // (b) Real-time onSnapshot fan-out: active live-tracking viewers (~45% of peak concurrent) + overlays + 3 scorers
  const activeListeners = Math.round(viewers * 0.45) + overlays + 3;
  const liveDeltaReadsPerMatchDay = scoringWritesPerMatchDay * activeListeners;
  // (c) Admin checking Stream Health modal occasionally (~150 reads/day)
  const healthMonitorReads = overlays > 0 ? 150 : 0;

  const peakDayReads =
    initialLoadReadsPerMatchDay + liveDeltaReadsPerMatchDay + healthMonitorReads;

  // Pre-tournament dress rehearsal day (if enabled)
  const testMatches = Math.max(4, Math.round(projectedMatches * 0.35));
  const testDayWrites =
    testMatches * WRITES_PER_MATCH +
    overlays * Math.round((Math.min(3, streamHours) * 3600) / 12);
  const testDayReads =
    Math.round(18 * docsPerLoad) + testMatches * WRITES_PER_MATCH * (12 + overlays);

  // Quiet non-match days (checking schedule, rosters, rules)
  const quietDayReads = Math.round(Math.max(400, docsPerLoad * 6));
  const quietDayWrites = 45;

  const totalPeriodReads =
    peakDayReads * tournamentDays + testDayReads * testDays + quietDayReads * quietDays;
  const totalPeriodWrites =
    peakDayWrites * tournamentDays + testDayWrites * testDays + quietDayWrites * quietDays;
  const totalPeriodDeletes = Math.round(projectedMatches * 4 + (inputs.includeTestRound ? 60 : 10));

  // Daily free-tier overages summed per day type
  const billableReadsPerMatchDay = Math.max(0, peakDayReads - FIRESTORE_FREE_TIER.readsPerDay);
  const billableWritesPerMatchDay = Math.max(0, peakDayWrites - FIRESTORE_FREE_TIER.writesPerDay);
  const billableReadsTestDay = Math.max(0, testDayReads - FIRESTORE_FREE_TIER.readsPerDay);
  const billableWritesTestDay = Math.max(0, testDayWrites - FIRESTORE_FREE_TIER.writesPerDay);
  const billableReadsQuietDay = Math.max(0, quietDayReads - FIRESTORE_FREE_TIER.readsPerDay);
  const billableWritesQuietDay = Math.max(0, quietDayWrites - FIRESTORE_FREE_TIER.writesPerDay);

  const totalBillableReads =
    billableReadsPerMatchDay * tournamentDays +
    billableReadsTestDay * testDays +
    billableReadsQuietDay * quietDays;

  const totalBillableWrites =
    billableWritesPerMatchDay * tournamentDays +
    billableWritesTestDay * testDays +
    billableWritesQuietDay * quietDays;

  const firestoreReadsUsd = (totalBillableReads / 100_000) * FIRESTORE_PRICING_USD.per100kReads;
  const firestoreWritesUsd = (totalBillableWrites / 100_000) * FIRESTORE_PRICING_USD.per100kWrites;

  // Storage: ~3 KB per doc across tournaments, teams, players, matches + indexes (tiny vs 1 GiB)
  const storageMB = Math.max(1.2, Number(((docsPerLoad * 3.2 + projectedMatches * 8) / 1024).toFixed(1)));
  const storageGiB = storageMB / 1024;
  const billableStorageGiB = Math.max(0, storageGiB - FIRESTORE_FREE_TIER.storageGiB);
  const firestoreStorageUsd = billableStorageGiB * FIRESTORE_PRICING_USD.perGiBStorageMonth;

  // Firestore network egress (~1.4 KB avg payload per read)
  const firestoreEgressGB = Number(((totalPeriodReads * 1.4) / (1024 * 1024)).toFixed(3));
  const billableFsEgressGB = Math.max(
    0,
    firestoreEgressGB - FIRESTORE_FREE_TIER.egressGiBPerMonth * Math.max(1, daysRemaining / 30)
  );
  const firestoreEgressUsd = billableFsEgressGB * FIRESTORE_PRICING_USD.perGiBEgress;

  const firestoreSubtotalUsd =
    firestoreReadsUsd + firestoreWritesUsd + firestoreStorageUsd + firestoreEgressUsd;

  const peakDayReadsPct = (peakDayReads / FIRESTORE_FREE_TIER.readsPerDay) * 100;
  const peakDayWritesPct = (peakDayWrites / FIRESTORE_FREE_TIER.writesPerDay) * 100;
  const storagePct = (storageGiB / FIRESTORE_FREE_TIER.storageGiB) * 100;

  const firestoreMetrics: UsageMetricRow[] = [
    {
      label: 'Peak Match-Day Reads',
      projected: peakDayReads,
      freeTierLimit: FIRESTORE_FREE_TIER.readsPerDay,
      unit: 'reads/day',
      utilizationPct: peakDayReadsPct,
      exceedsFreeTier: peakDayReads > FIRESTORE_FREE_TIER.readsPerDay,
      billableUnits: totalBillableReads,
      estimatedUsd: firestoreReadsUsd,
    },
    {
      label: 'Peak Match-Day Writes',
      projected: peakDayWrites,
      freeTierLimit: FIRESTORE_FREE_TIER.writesPerDay,
      unit: 'writes/day',
      utilizationPct: peakDayWritesPct,
      exceedsFreeTier: peakDayWrites > FIRESTORE_FREE_TIER.writesPerDay,
      billableUnits: totalBillableWrites,
      estimatedUsd: firestoreWritesUsd,
    },
    {
      label: 'Database Storage',
      projected: storageMB,
      freeTierLimit: 1024,
      unit: 'MB',
      utilizationPct: storagePct,
      exceedsFreeTier: storageGiB > FIRESTORE_FREE_TIER.storageGiB,
      billableUnits: billableStorageGiB,
      estimatedUsd: firestoreStorageUsd,
    },
  ];

  // --- 2. GOOGLE CLOUD RUN PROJECTION ---
  // Cloud Run serves the React SPA bundle, static assets, and /api/overlay/heartbeat fallback relay.
  // Match day: ~14 HTTP requests per visitor session + overlay heartbeat relay pings
  const matchDayRequests =
    Math.round(viewers * 2.2 * 14) + overlays * Math.round((streamHours * 3600) / 12);
  const testDayRequests = Math.round(25 * 14) + overlays * 450;
  const quietDayRequests = 120;

  const totalRequests =
    matchDayRequests * tournamentDays +
    testDayRequests * testDays +
    quietDayRequests * quietDays;

  // Request-driven container execution time (avg ~140 ms per request, 1 vCPU / 512 MiB RAM,
  // plus cold-start / keep-warm tail of ~20% overhead during active match hours)
  const activeRequestsCpuSec = Math.round(totalRequests * 0.14 + tournamentDays * streamHours * 180);
  const activeRequestsMemGiBSec = Math.round(activeRequestsCpuSec * 0.5);

  // Cloud Run static bundle + API egress: ~420 KB transferred per fresh visitor session (cached on reload)
  const totalSessions = Math.round(viewers * 1.5 * tournamentDays + 20 * testDays + 8 * quietDays);
  const cloudRunEgressGB = Number(((totalSessions * 0.42) / 1024).toFixed(3));

  const crSelected = computeCloudRunSubtotal({
    daysRemaining,
    totalRequests,
    activeRequestsCpuSec,
    activeRequestsMemGiBSec,
    egressGB: cloudRunEgressGB,
    minInstances: inputs.cloudRunMinInstances,
  });

  const crAlwaysOnComparison = computeCloudRunSubtotal({
    daysRemaining,
    totalRequests,
    activeRequestsCpuSec,
    activeRequestsMemGiBSec,
    egressGB: cloudRunEgressGB,
    minInstances: 1,
  });

  const requestsPct = (totalRequests / crSelected.freeRequests) * 100;
  const vCpuPct = (crSelected.totalVCpuSeconds / crSelected.freeVCpuSec) * 100;
  const memPct = (crSelected.totalMemGiBSeconds / crSelected.freeMemGiBSec) * 100;
  const egressPct = (cloudRunEgressGB / crSelected.freeEgressGB) * 100;

  const cloudRunMetrics: UsageMetricRow[] = [
    {
      label: 'HTTP & Relay Requests',
      projected: totalRequests,
      freeTierLimit: crSelected.freeRequests,
      unit: 'requests',
      utilizationPct: requestsPct,
      exceedsFreeTier: crSelected.billableRequests > 0,
      billableUnits: crSelected.billableRequests,
      estimatedUsd: crSelected.requestsUsd,
    },
    {
      label: 'Container vCPU Usage',
      projected: crSelected.totalVCpuSeconds,
      freeTierLimit: crSelected.freeVCpuSec,
      unit: 'vCPU-sec',
      utilizationPct: vCpuPct,
      exceedsFreeTier: crSelected.billableVCpuSec > 0,
      billableUnits: crSelected.billableVCpuSec,
      estimatedUsd: crSelected.vCpuUsd,
    },
    {
      label: 'Memory (512 MiB)',
      projected: crSelected.totalMemGiBSeconds,
      freeTierLimit: crSelected.freeMemGiBSec,
      unit: 'GiB-sec',
      utilizationPct: memPct,
      exceedsFreeTier: crSelected.billableMemGiBSec > 0,
      billableUnits: crSelected.billableMemGiBSec,
      estimatedUsd: crSelected.memUsd,
    },
    {
      label: 'Outbound Data Egress',
      projected: cloudRunEgressGB,
      freeTierLimit: Number(crSelected.freeEgressGB.toFixed(2)),
      unit: 'GiB',
      utilizationPct: egressPct,
      exceedsFreeTier: crSelected.billableEgressGB > 0,
      billableUnits: crSelected.billableEgressGB,
      estimatedUsd: crSelected.egressUsd,
    },
  ];

  const totalUsd = Number((firestoreSubtotalUsd + crSelected.subtotalUsd).toFixed(2));
  const totalInr = Math.round(totalUsd * USD_TO_INR_RATE);

  const status: 'free' | 'low' | 'watch' =
    totalUsd < 0.01 ? 'free' : totalUsd <= 5 ? 'low' : 'watch';

  return {
    daysRemaining,
    tournamentDays,
    testDays,
    quietDays,
    endDateFormatted: formatEndDateLabel(inputs.endDate),
    firestore: {
      peakDayReads,
      peakDayWrites,
      totalPeriodReads,
      totalPeriodWrites,
      totalPeriodDeletes,
      storageMB,
      egressGB: firestoreEgressGB,
      peakDayReadsPct,
      peakDayWritesPct,
      storagePct,
      subtotalUsd: Number(firestoreSubtotalUsd.toFixed(2)),
      withinFreeTier: firestoreSubtotalUsd < 0.01,
      metrics: firestoreMetrics,
    },
    cloudRun: {
      totalRequests,
      totalVCpuSeconds: crSelected.totalVCpuSeconds,
      totalMemGiBSeconds: crSelected.totalMemGiBSeconds,
      egressGB: cloudRunEgressGB,
      requestsPct,
      vCpuPct,
      memPct,
      egressPct,
      subtotalUsd: Number(crSelected.subtotalUsd.toFixed(2)),
      withinFreeTier: crSelected.subtotalUsd < 0.01,
      alwaysOnComparisonUsd: Number(crAlwaysOnComparison.subtotalUsd.toFixed(2)),
      metrics: cloudRunMetrics,
    },
    totalUsd,
    totalInr,
    status,
  };
}
