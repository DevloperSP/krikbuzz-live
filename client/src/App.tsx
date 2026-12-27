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
  X,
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
import { KrikbuzzLogo } from './components/KrikbuzzLogo';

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
    <div className="min-h-screen bg-[#E3E6E3] text-[#222222] pb-20 lg:pb-8">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-[#009270] focus:shadow-lg"
      >
        Skip to live scoreboard
      </a>
      {/* Cricbuzz Signature Green Header */}
      <header className="sticky top-0 z-40 shadow-sm">
        <div className="bg-[#009270] text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
            <div className="flex items-center gap-2.5">
              <KrikbuzzLogo className="h-9 w-9 shrink-0 drop-shadow-xs" />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
                    krikbuzz<span className="ml-1.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#009270]">Live</span>
                  </h1>
                  <span
                    aria-live="polite"
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      wsStatus === 'live'
                        ? 'bg-[#D0021B] text-white'
                        : wsStatus === 'offline'
                          ? 'bg-neutral-800 text-rose-200'
                          : 'bg-amber-400 text-neutral-900'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        wsStatus === 'live'
                          ? 'animate-pulse bg-white'
                          : wsStatus === 'offline'
                            ? 'bg-rose-400'
                            : 'animate-ping bg-neutral-900'
                      }`}
                    />
                    {wsStatus === 'live'
                      ? 'LIVE'
                      : wsStatus === 'offline'
                        ? 'OFFLINE'
                        : 'SYNCING'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {push.supported && (
                <button
                  type="button"
                  disabled={push.busy}
                  onClick={() => void push.toggleAlerts()}
                  aria-pressed={push.enabled}
                  title={push.enabled ? 'Wicket alerts enabled (click to disable)' : 'Enable instant wicket alerts'}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    push.enabled
                      ? 'bg-white text-[#009270]'
                      : 'bg-[#007a5e] text-white hover:bg-[#006951]'
                  }`}
                >
                  {push.enabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
                  <span className="sm:hidden">
                    {push.enabled ? 'Alerts On' : 'Alerts'}
                  </span>
                  <span className="hidden sm:inline">
                    {push.enabled ? 'Wicket Alerts On' : 'Wicket Alerts'}
                  </span>
                </button>
              )}

              {user ? (
                <div className="flex items-center gap-2">
                  <span className="hidden rounded bg-[#007a5e] px-2.5 py-1.5 text-xs text-white sm:inline-flex items-center gap-1.5">
                    <span className="font-semibold">{user.name}</span>
                    <span
                      className={`rounded px-1.5 py-0.2 text-[10px] font-bold uppercase ${
                        user.role === 'admin'
                          ? 'bg-amber-300 text-neutral-900'
                          : 'bg-white/20 text-white'
                      }`}
                    >
                      {user.role}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    aria-label="Sign out"
                    className="inline-flex items-center gap-1 rounded bg-[#007a5e] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#006951]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Logout</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded bg-white px-3 py-1.5 text-xs font-bold text-[#009270] transition hover:bg-[#F2F7F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Classic Cricbuzz Charcoal Sub-Nav Strip */}
        <div className="bg-[#4A4A4A] text-white/90 text-[11px] border-b border-[#3A3A3A]">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-3 py-1.5 sm:px-6">
            <div className="flex items-center gap-3 overflow-x-auto whitespace-nowrap">
              <span className="rounded bg-[#333333] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                MATCHES
              </span>
              {match ? (
                <span className="font-medium text-white">
                  {match.teamA.split(' ')[0]} vs {match.teamB.split(' ')[0]} —{' '}
                  <strong className="text-[#4ADE80]">
                    {match.battingTeam.split(' ')[0]} {match.runs}/{match.wickets} ({match.overs})
                  </strong>
                </span>
              ) : (
                <span className="text-neutral-300">Loading match centre...</span>
              )}
            </div>
            <span className="hidden sm:inline text-neutral-300">
              AI Match Centre • Grounded Stats
            </span>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl space-y-4 px-3 pt-4 sm:px-6 focus:outline-none">
        {/* Push / Wicket Alert Status Toast */}
        {push.statusMessage && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2 rounded-lg border border-[#009270]/35 bg-[#EBF7F4] px-3.5 py-2 text-xs font-medium text-[#006B52]"
          >
            <span className="flex items-center gap-2">
              <Bell className="h-3.5 w-3.5 shrink-0 text-[#009270]" />
              {push.statusMessage}
            </span>
            <button
              type="button"
              onClick={push.dismissStatus}
              aria-label="Dismiss alert status"
              className="rounded p-0.5 text-[#006B52] hover:bg-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Live Wicket Alert Banner */}
        {push.wicketBanner && (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-center justify-between gap-3 rounded-lg border border-red-400 bg-[#D0021B] px-4 py-3 text-white shadow-md"
          >
            <div className="flex items-center gap-2.5">
              <Bell className="h-5 w-5 shrink-0 animate-bounce" />
              <div>
                <p className="text-sm font-extrabold">{push.wicketBanner.title}</p>
                <p className="text-xs text-white/90">{push.wicketBanner.body}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={push.dismissWicketBanner}
              aria-label="Dismiss wicket alert"
              className="rounded p-1 text-white/80 hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Offline Banner (PWA Offline Scorecard) */}
        {wsStatus === 'offline' && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
          >
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />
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
            className="flex items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void refreshHttpState()}
              className="inline-flex items-center gap-1.5 rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && !match ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-48 animate-pulse rounded-lg bg-white/80 border border-[#D5DBD6]" />
            <div className="h-64 animate-pulse rounded-lg bg-white/80 border border-[#D5DBD6]" />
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
              className="grid grid-cols-5 gap-1 rounded-lg border border-[#D5DBD6] bg-white p-1 shadow-xs lg:hidden"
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
                    className={`flex flex-col items-center justify-center gap-0.5 rounded py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-[#009270] text-white'
                        : 'text-[#555555] hover:bg-[#F2F5F3] hover:text-[#222222]'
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
                      className="text-xs font-bold text-[#009270] hover:underline"
                    >
                      {desktopShowFullCard ? 'Hide Full Scorecard' : 'View Full Batting & Bowling Scorecard'}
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
