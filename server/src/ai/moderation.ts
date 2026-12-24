import { LlmClient } from './llm.js';

export interface ModerationResult {
  allowed: boolean;
  reason: string;
  source: 'rule' | 'ai';
}

const ABUSIVE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern:
      /\b(f+u+c+k+|f\*+k|fck|sh+i+t+|b+i+t+c+h+|a+s+s+h+o+l+e+|b+a+s+t+a+r+d+|c+u+n+t+|d+i+c+k+h+e+a+d+|m+o+t+h+e+r+f+u+c+k+|s+l+u+t+|w+h+o+r+e+|r+e+t+a+r+d+|f+a+g+g+o+t+|n+i+g+g+(?:a|e+r))\b/i,
    reason: 'Profanity or abusive slur detected',
  },
  {
    pattern:
      /\b(chutiya|chootiya|madarchod|bhenchod|bhosdike|bsdk|harami|kamina|kameena|randi|gandu|lodu|laude|mc|bc)\b/i,
    reason: 'Abusive language detected',
  },
  {
    pattern:
      /\b(kill yourself|kys|go die|hope you die|you are trash|you are an idiot|you are stupid|shut up idiot|stupid moron|fucking idiot|dumbass|scumbag)\b/i,
    reason: 'Harassment or hostile personal attack detected',
  },
  {
    pattern: /\b(idiot|moron|scum|vermin|loser)\b/i,
    reason: 'Abusive insult detected',
  },
  {
    pattern: /(https?:\/\/\S+){2,}|\b(free crypto|telegram\.me|t\.me\/|whatsapp\.com\/)\b/i,
    reason: 'Spam links are not permitted in match chat',
  },
];

export async function moderateChatMessage(
  llm: LlmClient,
  text: string,
): Promise<ModerationResult> {
  const normalized = text.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();

  for (const rule of ABUSIVE_PATTERNS) {
    if (rule.pattern.test(normalized)) {
      return { allowed: false, reason: rule.reason, source: 'rule' };
    }
  }

  // Obfuscated spacing check (e.g. "f u c k")
  const collapsed = normalized.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (/(fuck|bitch|asshole|bastard|madarchod|bhenchod|chutiya|nigger|faggot)/.test(collapsed)) {
    return { allowed: false, reason: 'Obfuscated profanity or slur detected', source: 'rule' };
  }

  if (!llm.isConfigured()) {
    return { allowed: true, reason: 'Clean message', source: 'rule' };
  }

  const res = await llm.complete(
    [
      {
        role: 'system',
        content:
          'You moderate live cricket fan chat. Block hate speech, slurs, profanity, harassment, threats, sexual abuse, or spam. Allow normal cricket cheering, banter about match performance ("What a six!", "Great bowling!", "Come on RCB!"). Reply ONLY with JSON: {"allowed": boolean, "reason": string}.',
      },
      {
        role: 'user',
        content: `Chat message: ${JSON.stringify(normalized)}`,
      },
    ],
    { maxTokens: 80, temperature: 0, timeoutMs: 2200 },
  );

  if (res?.text) {
    try {
      const clean = res.text.replace(/```json|```/gi, '').trim();
      const parsed = JSON.parse(clean) as { allowed?: boolean; reason?: string };
      if (typeof parsed.allowed === 'boolean') {
        return {
          allowed: parsed.allowed,
          reason: parsed.reason || (parsed.allowed ? 'Approved' : 'Blocked by AI moderation'),
          source: 'ai',
        };
      }
    } catch {
      // Fail safe to rule verdict if JSON parse fails
    }
  }

  return { allowed: true, reason: 'Clean message', source: 'rule' };
}
