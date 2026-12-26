import { AppConfig } from '../config/env.js';

export interface LlmMessage {
  role: 'system' | 'user';
  content: string;
}

export interface LlmResponse {
  text: string;
  provider: 'groq' | 'gemini' | 'openrouter';
}

export type LlmPurpose = 'commentary' | 'interactive';

export class LlmClient {
  private cachedGeminiModels: { models: string[]; expiresAt: number } | null = null;
  private workingGeminiModel: string | null = null;
  private readonly modelCooldowns = new Map<string, number>();

  constructor(private readonly cfg: AppConfig) {}

  public isConfigured(): boolean {
    return this.getOrderedProviders().length > 0;
  }

  public activeProviderName(): 'groq' | 'gemini' | 'openrouter' | null {
    return this.getOrderedProviders()[0] ?? null;
  }

  public configuredProviders(): Array<'groq' | 'gemini' | 'openrouter'> {
    return this.getOrderedProviders();
  }

  private getOrderedProviders(): Array<'groq' | 'gemini' | 'openrouter'> {
    const available: Array<'groq' | 'gemini' | 'openrouter'> = [];
    if (this.cfg.groqApiKey) available.push('groq');
    if (this.cfg.geminiApiKey) available.push('gemini');
    if (this.cfg.openrouterApiKey) available.push('openrouter');

    const pref = this.cfg.llmProvider;
    if (pref === 'groq' || pref === 'gemini' || pref === 'openrouter') {
      return [
        ...available.filter((p) => p === pref),
        ...available.filter((p) => p !== pref),
      ];
    }
    return available;
  }

  private isCoolingDown(key: string): boolean {
    const until = this.modelCooldowns.get(key) ?? 0;
    return until > Date.now();
  }

  private markCooldown(key: string, ms: number): void {
    this.modelCooldowns.set(key, Date.now() + ms);
  }

  private async getGeminiModels(): Promise<string[]> {
    const custom = process.env.GEMINI_MODEL?.trim();
    if (custom) return [custom];

    const preferredStable = [
      'gemini-2.5-flash-lite',
      'gemini-2.0-flash-lite',
      'gemini-2.0-flash',
      'gemini-2.5-flash',
      'gemini-flash-latest',
      'gemini-flash-lite-latest',
    ];

    const now = Date.now();
    if (this.cachedGeminiModels && this.cachedGeminiModels.expiresAt > now) {
      const list = this.cachedGeminiModels.models;
      return this.workingGeminiModel && list.includes(this.workingGeminiModel)
        ? [this.workingGeminiModel, ...list.filter((m) => m !== this.workingGeminiModel)]
        : list;
    }

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
          this.cfg.geminiApiKey,
        )}`,
        { signal: AbortSignal.timeout(2500) },
      );
      if (!res.ok) return preferredStable;
      const data = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const availableIds = (data.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter(
          (id) =>
            id.startsWith('gemini') &&
            id.includes('flash') &&
            !id.includes('embedding') &&
            !id.includes('tts') &&
            !id.includes('image') &&
            !id.includes('robotics') &&
            !id.includes('computer-use'),
        );

      // Prefer stable GA models first, then other discovered non-exp flash models
      const stablePresent = preferredStable.filter((m) => availableIds.includes(m));
      const others = availableIds.filter(
        (id) => !stablePresent.includes(id) && !id.includes('-exp'),
      );
      const merged = [...stablePresent, ...others].slice(0, 5);
      const finalList = merged.length > 0 ? merged : preferredStable;
      this.cachedGeminiModels = { models: finalList, expiresAt: now + 3600_000 };
      return finalList;
    } catch {
      return preferredStable;
    }
  }

  public async complete(
    messages: LlmMessage[],
    options?: {
      maxTokens?: number;
      temperature?: number;
      timeoutMs?: number;
      purpose?: LlmPurpose;
    },
  ): Promise<LlmResponse | null> {
    const providers = this.getOrderedProviders();
    if (providers.length === 0) return null;

    const timeoutMs = options?.timeoutMs ?? 4000;
    const maxTokens = options?.maxTokens ?? 200;
    const temperature = options?.temperature ?? 0.2;
    const purpose = options?.purpose ?? 'interactive';

    const ordered =
      purpose === 'commentary' && providers.includes('gemini')
        ? ['gemini' as const, ...providers.filter((p) => p !== 'gemini')]
        : providers;

    for (const provider of ordered) {
      const result = await this.callProvider(provider, messages, {
        maxTokens,
        temperature,
        timeoutMs,
        purpose,
      });
      if (result) return result;
    }
    return null;
  }

  private async callProvider(
    provider: 'groq' | 'gemini' | 'openrouter',
    messages: LlmMessage[],
    opts: { maxTokens: number; temperature: number; timeoutMs: number; purpose: LlmPurpose },
  ): Promise<LlmResponse | null> {
    try {
      if (provider === 'groq') {
        const customModel = process.env.GROQ_MODEL?.trim();
        const modelsToTry = customModel
          ? [customModel]
          : opts.purpose === 'commentary'
            ? ['openai/gpt-oss-20b', 'allam-2-7b']
            : ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];

        for (const model of modelsToTry) {
          if (this.isCoolingDown(`groq:${model}`)) continue;

          const isGptOss = model.includes('gpt-oss');
          const payload: Record<string, unknown> = {
            model,
            messages,
            max_tokens: isGptOss ? Math.max(opts.maxTokens, 240) : opts.maxTokens,
            temperature: opts.temperature,
          };
          if (isGptOss) {
            payload.reasoning_effort = 'low';
          }

          const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${this.cfg.groqApiKey}`,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(opts.timeoutMs),
          });
          if (!res.ok) {
            if (res.status === 404) {
              this.markCooldown(`groq:${model}`, 3600_000);
            } else if (res.status === 429) {
              const errBody = await res.text().catch(() => '');
              const isDaily = /per day|RPD|TPD/i.test(errBody);
              this.markCooldown(`groq:${model}`, isDaily ? 900_000 : 60_000);
            }
            continue;
          }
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
            max_tokens: opts.maxTokens,
            temperature: opts.temperature,
          }),
          signal: AbortSignal.timeout(opts.timeoutMs),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        return text ? { text, provider: 'openrouter' } : null;
      }

      const systemText = messages.find((m) => m.role === 'system')?.content ?? '';
      const userText = messages
        .filter((m) => m.role === 'user')
        .map((m) => m.content)
        .join('\n');

      const geminiModels = await this.getGeminiModels();
      for (const model of geminiModels) {
        if (this.isCoolingDown(`gemini:${model}`)) continue;

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model,
        )}:generateContent?key=${encodeURIComponent(this.cfg.geminiApiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: systemText ? { parts: [{ text: systemText }] } : undefined,
            contents: [{ role: 'user', parts: [{ text: userText }] }],
            generationConfig: {
              maxOutputTokens: Math.max(opts.maxTokens, 256),
              temperature: opts.temperature,
            },
          }),
          signal: AbortSignal.timeout(opts.timeoutMs),
        });
        if (!res.ok) {
          if (res.status === 404 || res.status === 400) {
            this.markCooldown(`gemini:${model}`, 3600_000);
          } else if (res.status === 429) {
            this.markCooldown(`gemini:${model}`, 60_000);
          }
          continue;
        }
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          this.workingGeminiModel = model;
          return { text, provider: 'gemini' };
        }
      }
      return null;
    } catch {
      return null;
    }
  }
}
