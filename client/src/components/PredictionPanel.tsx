import { useCallback, useEffect, useState } from 'react';
import { Lock, Trophy, CheckCircle2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import {
  AuthUser,
  LeaderboardEntry,
  MatchData,
  MyPrediction,
  PredictionBucket,
} from '../types';

interface PredictionPanelProps {
  match: MatchData;
  user: AuthUser | null;
  token: string | null;
  leaderboard: LeaderboardEntry[];
  onRequireAuth: () => void;
  refreshSignal: number;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5 Runs', hint: 'Tight over / wicket' },
  { value: '6-10', label: '6–10 Runs', hint: 'Balanced scoring' },
  { value: '11+', label: '11+ Runs', hint: 'Boundary blitz' },
];

export function PredictionPanel({
  match,
  user,
  token,
  leaderboard,
  onRequireAuth,
  refreshSignal,
}: PredictionPanelProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [myPredictions, setMyPredictions] = useState<MyPrediction[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadMine = useCallback(async () => {
    if (!token) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(match.id, token);
      setMyPredictions(res.predictions);
    } catch {
      // Ignore transient refresh failures
    }
  }, [match.id, token]);

  useEffect(() => {
    void loadMine();
  }, [loadMine, refreshSignal, match.innings, match.currentOver]);

  const targetOver = match.nextPredictableOver;
  const alreadyPredictedForTarget =
    targetOver !== null &&
    myPredictions.some((p) => p.innings === match.innings && p.over === targetOver);

  const canPredict =
    match.status !== 'completed' &&
    targetOver !== null &&
    targetOver > match.currentOver &&
    !alreadyPredictedForTarget;

  const handleSubmit = async () => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    if (!targetOver) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      await api.submitPrediction(match.id, token, {
        innings: match.innings,
        over: targetOver,
        bucket: selectedBucket,
      });
      setFeedback({
        type: 'ok',
        text: `Locked in ${selectedBucket} runs for Over ${targetOver} (Innings ${match.innings})!`,
      });
      await loadMine();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not submit prediction';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <section
        aria-label="Over Run Predictions"
        className="rounded-lg border border-[#D5DBD6] bg-white p-4 shadow-xs"
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#E6EAE7] pb-2.5">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#222222]">
              Predict Next Over Runs
            </h3>
            <p className="mt-0.5 text-xs text-[#666666]">
              Exact bucket: <strong className="text-[#009270]">+10 pts</strong> • Adjacent:{' '}
              <strong className="text-amber-600">+3 pts</strong>
            </p>
          </div>
          {targetOver ? (
            <span className="rounded bg-[#EBF7F4] px-2.5 py-1 text-xs font-bold text-[#009270] border border-[#009270]/30">
              Inn {match.innings} • Over {targetOver}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded bg-[#ECEFEF] px-2.5 py-1 text-xs font-semibold text-[#555555]">
              <Lock className="h-3 w-3" /> Innings End
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Select runs bucket">
          {BUCKETS.map((b) => {
            const active = selectedBucket === b.value;
            return (
              <button
                key={b.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!canPredict || submitting}
                onClick={() => setSelectedBucket(b.value)}
                className={`rounded border p-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270] ${
                  active
                    ? 'border-[#009270] bg-[#EBF7F4] text-[#222222]'
                    : 'border-[#DCE1DD] bg-[#F7F9F8] text-[#4A4A4A] hover:border-[#009270]/50'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <div className="text-sm font-bold text-[#222222]">{b.label}</div>
                <div className="mt-0.5 text-[11px] text-[#666666]">{b.hint}</div>
              </button>
            );
          })}
        </div>

        <div className="mt-3">
          {!user ? (
            <button
              type="button"
              onClick={onRequireAuth}
              className="w-full rounded bg-[#009270] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#007a5e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270]"
            >
              Sign in to Predict Over {targetOver ?? ''}
            </button>
          ) : alreadyPredictedForTarget ? (
            <div className="flex items-center gap-2 rounded border border-[#009270]/30 bg-[#EBF7F4] px-3 py-2 text-xs font-medium text-[#006B52]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#009270]" />
              Prediction locked for Over {targetOver}. Scoring happens when Over {targetOver} ends!
            </div>
          ) : (
            <button
              type="button"
              disabled={!canPredict || submitting}
              onClick={handleSubmit}
              className="w-full rounded bg-[#009270] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#007a5e] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270]"
            >
              {submitting
                ? 'Locking prediction...'
                : targetOver
                  ? `Lock Prediction (${selectedBucket}) for Over ${targetOver}`
                  : 'Waiting for next innings'}
            </button>
          )}
        </div>

        {feedback && (
          <p
            role="status"
            className={`mt-2 text-xs font-medium ${
              feedback.type === 'ok' ? 'text-[#009270]' : 'text-[#D0021B]'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {myPredictions.length > 0 && (
          <div className="mt-4 border-t border-[#E6EAE7] pt-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#666666]">
              Your Predictions
            </h4>
            <ul className="mt-2 space-y-1.5 max-h-36 overflow-y-auto">
              {myPredictions.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between rounded border border-[#E6EAE7] bg-[#F7F9F8] px-3 py-1.5 text-xs"
                >
                  <span className="text-[#4A4A4A]">
                    Inn {p.innings} Ov {p.over}:{' '}
                    <strong className="text-[#222222]">{p.bucket}</strong>
                  </span>
                  {p.status === 'scored' ? (
                    <span
                      className={`tabular-nums font-bold ${
                        p.pointsAwarded === 10
                          ? 'text-[#009270]'
                          : p.pointsAwarded === 3
                            ? 'text-amber-600'
                            : 'text-[#666666]'
                      }`}
                    >
                      +{p.pointsAwarded} pts ({p.actualRuns}r)
                    </span>
                  ) : (
                    <span className="text-[#666666]">Pending</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Live Leaderboard */}
      <section
        aria-label="Prediction Leaderboard"
        className="rounded-lg border border-[#D5DBD6] bg-white p-4 shadow-xs"
      >
        <div className="mb-3 flex items-center gap-2 border-b border-[#E6EAE7] pb-2">
          <Trophy className="h-4 w-4 text-amber-500" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#222222]">
            Fan Leaderboard
          </h3>
        </div>

        {leaderboard.length === 0 ? (
          <p className="rounded border border-dashed border-[#C8D0CB] p-4 text-center text-xs text-[#666666]">
            No predictions scored yet — predict the next over to claim #1!
          </p>
        ) : (
          <ol className="space-y-1.5">
            {leaderboard.slice(0, 10).map((entry) => (
              <li
                key={entry.userId}
                className={`flex items-center justify-between rounded px-3 py-2 text-xs ${
                  user?.id === entry.userId
                    ? 'border border-[#009270]/40 bg-[#EBF7F4]'
                    : 'bg-[#F7F9F8] border border-[#E6EAE7]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="tabular-nums inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#ECEFEF] text-[11px] font-bold text-[#222222]">
                    {entry.rank}
                  </span>
                  <span className="truncate font-bold text-[#222222]">{entry.name}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-[11px] text-[#666666]">
                    {entry.exactHits} exact
                  </span>
                  <span className="font-bold text-[#009270]">{entry.points} pts</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
