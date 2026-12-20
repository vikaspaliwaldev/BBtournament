import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PlayerMatchPointEntry } from '../lib/scoring';

interface TooltipPayloadItem {
  payload?: PlayerMatchPointEntry;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}

const ConsistencyTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const d = payload[0].payload;
  return (
    <div className="bg-white text-[#26303D] px-2.5 py-1.5 rounded-lg shadow-md border border-[#D5E2F0] text-[11px] leading-snug pointer-events-none">
      <div className="font-mono text-[#64707E]">
        {d.roundLabel} · {d.matchNo} vs {d.opponentCode}
      </div>
      <div className="font-mono font-bold text-[#C96A3B] tabular-nums mt-0.5">
        {d.points} pts{' '}
        <span className="text-[#4B5868] font-normal">
          ({d.shotsMade}/{d.attempts} · {d.accuracyPct}%)
        </span>
      </div>
    </div>
  );
};

interface SparklineProps {
  history: PlayerMatchPointEntry[];
  accentColor?: string;
}

export const PlayerConsistencySparkline: React.FC<SparklineProps> = ({
  history,
  accentColor = '#3A5A7C',
}) => {
  if (history.length === 0) {
    return (
      <span className="text-xs text-[#8A94A0] font-mono tabular-nums whitespace-nowrap">
        — · No games
      </span>
    );
  }

  const totalPoints = history.reduce((sum, item) => sum + item.points, 0);
  const avgPoints = (totalPoints / history.length).toFixed(1);
  const maxPts = Math.max(10, ...history.map((h) => h.points));

  return (
    <div className="inline-flex items-center gap-2.5">
      <div className="w-[104px] h-[32px] shrink-0" aria-label="Player consistency points trend">
        <LineChart
          width={104}
          height={32}
          data={history}
          margin={{ top: 5, right: 6, bottom: 5, left: 6 }}
        >
          <YAxis hide domain={[0, maxPts + 2]} />
          <ReferenceLine
            y={totalPoints / history.length}
            stroke="#D5E2F0"
            strokeDasharray="2 2"
          />
          <Tooltip content={<ConsistencyTooltip />} cursor={{ stroke: '#A8B7C7', strokeWidth: 1 }} />
          <Line
            type="monotone"
            dataKey="points"
            stroke={accentColor}
            strokeWidth={2}
            dot={{ r: 2.5, fill: '#C96A3B', strokeWidth: 0 }}
            activeDot={{ r: 4, fill: '#C96A3B', stroke: '#FFFFFF', strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
        </LineChart>
      </div>
      <div className="text-right font-mono text-[11px] leading-tight tabular-nums whitespace-nowrap">
        <div className="font-bold text-[#22364D]">{avgPoints} avg</div>
        <div className="text-[#64707E]">{totalPoints} pts</div>
      </div>
    </div>
  );
};

interface ExpandedChartProps {
  playerName: string;
  history: PlayerMatchPointEntry[];
  accentColor?: string;
}

export const PlayerConsistencyExpandedChart: React.FC<ExpandedChartProps> = ({
  playerName,
  history,
  accentColor = '#3A5A7C',
}) => {
  if (history.length === 0) {
    return (
      <div className="px-5 py-4 bg-[#FAF9F5] border-t border-[#ECEAE2] text-xs text-[#64707E]">
        {playerName} has not recorded shots in any live or completed matches yet. Once scored,
        their recent match points trend will appear here.
      </div>
    );
  }

  const totalPoints = history.reduce((sum, item) => sum + item.points, 0);
  const totalMade = history.reduce((sum, item) => sum + item.shotsMade, 0);
  const totalAttempts = history.reduce((sum, item) => sum + item.attempts, 0);
  const avgPoints = totalPoints / history.length;
  const highScore = Math.max(...history.map((h) => h.points));
  const accuracyPct = totalAttempts > 0 ? Math.round((totalMade / totalAttempts) * 100) : 0;

  return (
    <div className="px-5 py-4 bg-[#FAF9F5] border-t border-[#ECEAE2] space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#22364D]">
            Player Consistency · {playerName}
          </div>
          <div className="text-[11px] text-[#64707E]">
            Points scored across recent {history.length}{' '}
            {history.length === 1 ? 'match' : 'matches'} (dashed line = average)
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#4B5868]">
          <span>
            Avg <strong className="text-[#22364D]">{avgPoints.toFixed(1)}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Best <strong className="text-[#C96A3B]">{highScore}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Total <strong className="text-[#2D4561]">{totalPoints}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Acc <strong className="text-[#2E624A]">{accuracyPct}%</strong>
          </span>
        </div>
      </div>

      <div className="w-full h-[136px] bg-white border border-[#E5E2D9] rounded-lg p-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={history} margin={{ top: 10, right: 16, bottom: 4, left: -18 }}>
            <CartesianGrid stroke="#F0EFEA" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="roundLabel"
              tick={{ fontSize: 11, fill: '#64707E' }}
              axisLine={{ stroke: '#E5E2D9' }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, Math.max(10, highScore + 3)]}
              tick={{ fontSize: 11, fill: '#64707E' }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine
              y={avgPoints}
              stroke="#B5C4D4"
              strokeDasharray="4 4"
            />
            <Tooltip content={<ConsistencyTooltip />} />
            <Line
              type="monotone"
              dataKey="points"
              stroke={accentColor}
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#C96A3B', stroke: '#FFFFFF', strokeWidth: 1.5 }}
              activeDot={{ r: 5, fill: '#C96A3B', stroke: '#FFFFFF', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
