import { Sparkles, X } from 'lucide-react';
import { InningsSummary } from '../types';

interface InningsSummaryBannerProps {
  summary: InningsSummary;
  onDismiss: () => void;
}

export function InningsSummaryBanner({ summary, onDismiss }: InningsSummaryBannerProps) {
  return (
    <section
      aria-label={`Innings ${summary.innings} AI Summary`}
      className="rounded-lg border border-[#009270]/35 bg-[#EBF7F4] p-4 shadow-xs"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#009270]" />
          <h3 className="text-sm font-bold text-[#222222]">
            Innings {summary.innings} Summary — {summary.battingTeam} ({summary.runs}/{summary.wickets} in {summary.overs} ov)
          </h3>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss innings summary"
          className="rounded p-1 text-[#555555] hover:bg-white hover:text-[#222222]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-1.5 text-xs text-[#333333]">{summary.summary}</p>
      <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {summary.highlights.map((h, i) => (
          <li
            key={i}
            className="rounded border border-[#009270]/20 bg-white px-3 py-2 text-xs text-[#222222]"
          >
            <span className="font-bold text-[#009270]">Highlight {i + 1}: </span>
            {h}
          </li>
        ))}
      </ul>
    </section>
  );
}
