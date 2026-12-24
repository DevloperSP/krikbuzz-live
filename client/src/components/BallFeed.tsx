import { Sparkles } from 'lucide-react';
import { BallEvent } from '../types';

interface BallFeedProps {
  balls: BallEvent[];
  loading: boolean;
}

function outcomeBadge(ball: BallEvent): { text: string; cls: string } {
  if (ball.isWicket) return { text: 'W', cls: 'bg-rose-500 text-white' };
  if (ball.extraType === 'wide') return { text: 'WD', cls: 'bg-sky-500/20 text-sky-300 border border-sky-500/40' };
  if (ball.extraType === 'no_ball') return { text: 'NB', cls: 'bg-sky-500/20 text-sky-300 border border-sky-500/40' };
  if (ball.extraType === 'bye') return { text: `${ball.runs}B`, cls: 'bg-slate-700 text-slate-200' };
  if (ball.extraType === 'leg_bye') return { text: `${ball.runs}LB`, cls: 'bg-slate-700 text-slate-200' };
  if (ball.batRuns === 6) return { text: '6', cls: 'bg-amber-500 text-slate-950 font-extrabold' };
  if (ball.batRuns === 4) return { text: '4', cls: 'bg-emerald-500 text-slate-950 font-extrabold' };
  return { text: String(ball.runs), cls: 'bg-slate-800 text-slate-200 border border-slate-700' };
}

export function BallFeed({ balls, loading }: BallFeedProps) {
  return (
    <section
      aria-label="Ball by ball commentary"
      className="rounded-2xl border border-slate-800/90 bg-[#0D1420] p-4 shadow-lg"
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
          Ball-by-Ball Live Feed
        </h3>
        <span className="text-xs text-slate-400">{balls.length} balls loaded</span>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-800/60" />
          ))}
        </div>
      ) : balls.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
          Waiting for the first delivery of the match...
        </div>
      ) : (
        <ul className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1" aria-live="polite">
          {balls.map((ball) => {
            const badge = outcomeBadge(ball);
            return (
              <li
                key={ball.seq}
                className={`rounded-xl border p-3 transition ${
                  ball.isWicket
                    ? 'border-rose-500/40 bg-rose-950/20'
                    : ball.batRuns >= 4
                      ? 'border-emerald-500/30 bg-emerald-950/15'
                      : 'border-slate-800/80 bg-slate-900/50'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 pt-0.5">
                    <span
                      className={`tabular-nums inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                    <span className="tabular-nums text-[11px] font-medium text-slate-400">
                      {ball.oversDisplay}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-semibold text-slate-200">
                        {ball.bowler} → {ball.striker}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {ball.commentarySource === 'ai' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300 border border-indigo-500/30">
                            <Sparkles className="h-2.5 w-2.5" /> AI
                          </span>
                        )}
                        <span className="tabular-nums text-[11px] text-slate-500">
                          #{ball.seq} • Inn {ball.innings}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-sm leading-snug text-slate-300">
                      {ball.commentary}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
