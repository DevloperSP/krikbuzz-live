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
      className="rounded-lg border border-[#D5DBD6] bg-white p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#E6EAE7] pb-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#222222]">
            <ShieldCheck className="h-4 w-4 text-[#009270]" />
            Ask the Match
          </h3>
          <p className="text-[11px] text-[#666666]">
            Strictly grounded in live DB stats — refuses unrecorded trivia
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReadAloud((v) => !v)}
          aria-pressed={readAloud}
          title="Toggle spoken voice answers"
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270] ${
            readAloud
              ? 'border-[#009270] bg-[#EBF7F4] text-[#009270]'
              : 'border-[#D5DBD6] bg-[#F7F9F8] text-[#555555] hover:text-[#222222]'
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
            className="rounded-full border border-[#D5DBD6] bg-[#F7F9F8] px-2.5 py-1 text-[11px] font-medium text-[#4A4A4A] transition hover:border-[#009270] hover:text-[#009270] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270]"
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
          className="flex-1 rounded border border-[#C8D0CB] bg-white px-3 py-2 text-sm text-[#222222] placeholder:text-[#888888] focus:border-[#009270] focus:outline-none"
        />

        {voiceSupported && (
          <button
            type="button"
            onClick={startListening}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title={listening ? 'Stop listening' : 'Ask by voice'}
            className={`inline-flex items-center justify-center rounded border px-3 py-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270] ${
              listening
                ? 'animate-pulse border-[#D0021B] bg-red-50 text-[#D0021B]'
                : 'border-[#C8D0CB] bg-[#F7F9F8] text-[#4A4A4A] hover:border-[#009270] hover:text-[#009270]'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}

        <button
          type="submit"
          disabled={asking || !question.trim()}
          aria-label="Submit match question"
          className="inline-flex items-center justify-center rounded bg-[#009270] px-3.5 py-2 text-sm font-bold text-white transition hover:bg-[#007a5e] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009270]"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>

      {(error || voiceError) && (
        <p role="alert" className="mt-2 text-xs text-[#D0021B]">
          {error || voiceError}
        </p>
      )}

      {asking && (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 flex items-center gap-2 rounded border border-[#009270]/30 bg-[#EBF7F4] px-3 py-2 text-xs font-medium text-[#006B52]"
        >
          <span className="h-2 w-2 animate-ping rounded-full bg-[#009270]" />
          Checking verified live match data...
        </div>
      )}

      {history.length > 0 && (
        <ul className="mt-3 space-y-2 max-h-60 overflow-y-auto">
          {history.map((item) => (
            <li
              key={item.id}
              className={`rounded border p-3 text-xs ${
                item.refused
                  ? 'border-amber-300 bg-amber-50'
                  : 'border-[#E6EAE7] bg-[#F7F9F8]'
              }`}
            >
              <p className="font-bold text-[#222222]">Q: {item.question}</p>
              <p className="mt-1 leading-relaxed text-[#333333]">{item.answer}</p>
              <span className="mt-1.5 inline-block text-[10px] font-semibold uppercase tracking-wider text-[#666666]">
                Source: {item.source} {item.refused ? '• Guardrail Refusal' : '• Verified Match Data'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
