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
      className="rounded-2xl border border-indigo-500/40 bg-gradient-to-r from-indigo-950/60 via-slate-900 to-emerald-950/40 p-4 shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-300" />
          <h3 className="text-sm font-bold text-white">
            Innings {summary.innings} Summary — {summary.battingTeam} ({summary.runs}/{summary.wickets} in {summary.overs} ov)
          </h3>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss innings summary"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-1.5 text-xs text-slate-300">{summary.summary}</p>
      <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {summary.highlights.map((h, i) => (
          <li
            key={i}
            className="rounded-xl border border-indigo-500/20 bg-slate-950/50 px-3 py-2 text-xs text-slate-200"
          >
            <span className="font-bold text-indigo-300">Highlight {i + 1}: </span>
            {h}
          </li>
        ))}
      </ul>
    </section>
  );
}
