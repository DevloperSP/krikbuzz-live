import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchData,
} from '../types';

export type WsStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

const CACHE_KEY_MATCH = (id: string) => `krikbuzz:match:${id}`;
const CACHE_KEY_BALLS = (id: string) => `krikbuzz:balls:${id}`;
const CACHE_KEY_SEQ = (id: string) => `krikbuzz:lastSeq:${id}`;

function readCachedJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function useMatchSocket(
  matchId: string,
  options?: {
    onWicket?: (ball: BallEvent, match: MatchData | null) => void;
    onOverScored?: () => void;
  },
) {
  const [match, setMatch] = useState<MatchData | null>(() =>
    readCachedJson<MatchData | null>(CACHE_KEY_MATCH(matchId), null),
  );
  const [balls, setBalls] = useState<BallEvent[]>(() =>
    readCachedJson<BallEvent[]>(CACHE_KEY_BALLS(matchId), []),
  );
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [inningsBanner, setInningsBanner] = useState<InningsSummary | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting',
  );
  const [simulatorPaused, setSimulatorPaused] = useState(false);
  const [loading, setLoading] = useState(() => !readCachedJson(CACHE_KEY_MATCH(matchId), null));
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(Date.now());
  const [replayedCount, setReplayedCount] = useState<number>(0);

  const lastSeqRef = useRef<number>(
    Number(readCachedJson<number>(CACHE_KEY_SEQ(matchId), 0)) || 0,
  );
  const matchRef = useRef<MatchData | null>(match);
  matchRef.current = match;

  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const persistCache = useCallback(
    (nextMatch: MatchData | null, nextBalls: BallEvent[], seq: number) => {
      try {
        if (nextMatch) {
          localStorage.setItem(CACHE_KEY_MATCH(matchId), JSON.stringify(nextMatch));
        }
        localStorage.setItem(CACHE_KEY_BALLS(matchId), JSON.stringify(nextBalls.slice(0, 60)));
        localStorage.setItem(CACHE_KEY_SEQ(matchId), String(seq));
      } catch {
        // Ignore storage quota errors
      }
    },
    [matchId],
  );

  // Initial HTTP hydration (scorecard, leaderboard, chat)
  const refreshHttpState = useCallback(async () => {
    try {
      const [matchesRes, lbRes, chatRes] = await Promise.all([
        api.getMatches(),
        api.getLeaderboard(matchId),
        api.getChat(matchId),
      ]);
      const found = matchesRes.matches.find((m) => m.id === matchId) ?? matchesRes.matches[0];
      if (found) {
        setMatch(found);
        setSimulatorPaused(matchesRes.simulatorPaused);
        if (found.inningsSummaries.length > 0) {
          setInningsBanner(found.inningsSummaries[found.inningsSummaries.length - 1]);
        }
        // If our cached balls are empty or very stale, pull recent balls from REST
        const minSince = Math.max(0, found.lastSeq - 40);
        if (lastSeqRef.current === 0 || lastSeqRef.current < minSince) {
          const ballsRes = await api.getBalls(matchId, minSince);
          const orderedDesc = [...ballsRes.balls].sort((a, b) => b.seq - a.seq);
          const maxSeq = orderedDesc[0]?.seq ?? found.lastSeq;
          lastSeqRef.current = maxSeq;
          setBalls(orderedDesc);
          persistCache(found, orderedDesc, maxSeq);
        } else {
          persistCache(found, balls, lastSeqRef.current);
        }
      }
      setLeaderboard(lbRes.leaderboard);
      setChatMessages(chatRes.messages);
      setError(null);
      setLoading(false);
    } catch (err) {
      setLoading(false);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setWsStatus('offline');
      } else {
        setError((err as Error).message || 'Could not reach server');
      }
    }
  }, [matchId, persistCache]);

  useEffect(() => {
    void refreshHttpState();
  }, [refreshHttpState]);

  // WebSocket lifecycle with exponential backoff & seq replay
  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let retryTimeout: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setWsStatus('offline');
        return;
      }

      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const wsUrl = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(
        matchId,
      )}&since=${since}`;

      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setWsStatus('live');
        setError(null);
        setReplayedCount(0);
      };

      socket.onmessage = (evt) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(evt.data as string) as Record<string, unknown>;
          const type = msg.type as string;

          if (type === 'snapshot') {
            const snapMatch = msg.match as MatchData | undefined;
            if (snapMatch) {
              setMatch(snapMatch);
              setLoading(false);
            }
            return;
          }

          if (type === 'ball') {
            const incomingBall = msg.ball as BallEvent;
            const incomingMatch = msg.match as MatchData | undefined;
            const seq = Number(msg.seq ?? incomingBall?.seq);
            const isReplayChunk = !incomingMatch; // replay events come from DB without live match object

            if (incomingBall && Number.isFinite(seq)) {
              const prevSeq = lastSeqRef.current;
              if (seq > prevSeq) {
                lastSeqRef.current = seq;
                if (isReplayChunk) {
                  setReplayedCount((c) => c + 1);
                }
                setBalls((prev) => {
                  if (prev.some((b) => b.seq === seq)) return prev;
                  const next = [incomingBall, ...prev].slice(0, 80);
                  persistCache(incomingMatch ?? matchRef.current, next, seq);
                  return next;
                });
                if (!isReplayChunk && incomingBall.isWicket) {
                  callbacksRef.current?.onWicket?.(incomingBall, incomingMatch ?? matchRef.current);
                }
              }
            }
            if (incomingMatch) {
              setMatch(incomingMatch);
              persistCache(incomingMatch, balls, lastSeqRef.current);
            }
            setLastUpdatedAt(Date.now());
            return;
          }

          if (type === 'commentary') {
            const seq = Number(msg.seq);
            const commentary = String(msg.commentary || '');
            const source = String(msg.commentarySource || 'ai');
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === seq ? { ...b, commentary, commentarySource: source } : b,
              ),
            );
            return;
          }

          if (type === 'chat') {
            const chatMsg = msg.message as ChatMessage;
            if (chatMsg?.id) {
              setChatMessages((prev) => {
                if (prev.some((m) => m.id === chatMsg.id)) return prev;
                return [...prev, chatMsg].slice(-60);
              });
            }
            return;
          }

          if (type === 'leaderboard') {
            const lb = msg.leaderboard as LeaderboardEntry[] | undefined;
            if (lb) {
              setLeaderboard(lb);
              callbacksRef.current?.onOverScored?.();
            }
            return;
          }

          if (type === 'innings_summary') {
            const summary = msg.summary as InningsSummary | undefined;
            if (summary) {
              setInningsBanner(summary);
              setMatch((prev) =>
                prev
                  ? {
                      ...prev,
                      inningsSummaries: [
                        ...prev.inningsSummaries.filter((s) => s.innings !== summary.innings),
                        summary,
                      ],
                    }
                  : prev,
              );
            }
            return;
          }

          if (type === 'match_reset') {
            const resetMatch = msg.match as MatchData | undefined;
            if (resetMatch) {
              setMatch(resetMatch);
              setInningsBanner(null);
            }
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setWsStatus('offline');
          return;
        }
        setWsStatus('reconnecting');
        const delayMs = Math.min(8000, 1000 * 2 ** attempt);
        attempt += 1;
        retryTimeout = window.setTimeout(connect, delayMs);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    const handleOnline = () => {
      if (retryTimeout) window.clearTimeout(retryTimeout);
      attempt = 0;
      void refreshHttpState();
      if (!socket || socket.readyState === WebSocket.CLOSED) {
        connect();
      }
    };

    const handleOffline = () => {
      setWsStatus('offline');
      socket?.close();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (retryTimeout) window.clearTimeout(retryTimeout);
      socket?.close();
    };
  }, [matchId, persistCache, refreshHttpState]);

  const clearInningsBanner = useCallback(() => setInningsBanner(null), []);

  return {
    match,
    setMatch,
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
    lastUpdatedAt,
    replayedCount,
    lastSeq: lastSeqRef.current,
    refreshHttpState,
  };
}
