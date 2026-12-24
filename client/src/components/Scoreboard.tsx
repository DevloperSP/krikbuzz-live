import { useState } from 'react';
import { BallEvent, BatterStats, BowlerStats, MatchData } from '../types';

interface ScoreboardProps {
  match: MatchData;
  balls: BallEvent[];
  showFullCard?: boolean;
}

function ballBadge(b: BallEvent): { label: string; cls: string } {
  if (b.isWicket) return { label: 'W', cls: 'bg-[#D0021B] text-white border-[#D0021B] font-bold' };
  if (b.extraType === 'wide') return { label: `${b.runs}wd`, cls: 'bg-sky-50 text-sky-700 border-sky-300' };
  if (b.extraType === 'no_ball') return { label: `${b.runs}nb`, cls: 'bg-sky-50 text-sky-700 border-sky-300' };
  if (b.extraType === 'bye' || b.extraType === 'leg_bye') {
    return { label: `${b.runs}${b.extraType === 'bye' ? 'b' : 'lb'}`, cls: 'bg-neutral-100 text-neutral-700 border-neutral-300' };
  }
  if (b.batRuns === 6) return { label: '6', cls: 'bg-amber-500 text-white border-amber-600 font-bold' };
  if (b.batRuns === 4) return { label: '4', cls: 'bg-[#009270] text-white border-[#007a5e] font-bold' };
  if (b.runs === 0) return { label: '•', cls: 'bg-[#F2F4F3] text-[#666666] border-[#D5DBD6]' };
  return { label: String(b.runs), cls: 'bg-white text-[#222222] border-[#C8D0CB]' };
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
      className="rounded-lg border border-[#D5DBD6] bg-white p-4 shadow-xs sm:p-5"
    >
      {/* Match Top Meta */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EAE7] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded bg-[#D0021B]/10 px-2 py-0.5 text-[11px] font-bold uppercase text-[#D0021B]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#D0021B]" />
              {match.status === 'completed' ? 'MATCH RESULT' : `INNINGS ${match.innings}`}
            </span>
            <span className="text-xs font-medium text-[#666666]">
              {match.format} • Cycle #{match.cycleNumber}
            </span>
          </div>
          <h2 className="mt-1 text-base font-bold text-[#222222] sm:text-lg">{match.title}</h2>
          <p className="text-xs text-[#666666]">{match.venue}</p>
        </div>

        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#666666]">
            Seq #{match.lastSeq}
          </p>
          <p className="text-xs font-semibold text-[#222222]">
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
          <p className="text-xs font-bold uppercase tracking-wider text-[#009270]">
            {match.battingTeam}
          </p>
          <div className="mt-0.5 flex items-baseline gap-2.5">
            <span className="tabular-nums text-4xl font-extrabold tracking-tight text-[#222222] sm:text-5xl">
              {match.runs}/{match.wickets}
            </span>
            <span className="tabular-nums text-lg font-semibold text-[#555555]">
              ({match.overs} / {match.maxOvers} ov)
            </span>
          </div>
          {match.resultText ? (
            <p className="mt-1.5 text-sm font-bold text-[#1866DB]">{match.resultText}</p>
          ) : runsNeeded !== null ? (
            <p className="mt-1.5 text-xs font-semibold text-[#D0021B]">
              {match.battingTeam} need <span className="font-bold">{runsNeeded}</span> runs in{' '}
              <span className="font-bold">{ballsLeft}</span> balls
              {reqRate ? ` (RRR ${reqRate})` : ''}
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-[#666666]">
              vs {match.bowlingTeam} • CRR{' '}
              <span className="tabular-nums font-bold text-[#222222]">{match.runRate.toFixed(2)}</span>
            </p>
          )}
        </div>

        {/* CRR & Recent Balls Strip */}
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex items-center gap-2 text-xs text-[#4A4A4A]">
            <span className="rounded bg-[#ECEFEF] px-2.5 py-1 border border-[#DCE1DD]">
              CRR <strong className="tabular-nums text-[#009270]">{match.runRate.toFixed(2)}</strong>
            </span>
            <span className="rounded bg-[#ECEFEF] px-2.5 py-1 border border-[#DCE1DD]">
              Over <strong className="tabular-nums text-[#222222]">{match.activeOver}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" aria-label="Recent deliveries">
            {recentSix.length === 0 ? (
              <span className="text-xs text-[#666666]">Waiting for first ball...</span>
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
        <div className="rounded border border-[#DCE1DD] bg-[#F7F9F8] px-3 py-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#009270]">
            Batter (Striker) *
          </p>
          <p className="mt-0.5 truncate text-sm font-bold text-[#222222]">{match.striker}</p>
          <p className="tabular-nums text-xs text-[#555555]">
            {strikerStats ? `${strikerStats.runs} (${strikerStats.balls}) • ${strikerStats.fours}x4 ${strikerStats.sixes}x6` : '0 (0)'}
          </p>
        </div>

        <div className="rounded border border-[#DCE1DD] bg-[#F7F9F8] px-3 py-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
            Non-Striker
          </p>
          <p className="mt-0.5 truncate text-sm font-bold text-[#222222]">{match.nonStriker}</p>
          <p className="tabular-nums text-xs text-[#555555]">
            {nonStrikerStats
              ? `${nonStrikerStats.runs} (${nonStrikerStats.balls}) • ${nonStrikerStats.fours}x4 ${nonStrikerStats.sixes}x6`
              : '0 (0)'}
          </p>
        </div>

        <div className="rounded border border-[#DCE1DD] bg-[#F7F9F8] px-3 py-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#1866DB]">
            Bowler
          </p>
          <p className="mt-0.5 truncate text-sm font-bold text-[#222222]">{match.bowler}</p>
          <p className="tabular-nums text-xs text-[#555555]">
            {bowlerStats
              ? `${bowlerStats.wickets}-${bowlerStats.runs} (${Math.floor(bowlerStats.legalBalls / 6)}.${bowlerStats.legalBalls % 6} ov)`
              : '0-0 (0.0 ov)'}
          </p>
        </div>
      </div>

      {/* Full Batting & Bowling Scorecard */}
      {showFullCard && (
        <div className="mt-5 border-t border-[#E6EAE7] pt-4">
          {match.scorecard.completedInnings.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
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
                      className={`rounded px-3 py-1.5 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270] ${
                        isSelected
                          ? 'bg-[#009270] text-white'
                          : 'bg-[#ECEFEF] text-[#4A4A4A] hover:bg-[#DFE5E2]'
                      }`}
                    >
                      Innings {inn.innings}: {inn.battingTeam.split(' ')[0]} ({inn.runs}/{inn.wickets})
                    </button>
                  );
                })}
            </div>
          )}

          <div className="rounded-t bg-[#ECEFEF] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-[#4A4A4A]">
            Batter — {activeCard.battingTeam}
          </div>
          <div className="overflow-x-auto border border-t-0 border-[#E6EAE7]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6EAE7] bg-[#F7F9F8] text-[#666666]">
                  <th className="py-2 pl-3 pr-2 font-semibold">Batter</th>
                  <th className="py-2 px-2 text-right font-semibold">R</th>
                  <th className="py-2 px-2 text-right font-semibold">B</th>
                  <th className="py-2 px-2 text-right font-semibold">4s</th>
                  <th className="py-2 px-2 text-right font-semibold">6s</th>
                  <th className="py-2 pl-2 pr-3 text-right font-semibold">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFEF] tabular-nums">
                {batters.map((b) => {
                  const sr = b.balls > 0 ? ((b.runs * 100) / b.balls).toFixed(1) : '0.0';
                  const onCrease =
                    activeCard.innings === match.innings &&
                    (b.name === match.striker || b.name === match.nonStriker);
                  return (
                    <tr key={b.name} className={onCrease ? 'bg-[#EBF7F4]' : 'bg-white'}>
                      <td className="py-2 pl-3 pr-2">
                        <p className="font-semibold text-[#1866DB]">
                          {b.name}
                          {b.name === match.striker && activeCard.innings === match.innings ? ' *' : ''}
                        </p>
                        <p className="text-[11px] text-[#666666]">
                          {b.isOut ? b.dismissal : 'not out'}
                        </p>
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-[#222222]">{b.runs}</td>
                      <td className="py-2 px-2 text-right text-[#4A4A4A]">{b.balls}</td>
                      <td className="py-2 px-2 text-right text-[#4A4A4A]">{b.fours}</td>
                      <td className="py-2 px-2 text-right text-[#4A4A4A]">{b.sixes}</td>
                      <td className="py-2 pl-2 pr-3 text-right text-[#666666]">{sr}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 rounded-t bg-[#ECEFEF] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-[#4A4A4A]">
            Bowler — {activeCard.bowlingTeam}
          </div>
          <div className="overflow-x-auto border border-t-0 border-[#E6EAE7]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6EAE7] bg-[#F7F9F8] text-[#666666]">
                  <th className="py-2 pl-3 pr-2 font-semibold">Bowler</th>
                  <th className="py-2 px-2 text-right font-semibold">O</th>
                  <th className="py-2 px-2 text-right font-semibold">R</th>
                  <th className="py-2 px-2 text-right font-semibold">W</th>
                  <th className="py-2 pl-2 pr-3 text-right font-semibold">ECO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFEF] tabular-nums bg-white">
                {bowlers.map((bw) => {
                  const overs = `${Math.floor(bw.legalBalls / 6)}.${bw.legalBalls % 6}`;
                  const econ =
                    bw.legalBalls > 0 ? ((bw.runs * 6) / bw.legalBalls).toFixed(2) : '0.00';
                  return (
                    <tr key={bw.name}>
                      <td className="py-2 pl-3 pr-2 font-semibold text-[#1866DB]">{bw.name}</td>
                      <td className="py-2 px-2 text-right text-[#4A4A4A]">{overs}</td>
                      <td className="py-2 px-2 text-right text-[#4A4A4A]">{bw.runs}</td>
                      <td className="py-2 px-2 text-right font-bold text-[#009270]">{bw.wickets}</td>
                      <td className="py-2 pl-2 pr-3 text-right text-[#666666]">{econ}</td>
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
