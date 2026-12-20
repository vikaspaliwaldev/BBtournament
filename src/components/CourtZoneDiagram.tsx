import React, { useState } from 'react';

type ZoneKey = '3p' | '2p' | '1p' | 'ft' | 'feeder';

const ZONE_DETAILS: Record<
  ZoneKey,
  { title: string; points: string; quota: string; rule: string; color: string }
> = {
  '3p': {
    title: '3-Point Arc Zone',
    points: '3 Points per Basket',
    quota: '2 Shots per Player (Max 6 Pts)',
    rule: 'Shot must be taken cleanly from outside the 3-point arc. Each of the 2 attempts must be taken from a distinct physical spot.',
    color: '#6D5B9E',
  },
  '2p': {
    title: 'Mid-Range Zone',
    points: '2 Points per Basket',
    quota: '3 Shots per Player (Max 6 Pts)',
    rule: 'Shot taken inside the 3-point arc but outside the restricted green key area. No two shots may be taken from the same spot.',
    color: '#C96A3B',
  },
  '1p': {
    title: 'Green Key Area',
    points: '1 Point per Basket',
    quota: '3 Shots per Player (Max 3 Pts)',
    rule: 'Shot made from anywhere inside the painted green key. Shooter must dribble when moving and cannot repeat the exact same spot.',
    color: '#3B7A5E',
  },
  ft: {
    title: 'Free Throw Line',
    points: '1 Point per Basket',
    quota: '2 Shots per Player (Max 2 Pts)',
    rule: 'The ONLY spot on the court where repeating the exact same physical position is permitted (2 free throws).',
    color: '#3A6B9C',
  },
  feeder: {
    title: 'Out-of-Bounds Feeder Station',
    points: 'Mandatory Assist Loop',
    quota: '1 Dedicated Teammate per Shooter',
    rule: 'Feeder stands behind the baseline under the board and passes inbound. After every shot, the shooter retrieves their own rebound and returns the ball out-of-bounds to the feeder. No self-rebound putbacks.',
    color: '#2D4561',
  },
};

export const CourtZoneDiagram: React.FC = () => {
  const [activeZone, setActiveZone] = useState<ZoneKey>('3p');
  const detail = ZONE_DETAILS[activeZone];

  return (
    <div className="bg-white border border-[#E5E2D9] rounded-xl p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-5">
        <div>
          <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[#22364D]">
            Interactive Half-Court Scoring Zones
          </h3>
          <p className="text-xs sm:text-sm text-[#64707E] mt-1">
            Tap any court zone to inspect official shot quotas, point values, and boundary constraints.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(ZONE_DETAILS) as ZoneKey[]).map((key) => {
            const z = ZONE_DETAILS[key];
            const selected = activeZone === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveZone(key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  selected
                    ? 'text-white border-transparent'
                    : 'bg-[#FAF9F5] text-[#4B5868] border-[#E5E2D9] hover:bg-[#F2F0EA]'
                }`}
                style={selected ? { backgroundColor: z.color } : undefined}
              >
                {key === '3p'
                  ? '3-Pt Arc'
                  : key === '2p'
                  ? '2-Pt Mid'
                  : key === '1p'
                  ? '1-Pt Key'
                  : key === 'ft'
                  ? 'Free Throw'
                  : 'Feeder Box'}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7">
          <svg
            viewBox="0 0 540 420"
            className="w-full h-auto rounded-lg border border-[#E5E2D9] bg-[#F5F1E8]"
            role="img"
            aria-label="Basketball Shooting Challenge half-court scoring zones diagram"
          >
            {/* Outer court background (3-Point Zone) */}
            <rect
              x="20"
              y="20"
              width="500"
              height="340"
              fill={activeZone === '3p' ? '#E7E1F7' : '#EFE8DA'}
              stroke="#33485E"
              strokeWidth="2.5"
              className="cursor-pointer transition-colors"
              onClick={() => setActiveZone('3p')}
            />

            {/* Half-court center circle arc at top */}
            <path
              d="M 215 20 A 55 55 0 0 0 325 20"
              fill="none"
              stroke="#33485E"
              strokeWidth="2"
            />

            {/* 2-Point Mid-Range Arc fill */}
            <path
              d="M 65 360 L 65 250 A 205 205 0 0 1 475 250 L 475 360 Z"
              fill={activeZone === '2p' ? '#F8DFC9' : '#F7EFE2'}
              stroke="#33485E"
              strokeWidth="2.5"
              className="cursor-pointer transition-colors"
              onClick={() => setActiveZone('2p')}
            />

            {/* 1-Point Green Restricted Key */}
            <rect
              x="190"
              y="190"
              width="160"
              height="170"
              fill={activeZone === '1p' ? '#CBE6D6' : '#E2F2E8'}
              stroke="#3B7A5E"
              strokeWidth="2.5"
              className="cursor-pointer transition-colors"
              onClick={() => setActiveZone('1p')}
            />

            {/* Free Throw Circle */}
            <circle
              cx="270"
              cy="190"
              r="55"
              fill="none"
              stroke="#33485E"
              strokeWidth="2"
              strokeDasharray="6 6"
            />

            {/* Free Throw Line Highlight */}
            <g
              className="cursor-pointer"
              onClick={() => setActiveZone('ft')}
            >
              <line
                x1="190"
                y1="190"
                x2="350"
                y2="190"
                stroke={activeZone === 'ft' ? '#3A6B9C' : '#537DA8'}
                strokeWidth={activeZone === 'ft' ? '8' : '5'}
                strokeLinecap="round"
              />
              <circle
                cx="270"
                cy="190"
                r="14"
                fill={activeZone === 'ft' ? '#3A6B9C' : '#FFFFFF'}
                stroke="#3A6B9C"
                strokeWidth="2.5"
              />
              <text
                x="270"
                y="194"
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill={activeZone === 'ft' ? '#FFFFFF' : '#2D4561'}
              >
                FT
              </text>
            </g>

            {/* Backboard & Rim */}
            <line x1="238" y1="334" x2="302" y2="334" stroke="#22364D" strokeWidth="4" />
            <circle cx="270" cy="322" r="10" fill="none" stroke="#C96A3B" strokeWidth="3" />

            {/* Zone Labels on Court */}
            <text
              x="110"
              y="72"
              fontSize="13"
              fontWeight="700"
              fill="#4F4278"
              className="pointer-events-none"
            >
              3 PTS · OUTSIDE ARC (2 SHOTS)
            </text>
            <text
              x="362"
              y="265"
              fontSize="12"
              fontWeight="700"
              fill="#A85932"
              className="pointer-events-none"
            >
              2 PTS · MID
            </text>
            <text
              x="362"
              y="281"
              fontSize="11"
              fontWeight="600"
              fill="#A85932"
              className="pointer-events-none"
            >
              (3 SHOTS)
            </text>
            <text
              x="270"
              y="262"
              textAnchor="middle"
              fontSize="13"
              fontWeight="700"
              fill="#2E624A"
              className="pointer-events-none"
            >
              1 PT · GREEN KEY
            </text>
            <text
              x="270"
              y="279"
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill="#2E624A"
              className="pointer-events-none"
            >
              (3 SHOTS)
            </text>

            {/* Out-of-Bounds Feeder Station */}
            <g
              className="cursor-pointer"
              onClick={() => setActiveZone('feeder')}
            >
              <rect
                x="180"
                y="368"
                width="180"
                height="38"
                rx="6"
                fill={activeZone === 'feeder' ? '#2D4561' : '#516982'}
                stroke="#22364D"
                strokeWidth="2"
              />
              <text
                x="270"
                y="391"
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill="#FFFFFF"
              >
                FEEDER STATION (OUT OF BOUNDS)
              </text>
            </g>
          </svg>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="p-5 rounded-lg bg-[#FAF9F5] border border-[#E5E2D9]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span
                className="text-xs font-bold uppercase tracking-wider"
                style={{ color: detail.color }}
              >
                {detail.points}
              </span>
              <span className="text-xs font-mono text-[#64707E] tabular-nums">
                {detail.quota}
              </span>
            </div>
            <h4 className="text-xl font-bold text-[#22364D] mb-2">{detail.title}</h4>
            <p className="text-sm text-[#4B5868] leading-relaxed">{detail.rule}</p>
          </div>

          <div className="border-t border-[#E5E2D9] pt-4">
            <div className="text-xs font-semibold text-[#64707E] mb-3">
              10-Shot Distribution per Player (Max 17 Pts / Player · 85 Pts / Team)
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-700 font-medium">Free Throws (1 pt)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">2 shots</span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-700 font-medium">Green Key (1 pt)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">3 shots</span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-700 font-medium">Mid-Range (2 pts)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">3 shots</span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-700 font-medium">3-Pt Arc (3 pts)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">2 shots</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
