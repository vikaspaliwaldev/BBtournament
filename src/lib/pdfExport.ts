import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getMaxPointsPerTeam, getShotColumns, isKidsTournament } from '../types/tournament';
import type { Group, Match, Player, ScoreRow, Team, Tournament } from '../types/tournament';
import {
  buildEventDayTimetable,
  computePlayerLeaderboard,
  computeRowStats,
  computeStandings,
  computeTeamTableTotals,
  computeTournamentAwards,
  formatMinutesTo12Hour,
  isKnockoutStage,
  parseHHMMToMinutes,
} from './scoring';

const NAVY: [number, number, number] = [27, 54, 93];
const ORANGE: [number, number, number] = [234, 88, 12];
const SLATE_900: [number, number, number] = [15, 23, 42];
const SLATE_600: [number, number, number] = [71, 85, 105];
const SLATE_400: [number, number, number] = [148, 163, 184];
const SLATE_100: [number, number, number] = [241, 245, 249];
const SLATE_50: [number, number, number] = [248, 250, 252];

function slugifyFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'tournament'
  );
}

function triggerPdfDownload(doc: jsPDF, filename: string): void {
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const typed = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return typeof typed.lastAutoTable?.finalY === 'number' ? typed.lastAutoTable.finalY : fallbackY;
}

function drawReportMasthead(
  doc: jsPDF,
  params: {
    tournament: Tournament;
    reportTitle: string;
    subtitle: string;
    metaPairs: Array<{ label: string; value: string }>;
  }
): number {
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 14;
  let y = 14;

  // Top accent bar
  doc.setFillColor(...NAVY);
  doc.rect(marginX, y, pageW - marginX * 2, 2.2, 'F');
  doc.setFillColor(...ORANGE);
  doc.rect(marginX, y, 42, 2.2, 'F');
  y += 6.5;

  // Organization kicker & timestamp
  const timestamp = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...ORANGE);
  doc.text('7PD SPORTS COMMITTEE  |  OFFICIAL TOURNAMENT REPORT', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_600);
  doc.text(`Generated: ${timestamp}`, pageW - marginX, y, { align: 'right' });
  y += 6;

  // Main title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...SLATE_900);
  doc.text(params.reportTitle, marginX, y);
  y += 5.5;

  // Tournament & subtitle
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text(params.tournament.name, marginX, y);
  if (params.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_600);
    doc.text(params.subtitle, pageW - marginX, y, { align: 'right' });
  }
  y += 4.5;

  // Meta strip box
  const stripH = 11;
  doc.setFillColor(...SLATE_100);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, pageW - marginX * 2, stripH, 1.5, 1.5, 'FD');

  const cols = Math.max(1, params.metaPairs.length);
  const colW = (pageW - marginX * 2 - 6) / cols;
  params.metaPairs.forEach((item, idx) => {
    const x = marginX + 3 + idx * colW;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_600);
    doc.text(item.label.toUpperCase(), x, y + 4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_900);
    doc.text(item.value, x, y + 8.6, { maxWidth: colW - 2 });
  });

  return y + stripH + 6;
}

function drawSectionHeading(doc: jsPDF, y: number, title: string, rightMeta?: string): number {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  if (y > pageH - 42) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  doc.text(title, marginX, y);
  if (rightMeta) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_600);
    doc.text(rightMeta, pageW - marginX, y, { align: 'right' });
  }
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.line(marginX, y + 1.8, pageW - marginX, y + 1.8);
  return y + 5.5;
}

function drawSignOffFooter(doc: jsPDF, startY: number, footnote: string): void {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  let y = startY + 6;

  if (y > pageH - 44) {
    doc.addPage();
    y = 20;
  }

  // Footnote
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_600);
  const noteLines = doc.splitTextToSize(footnote, pageW - marginX * 2) as string[];
  doc.text(noteLines, marginX, y);
  y += noteLines.length * 3.6 + 10;

  // 3-column organizer sign-off lines
  const usableW = pageW - marginX * 2;
  const gap = 10;
  const colW = (usableW - gap * 2) / 3;
  const labels = [
    ['Tournament Coordinator', 'Name & Signature'],
    ['Chief Referee / Scoring Judge', 'Name & Signature'],
    ['Verification Date & Time', '7PD Sports Committee Official Seal'],
  ];

  doc.setDrawColor(...SLATE_400);
  doc.setLineWidth(0.35);
  labels.forEach(([title, sub], idx) => {
    const x = marginX + idx * (colW + gap);
    doc.line(x, y, x + colW, y);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_900);
    doc.text(title, x, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_600);
    doc.text(sub, x, y + 7.5);
  });

  // Page numbers & branding on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_600);
    doc.text(
      '7PD Sports Committee  |  7 Plumeria Drive Carnival 2026  |  Unite. Play. Thrive.',
      marginX,
      pageH - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  }
}

// ==================== 1. PRINTABLE MATCH-DAY SCHEDULE & FIXTURES PDF ====================

export function exportSchedulePdf(params: {
  tournament: Tournament;
  groups: Group[];
  teams: Team[];
  matches: Match[];
  scheduleOverrides?: {
    dateStr?: string;
    dailyStartTime?: string;
    totalRounds?: number;
    parallelCourts?: number;
    slotDurationMinutes?: number;
    roundBreakMinutes?: number;
  };
}): void {
  const { tournament, groups, teams, matches, scheduleOverrides } = params;
  const isSwiss = tournament.format === 'swiss';
  const dateStr = scheduleOverrides?.dateStr || tournament.startDate || '2026-12-05';
  const startTime = scheduleOverrides?.dailyStartTime || tournament.dailyStartTime || '07:30';
  const totalRounds = scheduleOverrides?.totalRounds || tournament.swissRounds || 3;
  const parallelCourts = scheduleOverrides?.parallelCourts || tournament.parallelCourts || 2;
  const slotDur = scheduleOverrides?.slotDurationMinutes || tournament.slotDurationMinutes || 15;
  const breakDur = scheduleOverrides?.roundBreakMinutes ?? tournament.roundBreakMinutes ?? 10;

  const teamById = new Map(teams.map((t) => [t.id, t]));
  const startMin = parseHHMMToMinutes(startTime, 450);
  const startTime12h = formatMinutesTo12Hour(startMin);
  const reportTime12h = formatMinutesTo12Hour(Math.max(0, startMin - 15));

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = drawReportMasthead(doc, {
    tournament,
    reportTitle: 'Official Match Schedule & Fixtures',
    subtitle: isSwiss
      ? `${totalRounds}-Round Swiss Format | ${parallelCourts} Parallel Rings`
      : 'Round-Robin & Knockout Schedule',
    metaPairs: [
      { label: 'Event Date', value: dateStr },
      { label: 'Start / Report', value: `${startTime12h} (Report ${reportTime12h})` },
      { label: 'Court Setup', value: `${parallelCourts} Parallel Rings (${slotDur}m / ${breakDur}m)` },
      { label: 'Teams / Matches', value: `${teams.length} Teams  |  ${matches.length} Fixtures` },
    ],
  });

  // 1. Full Event-Day Parallel Court Timetable (Swiss Format)
  if (isSwiss) {
    const timetable = buildEventDayTimetable({
      dateStr,
      dailyStartTime: startTime,
      totalRounds,
      teamCount: Math.max(2, teams.length),
      parallelCourts,
      slotDurationMinutes: slotDur,
      roundBreakMinutes: breakDur,
    });

    y = drawSectionHeading(
      doc,
      y,
      `Event-Day Parallel Court Timetable (${dateStr})`,
      `1 Full Basketball Court = Ring A & Ring B`
    );

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: {
        fillColor: NAVY,
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
        cellPadding: 2.4,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: SLATE_900,
        cellPadding: 2.4,
      },
      alternateRowStyles: {
        fillColor: SLATE_50,
      },
      head: [['Round', 'Time Window', 'Parallel Waves (Ring A & Ring B)', 'Matches', 'Draw Format']],
      body: timetable.map((plan) => [
        `Swiss Round ${plan.roundNumber}`,
        `${plan.startTimeLabel} - ${plan.endTimeLabel}`,
        plan.waves
          .map(
            (w) =>
              `Wave ${w.waveNumber} (${w.timeLabel}): ${w.courts
                .map((c) => c.replace('Court 1 - ', ''))
                .join(' + ')}`
          )
          .join('\n'),
        String(plan.matchesCount),
        `${plan.roundNumber === 1 ? 'Random Draw' : 'Same-Points Random'}${
          plan.hasBye ? ' + 1 Bye' : ''
        }`,
      ]),
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 26 },
        1: { cellWidth: 33 },
        3: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
        4: { cellWidth: 34 },
      },
    });

    y = getLastTableY(doc, y + 20) + 7;
  }

  // 2. Participating Teams Overview (especially valuable before Round 1 is drawn)
  if (matches.length === 0 && teams.length > 0) {
    y = drawSectionHeading(doc, y, `Registered Participating Teams (${teams.length})`);
    const rows: string[][] = [];
    for (let i = 0; i < teams.length; i += 2) {
      const left = teams[i];
      const right = teams[i + 1];
      rows.push([
        String(i + 1),
        `${left.name} (${left.shortCode})`,
        left.captainName || '—',
        right ? String(i + 2) : '',
        right ? `${right.name} (${right.shortCode})` : '',
        right ? right.captainName || '—' : '',
      ]);
    }

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: {
        fillColor: SLATE_100,
        textColor: SLATE_900,
        fontSize: 8,
        fontStyle: 'bold',
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: SLATE_900,
        cellPadding: 2.2,
      },
      head: [['#', 'Team', 'Captain', '#', 'Team', 'Captain']],
      body: rows,
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        3: { halign: 'center', cellWidth: 9 },
      },
    });

    y = getLastTableY(doc, y + 20) + 7;
  }

  // 3. Scheduled & Completed Match Fixtures grouped by Round or Group
  const sections: Array<{ title: string; subtitle: string; items: Match[] }> = [];
  if (isSwiss || groups.length === 0) {
    const roundNums = Array.from(
      new Set(matches.filter((m) => !isKnockoutStage(m.stage)).map((m) => m.roundNumber || 1))
    ).sort((a, b) => a - b);

    for (const r of roundNums) {
      const items = matches.filter(
        (m) => !isKnockoutStage(m.stage) && (m.roundNumber || 1) === r
      );
      if (items.length > 0) {
        sections.push({
          title: isSwiss ? `Swiss Round ${r} Fixtures` : `Round ${r} Fixtures`,
          subtitle: `${items.length} fixture${items.length === 1 ? '' : 's'}`,
          items,
        });
      }
    }
  } else {
    for (const g of groups) {
      const items = matches.filter((m) => !isKnockoutStage(m.stage) && m.groupId === g.id);
      if (items.length > 0) {
        sections.push({
          title: `${g.name} Fixtures`,
          subtitle: `${items.length} fixture${items.length === 1 ? '' : 's'}`,
          items,
        });
      }
    }
    const ungrouped = matches.filter((m) => !isKnockoutStage(m.stage) && !m.groupId);
    if (ungrouped.length > 0) {
      sections.push({
        title: 'League Fixtures',
        subtitle: `${ungrouped.length} fixture${ungrouped.length === 1 ? '' : 's'}`,
        items: ungrouped,
      });
    }
  }

  const koItems = matches.filter((m) => isKnockoutStage(m.stage));
  if (koItems.length > 0) {
    sections.push({
      title: 'Knockout & Championship Stage',
      subtitle: `${koItems.length} match${koItems.length === 1 ? '' : 'es'}`,
      items: koItems,
    });
  }

  for (const sec of sections) {
    y = drawSectionHeading(doc, y, sec.title, sec.subtitle);

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: {
        fillColor: SLATE_100,
        textColor: SLATE_900,
        fontSize: 7.5,
        fontStyle: 'bold',
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
        cellPadding: 2.2,
      },
      bodyStyles: {
        fontSize: 7.8,
        textColor: SLATE_900,
        cellPadding: 2.2,
      },
      alternateRowStyles: {
        fillColor: SLATE_50,
      },
      head: [['Match', 'Date & Time', 'Court / Ring', 'Team 1', 'Score', 'Team 2', 'Status']],
      body: sec.items.map((m) => {
        const isBye = Boolean(m.isBye || m.team2Id === '__BYE__');
        const isDoubleDq = Boolean(m.isDoubleDisqualification);
        const t1 = teamById.get(m.team1Id);
        const t2 = isBye ? undefined : teamById.get(m.team2Id);
        const t1Won = m.status === 'completed' && m.winnerTeamId === m.team1Id;
        const t2Won = m.status === 'completed' && m.winnerTeamId === m.team2Id;
        const scoreCell = isBye
          ? 'BYE'
          : isDoubleDq
          ? 'DQ'
          : m.walkoverReason
          ? 'W/O'
          : m.status === 'scheduled'
          ? '____ - ____'
          : `${m.team1TotalScore} - ${m.team2TotalScore}`;
        const statusCell = isBye
          ? 'BYE'
          : isDoubleDq
          ? 'DOUBLE DQ'
          : m.walkoverReason
          ? 'WALKOVER'
          : m.status === 'completed'
          ? 'FINAL'
          : m.status === 'live'
          ? 'LIVE'
          : 'SCHED';

        return [
          m.matchNo,
          m.scheduledAt,
          m.court,
          `${t1?.name || 'Team 1'}${t1Won ? ' (W)' : ''}`,
          scoreCell,
          `${isBye ? 'BYE' : t2?.name || 'Team 2'}${t2Won ? ' (W)' : ''}`,
          statusCell,
        ];
      }),
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 18 },
        1: { cellWidth: 32 },
        2: { cellWidth: 28 },
        4: { halign: 'center', fontStyle: 'bold', cellWidth: 20 },
        6: { halign: 'center', fontStyle: 'bold', cellWidth: 18 },
      },
    });

    y = getLastTableY(doc, y + 20) + 7;
  }

  drawSignOffFooter(
    doc,
    y,
    `Reporting Rule: All teams must report courtside 15 minutes before their scheduled wave (${reportTime12h} for Wave 1). Failure to report on time results in an official Bye/Walkover (+${tournament.winPoints} pts) awarded to the opponent. Standings order: Match Winning Points > Point Difference > Accuracy %.`
  );

  const slug = slugifyFilename(tournament.name);
  triggerPdfDownload(doc, `${slug}_schedule_${dateStr}.pdf`);
}

// ==================== 2. OFFICIAL STANDINGS & MVP REPORT PDF ====================

export function exportStandingsPdf(params: {
  tournament: Tournament;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
}): void {
  const { tournament, groups, teams, players, matches } = params;
  const isSwiss = tournament.format === 'swiss';
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const completedCount = matches.filter((m) => m.status === 'completed').length;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = drawReportMasthead(doc, {
    tournament,
    reportTitle: 'Official Standings & MVP Report',
    subtitle: isSwiss ? 'Swiss System Points Table' : 'Group Standings & Qualification',
    metaPairs: [
      { label: 'Event Date', value: tournament.startDate || '2026-12-05' },
      { label: 'Venue', value: tournament.venue || 'Main Basketball Court' },
      { label: 'Teams', value: String(teams.length) },
      { label: 'Matches Completed', value: `${completedCount} / ${matches.length}` },
    ],
  });

  // 1. Points Tables
  const pools =
    isSwiss || groups.length === 0
      ? [
          {
            name: isSwiss ? 'Swiss Tournament Standings' : 'Overall Standings Table',
            rows: computeStandings(teams, matches, tournament, false),
          },
        ]
      : groups.map((g) => ({
          name: g.name,
          rows: computeStandings(
            teams.filter((t) => t.groupId === g.id),
            matches.filter((m) => m.groupId === g.id),
            tournament,
            false
          ),
        }));

  for (const pool of pools) {
    y = drawSectionHeading(doc, y, pool.name, `${pool.rows.length} Teams`);

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: {
        fillColor: NAVY,
        textColor: [255, 255, 255],
        fontSize: 7.5,
        fontStyle: 'bold',
        cellPadding: 2.2,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: SLATE_900,
        cellPadding: 2.2,
      },
      alternateRowStyles: {
        fillColor: SLATE_50,
      },
      head: [
        [
          '#',
          'Team',
          'Code',
          'P',
          'W',
          'L',
          isSwiss ? 'BH' : 'TB',
          'PF',
          'PA',
          'Diff',
          'Acc %',
          'PTS',
        ],
      ],
      body: pool.rows.map((r, idx) => [
        String(idx + 1),
        r.team.name,
        r.team.shortCode,
        String(r.played),
        String(r.won),
        String(r.lost),
        String(isSwiss ? r.buchholz : r.tieBreakWins),
        String(r.pointsFor),
        String(r.pointsAgainst),
        r.pointDiff > 0 ? `+${r.pointDiff}` : String(r.pointDiff),
        `${r.accuracyPct}%`,
        String(r.tournamentPoints),
      ]),
      columnStyles: {
        0: { halign: 'center', fontStyle: 'bold', cellWidth: 9 },
        2: { halign: 'center', cellWidth: 14 },
        3: { halign: 'center', cellWidth: 10 },
        4: { halign: 'center', cellWidth: 10 },
        5: { halign: 'center', cellWidth: 10 },
        6: { halign: 'center', cellWidth: 11 },
        7: { halign: 'center', cellWidth: 12 },
        8: { halign: 'center', cellWidth: 12 },
        9: { halign: 'center', cellWidth: 13 },
        10: { halign: 'center', cellWidth: 14 },
        11: { halign: 'center', fontStyle: 'bold', cellWidth: 13 },
      },
    });

    y = getLastTableY(doc, y + 20) + 7;
  }

  // 2. Knockout Stage Results (if any)
  const koMatches = matches.filter((m) => isKnockoutStage(m.stage));
  if (koMatches.length > 0) {
    y = drawSectionHeading(doc, y, 'Knockout Bracket & Championship Results');
    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: {
        fillColor: SLATE_100,
        textColor: SLATE_900,
        fontSize: 7.5,
        fontStyle: 'bold',
      },
      bodyStyles: { fontSize: 8, textColor: SLATE_900, cellPadding: 2.2 },
      head: [['Stage', 'Match', 'Team 1', 'Score', 'Team 2', 'Winner']],
      body: koMatches.map((m) => {
        const t1 = teamById.get(m.team1Id);
        const t2 = teamById.get(m.team2Id);
        const winner = m.winnerTeamId ? teamById.get(m.winnerTeamId)?.name || 'Winner' : 'Pending';
        return [
          m.stageLabel || m.stage.toUpperCase(),
          m.matchNo,
          t1?.name || 'TBD',
          m.status === 'scheduled' ? 'vs' : `${m.team1TotalScore} - ${m.team2TotalScore}`,
          t2?.name || 'TBD',
          winner,
        ];
      }),
      columnStyles: {
        3: { halign: 'center', fontStyle: 'bold' },
      },
    });
    y = getLastTableY(doc, y + 18) + 7;
  }

  // 3. Tournament Awards & Top Shooters
  const isKids = isKidsTournament(tournament);
  const maxTeamPts = getMaxPointsPerTeam(tournament);
  const awards = computeTournamentAwards(players, teams, matches, tournament);
  const leaderboard = computePlayerLeaderboard(players, teams, matches, tournament).filter((p) => p.attempts > 0);
  const secondaryLeader = isKids ? awards.twoPointKing : awards.threePointKing;

  y = drawSectionHeading(doc, y, 'Tournament Awards & Top Shooting Leaders');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: SLATE_100,
      textColor: SLATE_900,
      fontSize: 7.5,
      fontStyle: 'bold',
    },
    bodyStyles: { fontSize: 8, textColor: SLATE_900, cellPadding: 2.2 },
    head: [['Award Category', 'Leader / Winner', 'Team', 'Headline Metric']],
    body: [
      [
        'Golden Arm (Top Scorer)',
        awards.goldenArm?.playerName || 'Pending',
        awards.goldenArm ? `${awards.goldenArm.teamName} (${awards.goldenArm.teamCode})` : '—',
        awards.goldenArm
          ? `${awards.goldenArm.points} pts (${awards.goldenArm.shotsMade}/${awards.goldenArm.attempts})`
          : '—',
      ],
      [
        isKids ? '2-Point Leader' : '3-Point Leader',
        secondaryLeader?.playerName || 'Pending',
        secondaryLeader
          ? `${secondaryLeader.teamName} (${secondaryLeader.teamCode})`
          : '—',
        secondaryLeader
          ? isKids
            ? `${secondaryLeader.twoPointersMade} x 2PT`
            : `${secondaryLeader.threePointersMade} x 3PT`
          : '—',
      ],
      [
        'Sharpshooter (Best Accuracy)',
        awards.sharpShooter?.playerName || 'Pending',
        awards.sharpShooter
          ? `${awards.sharpShooter.teamName} (${awards.sharpShooter.teamCode})`
          : '—',
        awards.sharpShooter
          ? `${awards.sharpShooter.accuracyPct}% (${awards.sharpShooter.shotsMade}/${awards.sharpShooter.attempts})`
          : '—',
      ],
      [
        'Best Team Half Score',
        awards.bestTeamHalf?.teamName || 'Pending',
        awards.bestTeamHalf?.teamCode || '—',
        awards.bestTeamHalf
          ? `${awards.bestTeamHalf.score} / ${maxTeamPts} (${awards.bestTeamHalf.matchNo})`
          : '—',
      ],
    ],
  });

  y = getLastTableY(doc, y + 18) + 6;

  if (leaderboard.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: {
        fillColor: NAVY,
        textColor: [255, 255, 255],
        fontSize: 7.5,
        fontStyle: 'bold',
      },
      bodyStyles: { fontSize: 7.8, textColor: SLATE_900, cellPadding: 2 },
      alternateRowStyles: { fillColor: SLATE_50 },
      head: [
        isKids
          ? ['#', 'Player', 'Team', 'MP', 'FT', '1P', '2P', 'Made/Att', 'Acc %', 'PTS']
          : ['#', 'Player', 'Team', 'MP', 'FT', '1P', '2P', '3P', 'Made/Att', 'Acc %', 'PTS'],
      ],
      body: leaderboard.slice(0, 25).map((p, idx) =>
        isKids
          ? [
              String(idx + 1),
              p.playerName,
              p.teamCode,
              String(p.matchesPlayed),
              String(p.freeThrowsMade),
              String(p.onePointersMade),
              String(p.twoPointersMade),
              `${p.shotsMade}/${p.attempts}`,
              `${p.accuracyPct}%`,
              String(p.points),
            ]
          : [
              String(idx + 1),
              p.playerName,
              p.teamCode,
              String(p.matchesPlayed),
              String(p.freeThrowsMade),
              String(p.onePointersMade),
              String(p.twoPointersMade),
              String(p.threePointersMade),
              `${p.shotsMade}/${p.attempts}`,
              `${p.accuracyPct}%`,
              String(p.points),
            ]
      ),
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        [isKids ? 9 : 10]: { halign: 'center', fontStyle: 'bold' },
      },
    });
    y = getLastTableY(doc, y + 20) + 4;
  }

  const tieBreakerText =
    'Standings order: Match Winning Points > Point Difference > Accuracy %.';

  drawSignOffFooter(
    doc,
    y,
    `Official Standings Rules: Win = ${tournament.winPoints} pts, Loss = ${tournament.lossPoints} pts. ${tieBreakerText}`
  );

  const slug = slugifyFilename(tournament.name);
  triggerPdfDownload(doc, `${slug}_standings_${tournament.startDate || '2026'}.pdf`);
}

// ==================== 3. BEGINNER'S SWISS FORMAT, POINTS, STANDINGS & LEADERBOARD GUIDE PDF ====================

function drawCalloutBox(
  doc: jsPDF,
  y: number,
  title: string,
  body: string,
  accent: [number, number, number] = ORANGE
): number {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const boxW = pageW - marginX * 2;
  const textLines = doc.splitTextToSize(body, boxW - 10) as string[];
  const boxH = 9 + textLines.length * 3.8 + 3;

  if (y + boxH > pageH - 20) {
    doc.addPage();
    y = 18;
  }

  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, boxW, boxH, 1.5, 1.5, 'FD');

  doc.setFillColor(...accent);
  doc.rect(marginX, y, 2.2, boxH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_900);
  doc.text(title, marginX + 5.5, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_600);
  doc.text(textLines, marginX + 5.5, y + 10);

  return y + boxH + 5;
}

export function exportSwissGuidePdf(): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;

  // Custom Masthead for Handbook
  let y = 14;
  doc.setFillColor(...NAVY);
  doc.rect(marginX, y, pageW - marginX * 2, 2.4, 'F');
  doc.setFillColor(...ORANGE);
  doc.rect(marginX, y, 48, 2.4, 'F');
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...ORANGE);
  doc.text('7PD SPORTS COMMITTEE  |  OFFICIAL PLAYER & SPECTATOR HANDBOOK', marginX, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_600);
  doc.text('7 PD Carnival 2026 - Basketball Shooting', pageW - marginX, y, { align: 'right' });
  y += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(...SLATE_900);
  doc.text('Swiss Format, Points & Standings Guide', marginX, y);
  y += 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text(
    'A simple, step-by-step guide for first-time players, captains, parents & spectators',
    marginX,
    y
  );
  y += 5;

  // Carnival 2026 Event Quick Facts Box
  const stripH = 12;
  doc.setFillColor(...SLATE_100);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, pageW - marginX * 2, stripH, 1.5, 1.5, 'FD');

  const metaCols = [
    { label: "MEN'S EVENT (05 DEC)", value: '12 Teams | 3 Swiss Rounds | 7:30 AM' },
    { label: "WOMEN'S EVENT (06 DEC)", value: '10 Teams | 3 Swiss Rounds | 7:30 AM' },
    { label: "KID'S EVENT (06 DEC)", value: '7 Teams | 3 Swiss Rounds | 10:15 AM' },
  ];
  const metaW = (pageW - marginX * 2 - 6) / 3;
  metaCols.forEach((m, idx) => {
    const x = marginX + 3 + idx * metaW;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_600);
    doc.text(m.label, x, y + 4.3);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE_900);
    doc.text(m.value, x, y + 9.2);
  });
  y += stripH + 6.5;

  // ==================== SECTION 1: WHAT IS SWISS FORMAT? ====================
  y = drawSectionHeading(doc, y, '1. What Is the Swiss Tournament Format?', 'Simple Plain-English Overview');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_900);
  const introText =
    'In a normal Knockout tournament, one unlucky loss sends your team home immediately. In a full Round-Robin, every team must play every other team, which takes too many hours. The Swiss Format gives you the best of both worlds: EVERY team plays ALL scheduled rounds (no early elimination!), and every round matches you against a team with a similar win-loss record so games stay exciting, fair, and fast.';
  const introLines = doc.splitTextToSize(introText, pageW - marginX * 2) as string[];
  doc.text(introLines, marginX, y);
  y += introLines.length * 4 + 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.3,
    },
    bodyStyles: {
      fontSize: 7.9,
      textColor: SLATE_900,
      cellPadding: 2.3,
    },
    alternateRowStyles: { fillColor: SLATE_50 },
    head: [['Swiss Rule', 'How It Works on Match Day']],
    body: [
      [
        'Round 1: Random Draw',
        'Before Round 1 starts, organizers randomly jumble all registered teams and pair them up. Nobody is seeded by wing name or alphabet.',
      ],
      [
        'Round 2+: Equal Points Play Each Other',
        'Once a round finishes, teams with the SAME Tournament Points are grouped together and randomly paired (e.g., 2-pt winners face other 2-pt winners; 0-pt teams face other 0-pt teams).',
      ],
      [
        'No Rematches Allowed',
        'You will never be paired against a team you have already played earlier in the Swiss rounds.',
      ],
      [
        'Strict Round Completion Gate',
        'The next round is ONLY drawn after every single match of the current round is finished (or resolved by Bye/Walkover).',
      ],
      [
        '2 Parallel Rings (1 Full Court)',
        'Because this is a shooting tournament, 2 matches run side-by-side on Court 1 - Ring A and Court 1 - Ring B, cutting total wait time in half.',
      ],
      [
        'Odd Number of Teams (Official Bye)',
        "If an event has an odd number of teams (such as 7 teams in Kid's), 1 team rests each round and receives an Official Bye (+2 win pts). No team gets a second Bye before all other teams have had one.",
      ],
      [
        'No-Show / Late Reporting (Walkover)',
        'Teams must report 15 minutes before their wave. If a team fails to report, the present opponent receives an immediate Bye / Walkover win (+2 pts) so the schedule stays on time.',
      ],
      [
        '3 Swiss Rounds per Event',
        "The entire tournament runs in Swiss format, with 3 rounds of fixtures in every event (Men's, Women's & Kid's).",
      ],
      [
        'Full 50-Shot / 5-Min Quota',
        'Both teams must complete their 50-shot or 5-minute time quota (whichever finishes first) in Swiss rounds. This may not be required in knockout rounds at later stages.',
      ],
      [
        'Match Official Instructions',
        'All players, captains, feeders, and spectators must follow every instruction provided by the match officials at all times.',
      ],
      [
        'Forbidden Pairs (Optional)',
        'Organizers may configure forbidden pairs (for example, preventing two teams from the same wing from meeting during Swiss rounds).',
      ],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 50 },
    },
  });

  y = getLastTableY(doc, y + 30) + 5;

  y = drawCalloutBox(
    doc,
    y,
    'Quick Example: How 4 Teams Move Through 2 Swiss Rounds',
    'Round 1 (Random Draw, all teams at 0 pts): Wing A beats Wing B -> Wing A has 2 pts, Wing B has 0 pts. Wing C beats Wing D -> Wing C has 2 pts, Wing D has 0 pts.   |   Round 2 (Same-Points Pairing): Winners Wing A (2 pts) vs Wing C (2 pts) play each other; Wing B (0 pts) vs Wing D (0 pts) play each other. Everyone plays every round against a fair opponent!',
    ORANGE
  );

  // ==================== PAGE 2: MATCH SCORING & TOURNAMENT POINT SYSTEM ====================
  doc.addPage();
  y = 18;

  y = drawSectionHeading(doc, y, '2. Match Scoring System (How Shooting Points Work)', 'Max 85 Points Per Team');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_900);
  const matchIntro =
    'Each match consists of 2 halves of 5 minutes (running clock). One team shoots in the 1st Half, and the other team shoots in the 2nd Half (decided by a coin toss). Each team fields 5 shooters, and every shooter gets exactly 10 shots (50 team shots total).';
  const matchLines = doc.splitTextToSize(matchIntro, pageW - marginX * 2) as string[];
  doc.text(matchLines, marginX, y);
  y += matchLines.length * 4 + 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.3,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: SLATE_900,
      cellPadding: 2.3,
    },
    alternateRowStyles: { fillColor: SLATE_50 },
    head: [['Court Zone', 'Shots / Player', 'Points / Made Shot', 'Max / Player', 'Max / Team (5 Players)']],
    body: [
      ['Free Throw Line (FT)', '2 shots', '1 point', '2 pts', '10 pts'],
      ['Inside Green Key (1P)', '3 shots (different spots)', '1 point', '3 pts', '15 pts'],
      ['Mid-Range / Outside Key (2P)', "3 shots (5 shots in Kid's)", '2 points', "6 pts (10 in Kid's)", "30 pts (50 in Kid's)"],
      ["Outside 3-Point Arc (3P - Men/Women)", "2 shots (Replaced by 2P in Kid's)", '3 points', "6 pts (N/A Kid's)", "30 pts (N/A Kid's)"],
      ['TOTAL PER HALF', '10 shots / player', '1 to 3 points', "17 pts (15 Kid's)", "85 pts (75 Kid's)"],
    ],
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center', fontStyle: 'bold' },
      4: { halign: 'center', fontStyle: 'bold' },
    },
    didParseCell(hookData) {
      if (hookData.section === 'body' && hookData.row.index === 4) {
        hookData.cell.styles.fillColor = SLATE_100;
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  y = getLastTableY(doc, y + 30) + 5;

  y = drawCalloutBox(
    doc,
    y,
    'What Happens If a Match Ends in a Tie? (Sudden-Death Tie-Breaker)',
    'If both teams finish with the exact same shooting score after their 5-minute halves (for example, 38 - 38), each of the 5 players from both teams takes 1 additional tie-break shot (1, 2, or 3 pts depending on chosen zone). The team with the higher combined bonus score wins the match! Bonus points are added to the match total and the winner earns +1 in the Tie-Break Wins (TB) column.',
    NAVY
  );

  // ==================== SECTION 3: TOURNAMENT POINTS SYSTEM ====================
  y = drawSectionHeading(doc, y, '3. Tournament Points Table System', 'Win = 2 Pts  |  Loss = 0 Pts');

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.3,
    },
    bodyStyles: {
      fontSize: 7.9,
      textColor: SLATE_900,
      cellPadding: 2.3,
    },
    alternateRowStyles: { fillColor: SLATE_50 },
    head: [['Match Outcome', 'Tournament Pts', 'Effect on Standings & Tie-Breakers']],
    body: [
      [
        'Regular Match Win',
        '+2 Points',
        'Counts as +1 Played, +1 Won. Your shooting score adds to Points For (PF), opponent score adds to Points Against (PA), and Accuracy % updates.',
      ],
      [
        'Tie-Break Win',
        '+2 Points',
        'Same +2 Tournament Points as a regular win, plus +1 recorded in Tie-Break Wins (TB).',
      ],
      [
        'Match Loss',
        '0 Points',
        'Counts as +1 Played, +1 Lost. Every basket you scored STILL counts toward your PF, Point Diff, and Player Awards — never give up!',
      ],
      [
        'Official Swiss Bye (Odd Team)',
        '+2 Points',
        'Counts as +1 Played, +1 Won, +1 Bye. Does NOT penalize your shooting accuracy or Point Diff.',
      ],
      [
        'Walkover (Opponent No-Show)',
        '+2 Pts (Winner) / 0 Pts (No-Show)',
        'Present team wins immediately with +2 pts; absent team receives a loss (0 pts) and the tournament moves on without delay.',
      ],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 46 },
      1: { halign: 'center', fontStyle: 'bold', cellWidth: 34 },
    },
  });

  y = getLastTableY(doc, y + 30) + 7;

  // ==================== SECTION 4: READING THE STANDINGS TABLE ====================
  y = drawSectionHeading(doc, y, '4. How to Read Every Column in the Standings Table');

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: SLATE_100,
      textColor: SLATE_900,
      fontSize: 7.8,
      fontStyle: 'bold',
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      cellPadding: 2.1,
    },
    bodyStyles: {
      fontSize: 7.8,
      textColor: SLATE_900,
      cellPadding: 2.1,
    },
    alternateRowStyles: { fillColor: SLATE_50 },
    head: [['Column', 'Full Name', 'Plain-English Meaning']],
    body: [
      ['#', 'Rank', 'Current position in the tournament. Top 4 teams qualify for Semi-Finals (when Knockout is played).'],
      ['P', 'Played', 'Total completed matches (including any Official Swiss Bye or Walkover).'],
      ['W / L', 'Won / Lost', 'Total matches won and lost.'],
      ['BH', 'Buchholz Score', 'Strength-of-schedule tie-breaker: the sum of Tournament Points of every opponent you played. Higher BH = tougher opponents!'],
      ['TB', 'Tie-Break Wins', 'Number of matches won via the 5-player sudden-death tie-breaker.'],
      ['PF', 'Points For', 'Total shooting points your team scored across all completed matches.'],
      ['PA', 'Points Against', 'Total shooting points scored by your opponents against you.'],
      ['Diff', 'Point Differential', 'Points For minus Points Against (PF - PA). Positive (+18) means you outscored opponents overall.'],
      ['Acc %', 'Accuracy %', 'Percentage of shots converted (Total Shots Made divided by Total Shots Attempted).'],
      ['PTS', 'Tournament Points', 'Primary ranking score (Win = 2 pts, Loss = 0 pts).'],
    ],
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
      1: { fontStyle: 'bold', cellWidth: 36 },
    },
  });

  // ==================== PAGE 3: TIE-BREAKERS, KNOCKOUTS & LEADERBOARD AWARDS ====================
  doc.addPage();
  y = 18;

  y = drawSectionHeading(doc, y, '5. Tie-Breaker Ladder (When Two Teams Have Equal Points)');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_900);
  const tbIntro =
    'In a 3-round Swiss tournament, several teams will often finish with the same Tournament Points (for example, 4 points each). The app automatically ranks tied teams strictly in this 5-step order:';
  const tbLines = doc.splitTextToSize(tbIntro, pageW - marginX * 2) as string[];
  doc.text(tbLines, marginX, y);
  y += tbLines.length * 4 + 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.3,
    },
    bodyStyles: {
      fontSize: 7.9,
      textColor: SLATE_900,
      cellPadding: 2.3,
    },
    alternateRowStyles: { fillColor: SLATE_50 },
    head: [['Priority', 'Metric', 'Why It Is Used & Simple Example']],
    body: [
      [
        'Step 1',
        'Match Winning Points (PTS)',
        'More match wins always rank higher (e.g., 6 pts beats 4 pts).',
      ],
      [
        'Step 2',
        'Point Difference (Diff)',
        'If Match Winning Points are tied, the team with the larger net scoring margin (PF - PA) ranks higher.',
      ],
      [
        'Step 3',
        'Shooting Accuracy %',
        'If Match Winning Points and Point Difference are still tied, the team with the higher percentage of made shots out of total attempts ranks higher.',
      ],
    ],
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold', cellWidth: 18 },
      1: { fontStyle: 'bold', cellWidth: 42 },
    },
  });

  y = getLastTableY(doc, y + 30) + 5;

  y = drawCalloutBox(
    doc,
    y,
    'Knockout Qualification (Optional Semi-Finals & Grand Final)',
    'After all Swiss rounds finish, the Top 4 ranked teams on the final Standings Table can advance to Knockouts: Semi-Final 1 (Seed #1 vs Seed #4) and Semi-Final 2 (Seed #2 vs Seed #3). Winners meet in the Grand Final, and Semi-Final runners-up can play the 3rd Place Playoff.',
    NAVY
  );

  // ==================== SECTION 6: INDIVIDUAL AWARDS & PLAYER LEADERBOARD ====================
  y = drawSectionHeading(doc, y, '6. Individual Awards & Player Leaderboard Explained');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_900);
  const lbIntro =
    'Every single shot tapped by the Scoring Judge on the live digital scoresheet is automatically tracked per player across the entire tournament to calculate the Live Player Leaderboard and the 4 Official Carnival Awards:';
  const lbLines = doc.splitTextToSize(lbIntro, pageW - marginX * 2) as string[];
  doc.text(lbLines, marginX, y);
  y += lbLines.length * 4 + 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 2.3,
    },
    bodyStyles: {
      fontSize: 7.9,
      textColor: SLATE_900,
      cellPadding: 2.3,
    },
    alternateRowStyles: { fillColor: SLATE_50 },
    head: [['Official Award', 'How It Is Won', 'Tie-Breaker Rule']],
    body: [
      [
        'Golden Arm (Top Scorer)',
        'Awarded to the individual player with the highest total shooting points across all matches.',
        'Accuracy %  >  3-Pointers Made',
      ],
      [
        '3-Point Leader',
        'Awarded to the player who makes the most 3-point shots (outside the 3-point arc).',
        'Highest Total Points',
      ],
      [
        'Sharpshooter (Best Accuracy)',
        'Awarded to the player with the highest Made / Attempted shooting percentage (minimum 5 attempts).',
        'Total Shots Made  >  Total Points',
      ],
      [
        'Best Team Half Score',
        'Awarded to the team achieving the highest single-half shooting total out of 85 points in any match.',
        'Highest Single-Half Score',
      ],
    ],
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 46 },
      2: { cellWidth: 44 },
    },
  });

  y = getLastTableY(doc, y + 25) + 5;

  // Player Leaderboard Column Legend
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: SLATE_100,
      textColor: SLATE_900,
      fontSize: 7.6,
      fontStyle: 'bold',
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      cellPadding: 2,
    },
    bodyStyles: { fontSize: 7.6, textColor: SLATE_900, cellPadding: 2 },
    head: [['MP', 'FT (1p)', '1P Key (1p)', '2P Mid (2p)', '3P Arc (3p)', 'Made / Att', 'Acc %', 'Total PTS']],
    body: [
      [
        'Matches Played',
        'Free Throws Made',
        'Green Key Shots Made',
        '2-Point Shots Made',
        '3-Point Shots Made',
        'Baskets / Attempts',
        'Shooting Accuracy',
        'Cumulative Points',
      ],
    ],
  });

  // Page footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_600);
    doc.text(
      '7PD Sports Committee  |  7 Plumeria Drive Carnival 2026  |  Swiss Format & Scoring Handbook',
      marginX,
      pageH - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  }

  triggerPdfDownload(doc, '7PD_Carnival_2026_Swiss_Format_and_Scoring_Guide.pdf');
}

// ==================== 4. OFFICIAL MATCH REPORT & SCORESHEET PDF ====================

function formatShotMarkAscii(mark: number): string {
  return mark === 1 ? 'O' : 'X';
}

function getMatchStatusBadgeText(match: Match): string {
  if (match.isBye) return 'BYE';
  if (match.isDoubleDisqualification) return 'DOUBLE DQ (FINAL)';
  if (match.walkoverReason) return 'WALKOVER (FINAL)';
  if (match.status === 'completed') return 'FINAL';
  if (match.status === 'tiebreak') return 'TIE-BREAK';
  if (match.status === 'live') return `LIVE (HALF ${match.activeHalf})`;
  return 'SCHEDULED';
}

export function exportMatchReportPdf(params: {
  tournament: Tournament | null;
  match: Match;
  team1?: Team;
  team2?: Team;
  group?: Group | null;
}): void {
  const { match, team1, team2, group } = params;
  const tournament: Tournament = params.tournament || {
    id: match.tournamentId || 'tournament',
    name: '7 PD Carnival 2026 - Basketball Shooting Challenge',
    edition: '2026',
    venue: '7 Plumeria Drive Courts',
    startDate: '',
    endDate: '',
    halfDurationSeconds: match.halfDurationSeconds || 300,
    winPoints: 2,
    lossPoints: 0,
    format: 'swiss',
    status: 'live',
    visibility: 'public',
    createdBy: '',
  };

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const usableW = pageW - marginX * 2;

  const t1Name = team1?.name || 'Team 1';
  const t2Name = team2?.name || 'Team 2';
  const t1Code = team1?.shortCode || 'T1';
  const t2Code = team2?.shortCode || 'T2';

  const isKids = isKidsTournament(tournament);
  const shotColumns = getShotColumns(tournament);
  const maxTeamPts = getMaxPointsPerTeam(tournament);

  const t1Stats = computeTeamTableTotals(match.team1Rows || [], shotColumns);
  const t2Stats = computeTeamTableTotals(match.team2Rows || [], shotColumns);
  const t1Acc =
    t1Stats.totalAttempts > 0 ? Math.round((t1Stats.totalMade / t1Stats.totalAttempts) * 100) : 0;
  const t2Acc =
    t2Stats.totalAttempts > 0 ? Math.round((t2Stats.totalMade / t2Stats.totalAttempts) * 100) : 0;

  const t1Base = t1Stats.totalPoints;
  const t2Base = t2Stats.totalPoints;
  const t1Extra = match.team1ExtraScore || 0;
  const t2Extra = match.team2ExtraScore || 0;
  const t1Total = match.team1TotalScore ?? t1Base + t1Extra;
  const t2Total = match.team2TotalScore ?? t2Base + t2Extra;

  const t1Won = Boolean(match.winnerTeamId && match.winnerTeamId === match.team1Id);
  const t2Won = Boolean(match.winnerTeamId && match.winnerTeamId === match.team2Id);
  const winnerName = t1Won ? t1Name : t2Won ? t2Name : '';

  const stageSummary = [group?.name, match.stageLabel].filter(Boolean).join('  |  ') || 'Tournament Match';

  // 1. Official Masthead
  let y = drawReportMasthead(doc, {
    tournament,
    reportTitle: `OFFICIAL MATCH REPORT - ${match.matchNo || 'MATCH'}`,
    subtitle: stageSummary,
    metaPairs: [
      { label: 'Match No', value: match.matchNo || '-' },
      { label: 'Category / Stage', value: group?.name || match.stageLabel || '-' },
      { label: 'Court', value: match.court || 'TBD' },
      { label: 'Scheduled', value: match.scheduledAt || 'TBD' },
      { label: 'Status', value: getMatchStatusBadgeText(match) },
    ],
  });

  // 2. Final Scoreboard Summary Box
  const hasExtraScore = t1Extra > 0 || t2Extra > 0;
  const cardH = hasExtraScore || match.walkoverReason ? 32 : 28;
  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.roundedRect(marginX, y, usableW, cardH, 2, 2, 'FD');

  // Top color accent strip inside scoreboard box
  doc.setFillColor(...NAVY);
  doc.rect(marginX, y, usableW, 1.4, 'F');

  const centerX = marginX + usableW / 2;
  const leftColW = usableW * 0.34;
  const rightColW = usableW * 0.34;

  // Team 1 Block (Left)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...(t1Won ? ([5, 150, 105] as [number, number, number]) : SLATE_600));
  doc.text(t1Won ? `TEAM 1 (${t1Code})  -  WINNER` : `TEAM 1 (${t1Code})`, marginX + 4, y + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...SLATE_900);
  doc.text(t1Name, marginX + 4, y + 12.5, { maxWidth: leftColW - 4 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_600);
  doc.text(
    `Base: ${t1Base}/${maxTeamPts}  |  Made: ${t1Stats.totalMade}/${t1Stats.totalAttempts} (${t1Acc}%)`,
    marginX + 4,
    y + 18.2
  );

  // Team 2 Block (Right)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...(t2Won ? ([5, 150, 105] as [number, number, number]) : SLATE_600));
  doc.text(
    t2Won ? `WINNER  -  TEAM 2 (${t2Code})` : `TEAM 2 (${t2Code})`,
    marginX + usableW - 4,
    y + 6.5,
    { align: 'right' }
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...SLATE_900);
  doc.text(t2Name, marginX + usableW - 4, y + 12.5, {
    align: 'right',
    maxWidth: rightColW - 4,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_600);
  doc.text(
    `Base: ${t2Base}/${maxTeamPts}  |  Made: ${t2Stats.totalMade}/${t2Stats.totalAttempts} (${t2Acc}%)`,
    marginX + usableW - 4,
    y + 18.2,
    { align: 'right' }
  );

  // Center Score Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...NAVY);
  doc.text(`${t1Total}  -  ${t2Total}`, centerX, y + 13.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  if (winnerName) {
    doc.setTextColor(...ORANGE);
    const marginPts = Math.abs(t1Total - t2Total);
    const marginText =
      match.walkoverReason
        ? `WINNER: ${winnerName.toUpperCase()} (WALKOVER)`
        : match.isBye
          ? `BYE AWARDED TO ${winnerName.toUpperCase()}`
          : `WINNER: ${winnerName.toUpperCase()}${marginPts > 0 ? ` (+${marginPts} PTS)` : ''}`;
    doc.text(marginText, centerX, y + 18.8, { align: 'center', maxWidth: usableW * 0.48 });
  } else if (t1Total === t2Total && (t1Stats.totalAttempts > 0 || t2Stats.totalAttempts > 0)) {
    doc.setTextColor(...ORANGE);
    doc.text('SCORES TIED', centerX, y + 18.8, { align: 'center' });
  } else {
    doc.setTextColor(...SLATE_600);
    doc.text(getMatchStatusBadgeText(match), centerX, y + 18.8, { align: 'center' });
  }

  // Bottom strip inside scoreboard card: Toss, Shooting Order, Tie-Break / Walkover note
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(marginX + 3, y + 21.5, marginX + usableW - 3, y + 21.5);

  const tossLabel =
    match.tossWinner === 'team1'
      ? t1Code
      : match.tossWinner === 'team2'
        ? t2Code
        : 'Not recorded';
  const shootingFirstSide = match.shootingFirst || match.tossWinner || '';
  const shootingFirstLabel =
    shootingFirstSide === 'team1'
      ? `${t1Code} (1st Half) / ${t2Code} (2nd Half)`
      : shootingFirstSide === 'team2'
        ? `${t2Code} (1st Half) / ${t1Code} (2nd Half)`
        : 'Not set';

  // Compute match top scorer
  const allScorers = [
    ...(match.team1Rows || []).map((r) => ({
      name: r.shooterName || `Shooter #${r.order}`,
      teamCode: t1Code,
      ...computeRowStats(r, shotColumns),
    })),
    ...(match.team2Rows || []).map((r) => ({
      name: r.shooterName || `Shooter #${r.order}`,
      teamCode: t2Code,
      ...computeRowStats(r, shotColumns),
    })),
  ]
    .filter((s) => s.points > 0)
    .sort((a, b) => b.points - a.points || b.shotsMade - a.shotsMade);

  const topScorerText =
    allScorers.length > 0
      ? `${allScorers[0].name} (${allScorers[0].teamCode}) - ${allScorers[0].points} pts`
      : 'None recorded';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_600);
  doc.text(
    `Toss: ${tossLabel}   |   Shooting Order: ${shootingFirstLabel}   |   Top Scorer: ${topScorerText}`,
    marginX + 4,
    y + 25.5,
    { maxWidth: usableW - 8 }
  );

  if (hasExtraScore || match.walkoverReason) {
    const extraParts: string[] = [];
    if (hasExtraScore) {
      extraParts.push(`Tie-Break Extra Pts: ${t1Code} +${t1Extra}  vs  ${t2Code} +${t2Extra}`);
    }
    if (match.walkoverReason) {
      extraParts.push(`Walkover Note: ${match.walkoverReason}`);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...ORANGE);
    doc.text(extraParts.join('   |   '), marginX + 4, y + 29.5, { maxWidth: usableW - 8 });
  }

  y += cardH + 6;

  // Helper to render each team's shot-by-shot scoresheet table
  const shotHeaders = shotColumns.map((col) => {
    const compact = col.label.replace(' #', '').replace(' ', '');
    return `${compact}\n(${col.points}p)`;
  });

  const renderTeamScoresheetTable = (
    titleLabel: string,
    teamName: string,
    teamCode: string,
    rows: ScoreRow[],
    stats: ReturnType<typeof computeTeamTableTotals>,
    accPct: number,
    isWinner: boolean
  ) => {
    y = drawSectionHeading(
      doc,
      y,
      `${titleLabel}: ${teamName} (${teamCode})${isWinner ? '  [WINNER]' : ''}`,
      `Base Score: ${stats.totalPoints}/${maxTeamPts}  |  Made: ${stats.totalMade}/${stats.totalAttempts} (${accPct}%)`
    );

    const bodyRows = (rows || []).map((row) => {
      const rStats = computeRowStats(row, shotColumns);
      const shotMarks = Array.from({ length: 10 }, (_, idx) =>
        formatShotMarkAscii(row.shots?.[idx] ?? 0)
      );
      return [
        String(row.order),
        row.shooterName || `Shooter #${row.order}`,
        row.feederName || '-',
        ...shotMarks,
        `${rStats.shotsMade}/${rStats.attempts}`,
        String(rStats.points),
      ];
    });

    const footerRow = [
      '',
      'TEAM TOTAL',
      `${accPct}% Acc`,
      ...stats.columnMade.map((count) => String(count)),
      `${stats.totalMade}/${stats.totalAttempts}`,
      String(stats.totalPoints),
    ];

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      headStyles: {
        fillColor: NAVY,
        textColor: [255, 255, 255],
        fontSize: 6.8,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        cellPadding: { top: 1.5, bottom: 1.5, left: 1, right: 1 },
      },
      bodyStyles: {
        fontSize: 7.5,
        textColor: SLATE_900,
        valign: 'middle',
        cellPadding: { top: 1.8, bottom: 1.8, left: 1.2, right: 1.2 },
      },
      footStyles: {
        fillColor: SLATE_100,
        textColor: NAVY,
        fontSize: 7.5,
        fontStyle: 'bold',
        valign: 'middle',
        cellPadding: { top: 1.9, bottom: 1.9, left: 1.2, right: 1.2 },
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 7, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 31, halign: 'left', fontStyle: 'bold' },
        2: { cellWidth: 26, halign: 'left', textColor: SLATE_600 },
        3: { cellWidth: 9.2, halign: 'center' },
        4: { cellWidth: 9.2, halign: 'center' },
        5: { cellWidth: 9.2, halign: 'center' },
        6: { cellWidth: 9.2, halign: 'center' },
        7: { cellWidth: 9.2, halign: 'center' },
        8: { cellWidth: 9.2, halign: 'center' },
        9: { cellWidth: 9.2, halign: 'center' },
        10: { cellWidth: 9.2, halign: 'center' },
        11: { cellWidth: 9.2, halign: 'center' },
        12: { cellWidth: 9.2, halign: 'center' },
        13: { cellWidth: 13, halign: 'center' },
        14: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
      },
      head: [['#', 'Shooter', 'Feeder', ...shotHeaders, 'M/A', 'Pts']],
      body: bodyRows,
      foot: [footerRow],
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index >= 3 && data.column.index <= 12) {
          const val = String(data.cell.raw ?? '');
          if (val === 'O') {
            data.cell.styles.textColor = [5, 150, 105];
            data.cell.styles.fillColor = [236, 253, 245];
            data.cell.styles.fontStyle = 'bold';
          } else if (val === 'X') {
            data.cell.styles.textColor = [220, 38, 38];
            data.cell.styles.fillColor = [254, 242, 242];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = SLATE_400;
          }
        }
        if (data.section === 'body' && data.column.index === 14) {
          data.cell.styles.textColor = NAVY;
          data.cell.styles.fillColor = [248, 250, 252];
        }
        if (data.section === 'foot' && data.column.index === 14) {
          data.cell.styles.textColor = ORANGE;
        }
      },
    });

    y = getLastTableY(doc, y + 36) + 5.5;
  };

  // 3. Team 1 & Team 2 Official Scoresheet Tables
  renderTeamScoresheetTable('TEAM 1', t1Name, t1Code, match.team1Rows, t1Stats, t1Acc, t1Won);
  renderTeamScoresheetTable('TEAM 2', t2Name, t2Code, match.team2Rows, t2Stats, t2Acc, t2Won);

  // 4. Sudden-Death Tie-Breaker Section (only if recorded)
  const t1TbRows = match.team1TieBreak || [];
  const t2TbRows = match.team2TieBreak || [];
  const hasTieBreakData =
    t1Extra > 0 ||
    t2Extra > 0 ||
    t1TbRows.some((r) => r.points >= 0) ||
    t2TbRows.some((r) => r.points >= 0);

  if (hasTieBreakData) {
    y = drawSectionHeading(
      doc,
      y,
      'SUDDEN-DEATH TIE-BREAKER',
      `Extra Score: ${t1Code} +${t1Extra}  vs  ${t2Code} +${t2Extra}`
    );

    const maxTbRows = Math.max(t1TbRows.length, t2TbRows.length);
    const tbBody: string[][] = [];
    for (let i = 0; i < maxTbRows; i++) {
      const r1 = t1TbRows[i];
      const r2 = t2TbRows[i];
      if ((!r1 || r1.points < 0) && (!r2 || r2.points < 0)) continue;
      tbBody.push([
        `#${i + 1}`,
        r1?.shooterName || `Shooter #${i + 1}`,
        r1 && r1.points >= 0 ? `${r1.points} pts` : '-',
        r2?.shooterName || `Shooter #${i + 1}`,
        r2 && r2.points >= 0 ? `${r2.points} pts` : '-',
      ]);
    }

    if (tbBody.length === 0) {
      tbBody.push([
        '-',
        'Manual Umpire Extra Score',
        `+${t1Extra} pts`,
        'Manual Umpire Extra Score',
        `+${t2Extra} pts`,
      ]);
    }

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      headStyles: {
        fillColor: ORANGE,
        textColor: [255, 255, 255],
        fontSize: 7.5,
        fontStyle: 'bold',
        cellPadding: 1.8,
      },
      bodyStyles: { fontSize: 7.6, textColor: SLATE_900, cellPadding: 1.8 },
      footStyles: {
        fillColor: SLATE_100,
        textColor: NAVY,
        fontSize: 7.6,
        fontStyle: 'bold',
        cellPadding: 1.8,
      },
      columnStyles: {
        0: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 59, halign: 'left' },
        2: { cellWidth: 25, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: 59, halign: 'left' },
        4: { cellWidth: 25, halign: 'center', fontStyle: 'bold' },
      },
      head: [['Round', `${t1Name} (${t1Code}) Shooter`, `${t1Code} Pts`, `${t2Name} (${t2Code}) Shooter`, `${t2Code} Pts`]],
      body: tbBody,
      foot: [['TOTAL', `${t1Code} Tie-Break Extra`, `+${t1Extra}`, `${t2Code} Tie-Break Extra`, `+${t2Extra}`]],
    });

    y = getLastTableY(doc, y + 24) + 5.5;
  }

  // 5. Match Officials & Verification Sign-Off Block
  if (y > pageH - 54) {
    doc.addPage();
    y = 18;
  }

  y = drawSectionHeading(doc, y, 'MATCH OFFICIALS & VERIFICATION SIGN-OFF');

  // Officials info row
  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, usableW, 10, 1.5, 1.5, 'FD');

  const officialItems = [
    { label: 'UMPIRE', value: match.umpireName || 'Not assigned' },
    { label: 'SCORING JUDGE', value: match.scoringJudgeName || 'Not assigned' },
    { label: 'TIMEKEEPER', value: match.timekeeperName || 'Not assigned' },
  ];
  const offColW = (usableW - 6) / 3;
  officialItems.forEach((item, idx) => {
    const x = marginX + 3 + idx * offColW;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(...SLATE_600);
    doc.text(item.label, x, y + 3.6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_900);
    doc.text(item.value, x, y + 7.8, { maxWidth: offColW - 3 });
  });

  y += 16;

  // 4-column match signatures (pre-filled with digital signatures if recorded)
  const sigGap = 6;
  const sigColW = (usableW - sigGap * 3) / 4;
  const signatures = [
    { title: 'Umpire Signature', recorded: match.umpireSignature || '' },
    { title: 'Scoring Judge Sig', recorded: match.judgeSignature || '' },
    { title: `${t1Code} Captain Sig`, recorded: match.team1CaptainSignature || '' },
    { title: `${t2Code} Captain Sig`, recorded: match.team2CaptainSignature || '' },
  ];

  doc.setDrawColor(...SLATE_400);
  doc.setLineWidth(0.35);
  signatures.forEach((sig, idx) => {
    const x = marginX + idx * (sigColW + sigGap);
    if (sig.recorded) {
      doc.setFont('helvetica', 'bolditalic');
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      doc.text(sig.recorded, x, y + 3, { maxWidth: sigColW });
    }
    doc.line(x, y + 5, x + sigColW, y + 5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...SLATE_900);
    doc.text(sig.title, x, y + 8.8, { maxWidth: sigColW });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...SLATE_600);
    doc.text(sig.recorded ? 'Verified digitally' : 'Sign & date', x, y + 12);
  });

  y += 17;

  // Legend footnote
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_600);
  doc.text(
    isKids
      ? `Legend: O = Made Basket (1)  |  X = Missed / Default (0)  |  FT (1p)  |  1P (1p)  |  2P (2p x 5, No 3P)  |  Max Team Base = ${maxTeamPts} pts`
      : `Legend: O = Made Basket (1)  |  X = Missed / Default (0)  |  FT (1p) = Free Throw  |  1P/2P/3P = Spot Values  |  Max Team Base = ${maxTeamPts} pts`,
    marginX,
    Math.min(y, pageH - 15),
    { maxWidth: usableW }
  );

  // Page footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_600);
    doc.text(
      '7PD Sports Committee  |  7 Plumeria Drive Carnival 2026  |  Official Match Report',
      marginX,
      pageH - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  }

  const filename = `${slugifyFilename(tournament.name)}_${slugifyFilename(match.matchNo || 'match')}_${slugifyFilename(t1Code)}_vs_${slugifyFilename(t2Code)}_report.pdf`;
  triggerPdfDownload(doc, filename);
}


