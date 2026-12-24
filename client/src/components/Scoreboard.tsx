import { useState } from 'react';
import { BallEvent, BatterStats, BowlerStats, MatchData } from '../types';

interface ScoreboardProps {
  match: MatchData;
  balls: BallEvent[];
  showFullCard?: boolean;
}

function ballBadge(b: BallEvent): { label: string; cls: string } {
  if (b.isWicket) return { label: 'W', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/50' };
  if (b.extraType === 'wide') return { label: `${b.runs}wd`, cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40' };
  if (b.extraType === 'no_ball') return { label: `${b.runs}nb`, cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40' };
  if (b.extraType === 'bye' || b.extraType === 'leg_bye') {
    return { label: `${b.runs}${b.extraType === 'bye' ? 'b' : 'lb'}`, cls: 'bg-slate-700/60 text-slate-300 border-slate-600' };
  }
  if (b.batRuns === 6) return { label: '6', cls: 'bg-amber-500/25 text-amber-300 border-amber-400/60 font-bold' };
  if (b.batRuns === 4) return { label: '4', cls: 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60 font-bold' };
  if (b.runs === 0) return { label: '•', cls: 'bg-slate-800 text-slate-400 border-slate-700' };
  return { label: String(b.runs), cls: 'bg-slate-800 text-slate-200 border-slate-700' };
}

export function Scoreboard({ match, balls, showFullCard = false }: ScoreboardProps) {
  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const card = match.scorecard.currentInnings;
  const activeCard =
    selectedInnings !== null
      ? match.scorecard.completedInnings.find((c) => c.innings === selectedInnings) ?? card
      : card;

  const batters: BatterStats[] = Object.values(activeCard.batters).sort((a, b) => a.order - b.order);
  const bowlers: BowlerStats[] = Object.values(activeCard.bowlers).filter(
    (bw) => bw.legalBalls > 0 || bw.wides > 0 || bw.noBalls > 0 || bw.name === match.bowler,
  );

  const strikerStats = card.batters[match.striker];
  const nonStrikerStats = card.batters[match.nonStriker];
  const bowlerStats = card.bowlers[match.bowler];

  const recentSix = [...balls].slice(0, 8).reverse();
  const runsNeeded =
    match.target !== null ? Math.max(0, match.target - match.runs) : null;
  const ballsLeft = Math.max(0, match.maxOvers * 6 - match.legalBalls);
  const reqRate =
    runsNeeded !== null && ballsLeft > 0
      ? ((runsNeeded * 6) / ballsLeft).toFixed(2)
      : null;

  return (
    <section
      aria-label="Live Match Scoreboard"
      className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#0F172A] via-[#0B1220] to-[#081018] p-4 shadow-xl sm:p-5"
    >
      {/* Match Top Meta */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 border border-emerald-500/30">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              {match.status === 'completed' ? 'MATCH RESULT' : `INNINGS ${match.innings}`}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {match.format} • Cycle #{match.cycleNumber}
            </span>
          </div>
          <h2 className="mt-1 text-base font-bold text-white sm:text-lg">{match.title}</h2>
          <p className="text-xs text-slate-400">{match.venue}</p>
        </div>

        <div className="text-right">
          <p className="text-xs uppercase tracking-wider text-slate-400">Seq #{match.lastSeq}</p>
          <p className="text-xs font-medium text-slate-300">
            {match.target !== null ? `Target ${match.target}` : '1st Innings'}
          </p>
        </div>
      </div>

      {/* Main Score Hero */}
      <div
        aria-live="polite"
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            {match.battingTeam} Batting
          </p>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="tabular-nums text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              {match.runs}/{match.wickets}
            </span>
            <span className="tabular-nums text-lg font-semibold text-slate-300">
              ({match.overs} / {match.maxOvers} ov)
            </span>
          </div>
          {match.resultText ? (
            <p className="mt-1.5 text-sm font-semibold text-amber-300">{match.resultText}</p>
          ) : runsNeeded !== null ? (
            <p className="mt-1.5 text-xs font-medium text-amber-300">
              Need <span className="font-bold">{runsNeeded}</span> runs in{' '}
              <span className="font-bold">{ballsLeft}</span> balls
              {reqRate ? ` (RRR ${reqRate})` : ''}
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-slate-400">
              vs {match.bowlingTeam} • CRR{' '}
              <span className="tabular-nums font-semibold text-slate-200">{match.runRate.toFixed(2)}</span>
            </p>
          )}
        </div>

        {/* CRR & Recent Balls Strip */}
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex items-center gap-3 text-xs text-slate-300">
            <span className="rounded-lg bg-slate-900/90 px-2.5 py-1 border border-slate-800">
              CRR <strong className="tabular-nums text-emerald-300">{match.runRate.toFixed(2)}</strong>
            </span>
            <span className="rounded-lg bg-slate-900/90 px-2.5 py-1 border border-slate-800">
              Over <strong className="tabular-nums text-white">{match.activeOver}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" aria-label="Recent deliveries">
            {recentSix.length === 0 ? (
              <span className="text-xs text-slate-500">Waiting for first ball...</span>
            ) : (
              recentSix.map((b) => {
                const badge = ballBadge(b);
                return (
                  <span
                    key={b.seq}
                    title={`Seq #${b.seq}: ${b.oversDisplay} ov`}
                    className={`tabular-nums inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-1.5 text-xs font-semibold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Crease Summary */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 px-3 py-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-400">
            Striker *
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-white">{match.striker}</p>
          <p className="tabular-nums text-xs text-slate-400">
            {strikerStats ? `${strikerStats.runs} (${strikerStats.balls}) • ${strikerStats.fours}x4 ${strikerStats.sixes}x6` : '0 (0)'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 px-3 py-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Non-Striker
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-slate-200">{match.nonStriker}</p>
          <p className="tabular-nums text-xs text-slate-400">
            {nonStrikerStats
              ? `${nonStrikerStats.runs} (${nonStrikerStats.balls}) • ${nonStrikerStats.fours}x4 ${nonStrikerStats.sixes}x6`
              : '0 (0)'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 px-3 py-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-sky-400">
            Bowling
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-white">{match.bowler}</p>
          <p className="tabular-nums text-xs text-slate-400">
            {bowlerStats
              ? `${bowlerStats.wickets}-${bowlerStats.runs} (${Math.floor(bowlerStats.legalBalls / 6)}.${bowlerStats.legalBalls % 6} ov)`
              : '0-0 (0.0 ov)'}
          </p>
        </div>
      </div>

      {/* Full Batting & Bowling Scorecard */}
      {showFullCard && (
        <div className="mt-5 border-t border-slate-800/80 pt-4">
          {match.scorecard.completedInnings.length > 0 && (
            <div className="mb-3 flex gap-2">
              {[...match.scorecard.completedInnings, card]
                .filter((c, idx, arr) => arr.findIndex((x) => x.innings === c.innings) === idx)
                .map((inn) => {
                  const isSelected = activeCard.innings === inn.innings;
                  return (
                    <button
                      key={inn.innings}
                      type="button"
                      onClick={() =>
                        setSelectedInnings(inn.innings === card.innings ? null : inn.innings)
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                        isSelected
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                      }`}
                    >
                      Innings {inn.innings}: {inn.battingTeam.split(' ')[0]} ({inn.runs}/{inn.wickets})
                    </button>
                  );
                })}
            </div>
          )}

          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Batting — {activeCard.battingTeam}
          </h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-2 font-medium">Batter</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">B</th>
                  <th className="py-2 px-2 text-right font-medium">4s</th>
                  <th className="py-2 px-2 text-right font-medium">6s</th>
                  <th className="py-2 pl-2 text-right font-medium">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 tabular-nums">
                {batters.map((b) => {
                  const sr = b.balls > 0 ? ((b.runs * 100) / b.balls).toFixed(1) : '0.0';
                  const onCrease =
                    activeCard.innings === match.innings &&
                    (b.name === match.striker || b.name === match.nonStriker);
                  return (
                    <tr key={b.name} className={onCrease ? 'bg-emerald-500/5' : ''}>
                      <td className="py-2 pr-2">
                        <p className="font-medium text-slate-100">
                          {b.name}
                          {b.name === match.striker && activeCard.innings === match.innings ? ' *' : ''}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {b.isOut ? b.dismissal : 'not out'}
                        </p>
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-white">{b.runs}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{b.balls}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{b.fours}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{b.sixes}</td>
                      <td className="py-2 pl-2 text-right text-slate-400">{sr}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Bowling — {activeCard.bowlingTeam}
          </h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-2 font-medium">Bowler</th>
                  <th className="py-2 px-2 text-right font-medium">O</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">W</th>
                  <th className="py-2 pl-2 text-right font-medium">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 tabular-nums">
                {bowlers.map((bw) => {
                  const overs = `${Math.floor(bw.legalBalls / 6)}.${bw.legalBalls % 6}`;
                  const econ =
                    bw.legalBalls > 0 ? ((bw.runs * 6) / bw.legalBalls).toFixed(2) : '0.00';
                  return (
                    <tr key={bw.name}>
                      <td className="py-2 pr-2 font-medium text-slate-100">{bw.name}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{overs}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{bw.runs}</td>
                      <td className="py-2 px-2 text-right font-bold text-emerald-300">{bw.wickets}</td>
                      <td className="py-2 pl-2 text-right text-slate-400">{econ}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
