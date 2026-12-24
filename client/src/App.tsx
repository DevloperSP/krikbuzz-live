import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  BellOff,
  Bot,
  LogIn,
  LogOut,
  MessageSquare,
  RefreshCw,
  Target,
  WifiOff,
} from 'lucide-react';
import { api } from './api/client';
import { AuthUser } from './types';
import { useMatchSocket } from './hooks/useMatchSocket';
import { usePushAlerts } from './hooks/usePushAlerts';
import { Scoreboard } from './components/Scoreboard';
import { BallFeed } from './components/BallFeed';
import { PredictionPanel } from './components/PredictionPanel';
import { FanChat } from './components/FanChat';
import { AskMatch } from './components/AskMatch';
import { AuthModal } from './components/AuthModal';
import { AdminControls } from './components/AdminControls';
import { InningsSummaryBanner } from './components/InningsSummaryBanner';

type MobileTab = 'feed' | 'scorecard' | 'predict' | 'chat' | 'ask';

const MATCH_ID = 'demo';

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('krikbuzz:token'));
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const raw = localStorage.getItem('krikbuzz:user');
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [desktopShowFullCard, setDesktopShowFullCard] = useState(false);
  const [predictionRefreshSignal, setPredictionRefreshSignal] = useState(0);

  const push = usePushAlerts(MATCH_ID);

  const handleWicket = useCallback(
    (ball: Parameters<typeof push.triggerWicketNotification>[0], m: Parameters<typeof push.triggerWicketNotification>[1]) => {
      void push.triggerWicketNotification(ball, m);
    },
    [push.triggerWicketNotification],
  );

  const handleOverScored = useCallback(() => {
    setPredictionRefreshSignal((n) => n + 1);
  }, []);

  const {
    match,
    balls,
    leaderboard,
    chatMessages,
    inningsBanner,
    clearInningsBanner,
    wsStatus,
    simulatorPaused,
    setSimulatorPaused,
    loading,
    error,
    lastSeq,
    refreshHttpState,
  } = useMatchSocket(MATCH_ID, {
    onWicket: handleWicket,
    onOverScored: handleOverScored,
  });

  // Validate stored token on mount
  useEffect(() => {
    if (!token) return;
    api
      .me(token)
      .then((res) => {
        setUser(res.user);
        localStorage.setItem('krikbuzz:user', JSON.stringify(res.user));
      })
      .catch(() => {
        localStorage.removeItem('krikbuzz:token');
        localStorage.removeItem('krikbuzz:user');
        setToken(null);
        setUser(null);
      });
  }, [token]);

  const handleAuthSuccess = (newToken: string, newUser: AuthUser) => {
    localStorage.setItem('krikbuzz:token', newToken);
    localStorage.setItem('krikbuzz:user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem('krikbuzz:token');
    localStorage.removeItem('krikbuzz:user');
    setToken(null);
    setUser(null);
  };

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100 pb-20 lg:pb-8">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#070B12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                  Krikbuzz <span className="text-emerald-400">Live</span>
                </h1>
                <span
                  aria-live="polite"
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                    wsStatus === 'live'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : wsStatus === 'offline'
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      wsStatus === 'live'
                        ? 'animate-pulse bg-emerald-400'
                        : wsStatus === 'offline'
                          ? 'bg-rose-400'
                          : 'animate-ping bg-amber-400'
                    }`}
                  />
                  {wsStatus === 'live'
                    ? 'LIVE'
                    : wsStatus === 'offline'
                      ? 'OFFLINE'
                      : 'SYNCING'}
                </span>
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Real-Time AI Match Centre • Sequenced Replay • Grounded Q&amp;A
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {push.supported && (
              <button
                type="button"
                disabled={push.busy}
                onClick={() => void push.toggleAlerts()}
                aria-pressed={push.enabled}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  push.enabled
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                }`}
              >
                {push.enabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">
                  {push.enabled ? 'Wicket Alerts On' : 'Wicket Alerts'}
                </span>
              </button>
            )}

            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 sm:inline-flex items-center gap-1.5">
                  <span className="font-semibold">{user.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.2 text-[10px] font-bold uppercase ${
                      user.role === 'admin'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {user.role}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-600 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-3 pt-4 sm:px-6">
        {/* Offline Banner (PWA Offline Scorecard) */}
        {wsStatus === 'offline' && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200"
          >
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong>Offline Mode:</strong> Showing cached PWA scorecard (last seq #{lastSeq}). Missed balls will replay automatically when connection returns.
              </span>
            </div>
          </div>
        )}

        {/* Error Alert */}
        {error && !match && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void refreshHttpState()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && !match ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-48 animate-pulse rounded-2xl bg-slate-900" />
            <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />
          </div>
        ) : match ? (
          <>
            {user?.role === 'admin' && token && (
              <AdminControls
                matchId={MATCH_ID}
                token={token}
                paused={simulatorPaused}
                onPausedChange={setSimulatorPaused}
              />
            )}

            {inningsBanner && (
              <InningsSummaryBanner
                summary={inningsBanner}
                onDismiss={clearInningsBanner}
              />
            )}

            {/* Mobile Tab Switcher */}
            <nav
              aria-label="Match sections"
              role="tablist"
              className="grid grid-cols-5 gap-1 rounded-xl border border-slate-800 bg-[#0D1420] p-1 lg:hidden"
            >
              {(
                [
                  { id: 'feed', label: 'Live', icon: Activity },
                  { id: 'scorecard', label: 'Card', icon: Target },
                  { id: 'predict', label: 'Predict', icon: Target },
                  { id: 'chat', label: 'Chat', icon: MessageSquare },
                  { id: 'ask', label: 'Ask AI', icon: Bot },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = mobileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setMobileTab(tab.id)}
                    className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {/* Desktop Grid + Mobile Active Tab */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left Primary Column */}
              <div className="space-y-4 lg:col-span-7">
                <div className="space-y-2">
                  <Scoreboard
                    match={match}
                    balls={balls}
                    showFullCard={mobileTab === 'scorecard' || desktopShowFullCard}
                  />
                  <div className="hidden justify-end lg:flex">
                    <button
                      type="button"
                      onClick={() => setDesktopShowFullCard((v) => !v)}
                      className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                    >
                      {desktopShowFullCard ? 'Hide Full Scorecard' : 'Show Full Batting & Bowling Scorecard'}
                    </button>
                  </div>
                </div>

                <div className={mobileTab === 'feed' ? 'block' : 'hidden lg:block'}>
                  <BallFeed balls={balls} loading={loading} />
                </div>

                <div className={mobileTab === 'ask' ? 'block' : 'hidden lg:block'}>
                  <AskMatch matchId={MATCH_ID} />
                </div>
              </div>

              {/* Right Secondary Column */}
              <div className="space-y-4 lg:col-span-5">
                <div className={mobileTab === 'predict' ? 'block' : 'hidden lg:block'}>
                  <PredictionPanel
                    match={match}
                    user={user}
                    token={token}
                    leaderboard={leaderboard}
                    onRequireAuth={() => setAuthModalOpen(true)}
                    refreshSignal={predictionRefreshSignal}
                  />
                </div>

                <div className={mobileTab === 'chat' ? 'block' : 'hidden lg:block'}>
                  <FanChat
                    matchId={MATCH_ID}
                    messages={chatMessages}
                    user={user}
                    token={token}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                </div>
              </div>
            </div>
          </>
        ) : null}
      </main>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
