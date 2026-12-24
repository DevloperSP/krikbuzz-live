import { AppConfig } from '../config/env.js';

export interface LlmMessage {
  role: 'system' | 'user';
  content: string;
}

export interface LlmResponse {
  text: string;
  provider: 'groq' | 'gemini' | 'openrouter';
}

export class LlmClient {
  constructor(private readonly cfg: AppConfig) {}

  public isConfigured(): boolean {
    return Boolean(this.pickProvider());
  }

  public activeProviderName(): 'groq' | 'gemini' | 'openrouter' | null {
    return this.pickProvider();
  }

  private pickProvider(): 'groq' | 'gemini' | 'openrouter' | null {
    const pref = this.cfg.llmProvider;
    if (pref === 'groq' && this.cfg.groqApiKey) return 'groq';
    if (pref === 'gemini' && this.cfg.geminiApiKey) return 'gemini';
    if (pref === 'openrouter' && this.cfg.openrouterApiKey) return 'openrouter';

    if (this.cfg.groqApiKey) return 'groq';
    if (this.cfg.geminiApiKey) return 'gemini';
    if (this.cfg.openrouterApiKey) return 'openrouter';
    return null;
  }

  public async complete(
    messages: LlmMessage[],
    options?: { maxTokens?: number; temperature?: number; timeoutMs?: number },
  ): Promise<LlmResponse | null> {
    const provider = this.pickProvider();
    if (!provider) return null;

    const timeoutMs = options?.timeoutMs ?? 3500;
    const maxTokens = options?.maxTokens ?? 180;
    const temperature = options?.temperature ?? 0.2;

    try {
      if (provider === 'groq') {
        const modelsToTry = [
          process.env.GROQ_MODEL?.trim() || 'qwen/qwen3.8-27b',
          'openai/gpt-oss-20b',
        ];
        for (const model of modelsToTry) {
          const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${this.cfg.groqApiKey}`,
            },
            body: JSON.stringify({
              model,
              messages,
              max_tokens: model.includes('gpt-oss') ? Math.max(maxTokens, 220) : maxTokens,
              temperature,
            }),
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (!res.ok) continue;
          const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const text = data.choices?.[0]?.message?.content?.trim();
          if (text) return { text, provider: 'groq' };
        }
        return null;
      }

      if (provider === 'openrouter') {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.cfg.openrouterApiKey}`,
          },
          body: JSON.stringify({
            model: 'meta-llama/llama-3.1-8b-instruct:free',
            messages,
            max_tokens: maxTokens,
            temperature,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        return text ? { text, provider: 'openrouter' } : null;
      }

      // Gemini REST API
      const systemText = messages.find((m) => m.role === 'system')?.content ?? '';
      const userText = messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${encodeURIComponent(
        this.cfg.geminiApiKey,
      )}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: systemText ? { parts: [{ text: systemText }] } : undefined,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: {
            maxOutputTokens: maxTokens,
            temperature,
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text ? { text, provider: 'gemini' } : null;
    } catch {
      return null;
    }
  }
}
