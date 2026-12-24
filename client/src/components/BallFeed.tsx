import { Sparkles } from 'lucide-react';
import { BallEvent } from '../types';

interface BallFeedProps {
  balls: BallEvent[];
  loading: boolean;
}

function outcomeBadge(ball: BallEvent): { text: string; cls: string } {
  if (ball.isWicket) return { text: 'W', cls: 'bg-[#D0021B] text-white' };
  if (ball.extraType === 'wide') return { text: 'WD', cls: 'bg-sky-100 text-sky-800 border border-sky-300' };
  if (ball.extraType === 'no_ball') return { text: 'NB', cls: 'bg-sky-100 text-sky-800 border border-sky-300' };
  if (ball.extraType === 'bye') return { text: `${ball.runs}B`, cls: 'bg-neutral-200 text-neutral-800' };
  if (ball.extraType === 'leg_bye') return { text: `${ball.runs}LB`, cls: 'bg-neutral-200 text-neutral-800' };
  if (ball.batRuns === 6) return { text: '6', cls: 'bg-amber-500 text-white font-extrabold' };
  if (ball.batRuns === 4) return { text: '4', cls: 'bg-[#009270] text-white font-extrabold' };
  return { text: String(ball.runs), cls: 'bg-[#F2F4F3] text-[#222222] border border-[#D5DBD6]' };
}

export function BallFeed({ balls, loading }: BallFeedProps) {
  return (
    <section
      aria-label="Ball by ball commentary"
      className="rounded-lg border border-[#D5DBD6] bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#E6EAE7] pb-2">
        <h3 className="text-sm font-bold uppercase tracking-wider text-[#222222]">
          Commentary
        </h3>
        <span className="text-xs font-medium text-[#666666]">{balls.length} balls loaded</span>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded bg-[#ECEFEF]" />
          ))}
        </div>
      ) : balls.length === 0 ? (
        <div className="rounded border border-dashed border-[#C8D0CB] p-6 text-center text-sm text-[#666666]">
          Waiting for the first delivery of the match...
        </div>
      ) : (
        <ul className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1" aria-live="polite">
          {balls.map((ball) => {
            const badge = outcomeBadge(ball);
            return (
              <li
                key={ball.seq}
                className={`rounded border p-3 transition ${
                  ball.isWicket
                    ? 'border-red-200 bg-red-50/70'
                    : ball.batRuns >= 4
                      ? 'border-[#009270]/30 bg-[#EBF7F4]/70'
                      : 'border-[#E6EAE7] bg-[#FAFBFA]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 pt-0.5">
                    <span
                      className={`tabular-nums inline-flex h-8 w-8 items-center justify-center rounded text-xs font-bold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                    <span className="tabular-nums text-[11px] font-bold text-[#4A4A4A]">
                      {ball.oversDisplay}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-bold text-[#222222]">
                        {ball.bowler} to {ball.striker}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {ball.commentarySource === 'ai' && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#009270]/10 px-2 py-0.5 text-[10px] font-bold text-[#009270] border border-[#009270]/25">
                            <Sparkles className="h-2.5 w-2.5" /> AI
                          </span>
                        )}
                        <span className="tabular-nums text-[11px] text-[#666666]">
                          #{ball.seq} • Inn {ball.innings}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-sm leading-snug text-[#333333]">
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
