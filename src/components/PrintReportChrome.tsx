import React from 'react';
import { Tournament } from '../types/tournament';

export interface PrintMetaItem {
  label: string;
  value: string;
}

interface PrintReportHeaderProps {
  tournament: Tournament;
  reportTitle: string;
  reportSubtitle?: string;
  metaItems: PrintMetaItem[];
}

export const PrintReportHeader: React.FC<PrintReportHeaderProps> = ({
  tournament,
  reportTitle,
  reportSubtitle,
  metaItems,
}) => {
  const printedTimestamp = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  return (
    <header className="hidden print:block mb-4 print-avoid-break">
      <div className="flex items-start justify-between gap-4 pb-2.5 border-b-2 border-[#0F172A]">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/aistudio/7SC_Logo_9fbe79d9.jpg"
            alt="7PD Sports Committee"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-full object-cover border border-slate-400 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[9pt] font-semibold tracking-wide uppercase text-slate-600">
              7PD Sports Committee · Official Tournament Report
            </div>
            <h1 className="font-display text-[20pt] font-bold leading-tight text-[#0F172A] tracking-tight">
              {reportTitle}
            </h1>
            <div className="text-[9.5pt] font-semibold text-slate-800 mt-0.5">
              {tournament.name}
              {reportSubtitle ? (
                <span className="font-normal text-slate-600"> · {reportSubtitle}</span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0 text-[8.5pt] text-slate-600 leading-snug">
          <div className="font-semibold text-[#0F172A]">
            {tournament.edition || 'Official Edition'}
          </div>
          <div>
            Format: {tournament.format === 'swiss' ? 'Swiss System' : 'Round-Robin'}
          </div>
          <div className="font-mono tabular-nums text-[8pt] text-slate-500 mt-0.5">
            Printed: {printedTimestamp}
          </div>
        </div>
      </div>

      {metaItems.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-1.5 px-2.5 bg-slate-100 border-b border-slate-300 text-[8.5pt] text-slate-700">
          {metaItems.map((item) => (
            <div key={item.label} className="flex items-baseline gap-1.5">
              <span className="font-semibold text-slate-500 uppercase text-[7.5pt] tracking-wide">
                {item.label}:
              </span>
              <span className="font-semibold text-[#0F172A] tabular-nums">{item.value}</span>
            </div>
          ))}
        </div>
      )}
    </header>
  );
};

interface PrintReportFooterProps {
  footnote?: string;
}

export const PrintReportFooter: React.FC<PrintReportFooterProps> = ({ footnote }) => {
  return (
    <footer className="hidden print:block mt-6 pt-3 border-t border-slate-400 print-avoid-break">
      {footnote && (
        <p className="text-[8pt] text-slate-600 mb-4 leading-snug">
          {footnote}
        </p>
      )}

      <div className="grid grid-cols-3 gap-6 pt-4 text-[8.5pt] text-slate-700">
        <div>
          <div className="border-b border-slate-400 h-6" />
          <div className="mt-1 font-semibold text-[#0F172A]">Tournament Coordinator</div>
          <div className="text-[7.5pt] text-slate-500">Name & Signature</div>
        </div>
        <div>
          <div className="border-b border-slate-400 h-6" />
          <div className="mt-1 font-semibold text-[#0F172A]">Chief Referee / Scoring Judge</div>
          <div className="text-[7.5pt] text-slate-500">Name & Signature</div>
        </div>
        <div>
          <div className="border-b border-slate-400 h-6" />
          <div className="mt-1 font-semibold text-[#0F172A]">Verification Date & Time</div>
          <div className="text-[7.5pt] text-slate-500">7PD Sports Committee Official Seal</div>
        </div>
      </div>

      <div className="mt-4 pt-2 border-t border-slate-200 flex items-center justify-between text-[7.5pt] text-slate-500">
        <span>7PD Sports Committee · 7 Plumeria Drive Carnival 2026</span>
        <span>Unite. Play. Thrive.</span>
      </div>
    </footer>
  );
};
