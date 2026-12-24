import { FormEvent, useEffect, useRef, useState } from 'react';
import { Send, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AuthUser, ChatMessage } from '../types';

interface FanChatProps {
  matchId: string;
  messages: ChatMessage[];
  user: AuthUser | null;
  token: string | null;
  onRequireAuth: () => void;
}

export function FanChat({ matchId, messages, user, token, onRequireAuth }: FanChatProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;

    setSending(true);
    setErrorMsg(null);
    try {
      await api.sendChat(matchId, token, clean);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setErrorMsg(
            `Blocked by AI moderation: ${String(err.details?.reason || 'Abusive language not allowed')}`,
          );
        } else if (err.status === 429) {
          setErrorMsg('Slow down! Rate limit is 5 messages per 10 seconds.');
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg('Failed to send message');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Live Fan Chat"
      className="flex flex-col rounded-lg border border-[#D5DBD6] bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#E6EAE7] pb-2">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#222222]">
            Fan Dugout Chat
          </h3>
          <p className="text-[11px] text-[#666666]">
            AI moderated • Limit 5 msgs / 10s
          </p>
        </div>
        <span className="rounded bg-[#ECEFEF] px-2 py-0.5 text-[11px] font-semibold text-[#4A4A4A]">
          {messages.length} msgs
        </span>
      </div>

      <div className="h-64 overflow-y-auto rounded border border-[#E6EAE7] bg-[#F7F9F8] p-3 space-y-2">
        {messages.length === 0 ? (
          <p className="py-16 text-center text-xs text-[#666666]">
            No fan messages yet. Start cheering!
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="text-xs leading-relaxed">
              <span
                className={`font-bold ${
                  m.userRole === 'admin' ? 'text-amber-700' : 'text-[#009270]'
                }`}
              >
                {m.userName}
              </span>
              {m.userRole === 'admin' && (
                <span className="ml-1 rounded bg-amber-100 px-1 py-0.2 text-[10px] font-bold text-amber-800">
                  ADMIN
                </span>
              )}
              <span className="text-[#666666]">: </span>
              <span className="text-[#222222]">{m.text}</span>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-2 flex items-center gap-2 rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs text-[#D0021B]"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <label htmlFor="fan-chat-input" className="sr-only">
          Write a fan chat message
        </label>
        <input
          id="fan-chat-input"
          type="text"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Cheer your team...' : 'Sign in to join fan chat...'}
          className="flex-1 rounded border border-[#C8D0CB] bg-white px-3 py-2 text-sm text-[#222222] placeholder:text-[#888888] focus:border-[#009270] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send chat message"
          className="inline-flex items-center justify-center rounded bg-[#009270] px-3.5 py-2 text-sm font-bold text-white transition hover:bg-[#007a5e] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270]"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}
