import {
  AuthUser,
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchData,
  MyPrediction,
  PredictionBucket,
} from '../types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function request<T>(
  url: string,
  options?: RequestInit & { token?: string | null },
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };
  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      String(data.error || `Request failed (${res.status})`),
      data,
    );
  }
  return data as T;
}

export const api = {
  signup(payload: { email: string; password: string; name: string }) {
    return request<{ token: string; user: AuthUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  login(payload: { email: string; password: string }) {
    return request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  me(token: string) {
    return request<{ user: AuthUser }>('/api/auth/me', { token });
  },
  getMatches() {
    return request<{ matches: MatchData[]; simulatorPaused: boolean }>('/api/matches');
  },
  getBalls(matchId: string, since = 0) {
    return request<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?since=${since}`);
  },
  getLeaderboard(matchId: string) {
    return request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`);
  },
  getMyPredictions(matchId: string, token: string) {
    return request<{ predictions: MyPrediction[] }>(
      `/api/matches/${matchId}/predictions/mine`,
      { token },
    );
  },
  submitPrediction(
    matchId: string,
    token: string,
    payload: { innings: number; over: number; bucket: PredictionBucket },
  ) {
    return request<{ prediction: MyPrediction }>(`/api/matches/${matchId}/predictions`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  getChat(matchId: string) {
    return request<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`);
  },
  sendChat(matchId: string, token: string, text: string) {
    return request<{ message: ChatMessage }>(`/api/matches/${matchId}/chat`, {
      method: 'POST',
      token,
      body: JSON.stringify({ text }),
    });
  },
  askMatch(matchId: string, question: string) {
    return request<{
      answer: string;
      grounded: boolean;
      refused: boolean;
      source: 'ai' | 'deterministic';
    }>(`/api/matches/${matchId}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
  },
  simulate(matchId: string, token: string, body: Record<string, unknown>) {
    return request<{
      ok: boolean;
      match: MatchData;
      balls?: BallEvent[];
      simulatorPaused?: boolean;
    }>(`/api/matches/${matchId}/simulate`, {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    });
  },
  getVapidKey() {
    return request<{ publicKey: string }>('/api/push/vapid-key');
  },
  subscribePush(matchId: string, subscription: PushSubscriptionJSON) {
    return request<{ ok: boolean }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ matchId, subscription }),
    });
  },
};
