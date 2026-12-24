import { useState } from 'react';
import { FastForward, Pause, Play, RotateCcw, Shield, Zap } from 'lucide-react';
import { api, ApiError } from '../api/client';

interface AdminControlsProps {
  matchId: string;
  token: string;
  paused: boolean;
  onPausedChange: (paused: boolean) => void;
}

export function AdminControls({
  matchId,
  token,
  paused,
  onPausedChange,
}: AdminControlsProps) {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const runSim = async (body: Record<string, unknown>, label: string) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.simulate(matchId, token, body);
      if (typeof res.simulatorPaused === 'boolean') {
        onPausedChange(res.simulatorPaused);
      }
      setStatusMsg(label);
    } catch (err) {
      setStatusMsg(err instanceof ApiError ? err.message : 'Admin action failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Admin Simulator Controls"
      className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
          <Shield className="h-4 w-4 text-amber-700" />
          Admin Match Director
        </div>
        {statusMsg && <span className="text-xs font-medium text-amber-800">{statusMsg}</span>}
      </div>

      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({}, 'Bowled 1 ball')}
          className="inline-flex items-center gap-1 rounded bg-[#009270] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#007a5e] disabled:opacity-50"
        >
          <Zap className="h-3.5 w-3.5" /> +1 Ball
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({ count: 6 }, 'Simulated 6 balls')}
          className="inline-flex items-center gap-1 rounded border border-[#C8D0CB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#222222] hover:bg-[#F7F9F8] disabled:opacity-50"
        >
          <FastForward className="h-3.5 w-3.5" /> +6 Balls
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void runSim({ isWicket: true, wicketType: 'bowled' }, 'Triggered Wicket')
          }
          className="inline-flex items-center gap-1 rounded border border-red-300 bg-[#D0021B] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
        >
          Wicket!
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void runSim({ action: paused ? 'resume' : 'pause' }, paused ? 'Resumed' : 'Paused')
          }
          className="inline-flex items-center gap-1 rounded border border-[#C8D0CB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#222222] hover:bg-[#F7F9F8] disabled:opacity-50"
        >
          {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          {paused ? 'Resume Auto' : 'Pause Auto'}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({ action: 'reset' }, 'Started new cycle')}
          className="inline-flex items-center gap-1 rounded border border-[#C8D0CB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#555555] hover:bg-[#F7F9F8] disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Next Cycle
        </button>
      </div>
    </section>
  );
}
