import { FormEvent, useCallback, useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Volume2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useVoiceInput } from '../hooks/useVoiceInput';

interface AskMatchProps {
  matchId: string;
}

interface QaItem {
  id: number;
  question: string;
  answer: string;
  refused: boolean;
  source: string;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the current score and run rate?',
  'What will the weather be tomorrow?',
];

export function AskMatch({ matchId }: AskMatchProps) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const [history, setHistory] = useState<QaItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const submitQuestion = useCallback(
    async (qText: string) => {
      const clean = qText.trim();
      if (!clean) return;
      setAsking(true);
      setError(null);
      try {
        const res = await api.askMatch(matchId, clean);
        setHistory((prev) => [
          {
            id: Date.now(),
            question: clean,
            answer: res.answer,
            refused: res.refused,
            source: res.source,
          },
          ...prev,
        ]);
        setQuestion('');
        if (readAloud) {
          speakAnswer(res.answer);
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed to query match analyst');
      } finally {
        setAsking(false);
      }
    },
    [matchId, readAloud],
  );

  const { supported: voiceSupported, listening, voiceError, startListening, speakAnswer } =
    useVoiceInput((transcript) => {
      setQuestion(transcript);
      void submitQuestion(transcript);
    });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section
      aria-label="Ask the Match AI Analyst"
      className="rounded-2xl border border-slate-800/90 bg-[#0D1420] p-4 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Ask the Match
          </h3>
          <p className="text-[11px] text-slate-400">
            Strictly grounded in live DB stats — refuses unrecorded trivia
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReadAloud((v) => !v)}
          aria-pressed={readAloud}
          title="Toggle spoken voice answers"
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            readAloud
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          <Volume2 className="h-3.5 w-3.5" />
          Voice Out
        </button>
      </div>

      {/* Quick Prompts */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={asking}
            onClick={() => void submitQuestion(s)}
            className="rounded-full border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            {s}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-match-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? 'Listening... speak your question' : 'Ask e.g. Who is top scorer?'}
          className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
        />

        {voiceSupported && (
          <button
            type="button"
            onClick={startListening}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title={listening ? 'Stop listening' : 'Ask by voice'}
            className={`inline-flex items-center justify-center rounded-xl border px-3 py-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
              listening
                ? 'animate-pulse border-rose-400 bg-rose-500/20 text-rose-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-500/50 hover:text-white'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}

        <button
          type="submit"
          disabled={asking || !question.trim()}
          aria-label="Submit match question"
          className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>

      {(error || voiceError) && (
        <p role="alert" className="mt-2 text-xs text-rose-400">
          {error || voiceError}
        </p>
      )}

      {history.length > 0 && (
        <ul className="mt-3 space-y-2 max-h-60 overflow-y-auto">
          {history.map((item) => (
            <li
              key={item.id}
              className={`rounded-xl border p-3 text-xs ${
                item.refused
                  ? 'border-amber-500/30 bg-amber-950/20'
                  : 'border-slate-800 bg-slate-900/70'
              }`}
            >
              <p className="font-semibold text-slate-200">Q: {item.question}</p>
              <p className="mt-1 leading-relaxed text-slate-300">{item.answer}</p>
              <span className="mt-1.5 inline-block text-[10px] uppercase tracking-wider text-slate-500">
                Source: {item.source} {item.refused ? '• Guardrail Refusal' : '• Verified Match Data'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
