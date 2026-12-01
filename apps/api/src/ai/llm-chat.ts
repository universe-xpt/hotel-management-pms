export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmConfig {
  provider: 'gemini' | 'groq' | 'openrouter' | 'openai-compatible';
  apiKey?: string;
  model: string;
  baseUrl?: string;
}

function isRunningTests(): boolean {
  return (
    process.env.NODE_ENV === 'test' ||
    process.argv.some((arg) => arg.includes('.spec.ts') || arg.includes('--test'))
  );
}

/**
 * Resolves the best available LLM provider.
 * Priority: GEMINI_API_KEY -> GROQ_API_KEY -> OPENROUTER_API_KEY -> LLM_API_KEY -> Pollinations (free, no key).
 */
export function resolveLlmConfig(): LlmConfig | null {
  if (isRunningTests() || process.env.DISABLE_FREE_LLM === 'true') {
    return null;
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return {
      provider: 'gemini',
      apiKey: geminiKey,
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash',
    };
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    return {
      provider: 'groq',
      apiKey: groqKey,
      model: process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile',
      baseUrl: 'https://api.groq.com/openai/v1',
    };
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return {
      provider: 'openrouter',
      apiKey: openRouterKey,
      model: process.env.OPENROUTER_MODEL?.trim() || 'meta-llama/llama-3.3-70b-instruct:free',
      baseUrl: 'https://openrouter.ai/api/v1',
    };
  }

  const genericKey = process.env.LLM_API_KEY?.trim();
  if (genericKey) {
    return {
      provider: 'openai-compatible',
      apiKey: genericKey,
      model: process.env.LLM_MODEL?.trim() || 'gpt-4o-mini',
      baseUrl: (process.env.LLM_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    };
  }

  return {
    provider: 'openai-compatible',
    model: process.env.FREE_LLM_MODEL?.trim() || 'openai-fast',
    baseUrl: 'https://text.pollinations.ai',
  };
}

async function callOpenAiCompatible(params: {
  targetUrl: string;
  model: string;
  apiKey?: string;
  systemPrompt: string;
  userMessage: string;
  history: ChatHistoryMessage[];
  timeoutMs: number;
}): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (params.apiKey) {
      headers.authorization = `Bearer ${params.apiKey}`;
    }

    const res = await fetch(params.targetUrl, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: params.model,
        temperature: 0.3,
        max_tokens: 1500,
        messages: [
          { role: 'system', content: params.systemPrompt },
          ...params.history.map((m) => ({ role: m.role, content: m.content })),
          { role: 'user', content: params.userMessage },
        ],
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as any;
    const text = data?.choices?.[0]?.message?.content?.trim();
    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Calls the configured LLM provider.
 * Returns null on error so callers can gracefully fall back to the built-in engine.
 */
export async function generateLlmReply(params: {
  systemPrompt: string;
  userMessage: string;
  history?: ChatHistoryMessage[];
}): Promise<string | null> {
  const config = resolveLlmConfig();
  if (!config) return null;

  const trimmedHistory = (params.history || [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-10);

  if (config.provider === 'gemini' && config.apiKey) {
    const geminiModels = Array.from(
      new Set([config.model, 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite']),
    );
    const contents = [
      ...trimmedHistory.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: params.userMessage }] },
    ];

    for (const modelName of geminiModels) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15_000);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.systemPrompt }] },
            contents,
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 1500,
            },
          }),
        });

        if (!res.ok) continue;
        const data = (await res.json().catch(() => null)) as any;
        const text = data?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p?.text || '')
          .join('')
          .trim();
        if (text) return text;
      } catch {
        // try next fallback model
      } finally {
        clearTimeout(timeout);
      }
    }

    // Fallback to free Pollinations endpoint if Gemini has a temporary spike
    return callOpenAiCompatible({
      targetUrl: 'https://text.pollinations.ai/openai',
      model: 'openai-fast',
      systemPrompt: params.systemPrompt,
      userMessage: params.userMessage,
      history: trimmedHistory,
      timeoutMs: 15_000,
    });
  }

  const baseUrl = (config.baseUrl || 'https://text.pollinations.ai').replace(/\/+$/, '');
  const targetUrl = config.apiKey ? `${baseUrl}/chat/completions` : `${baseUrl}/openai`;

  const primary = await callOpenAiCompatible({
    targetUrl,
    model: config.model,
    apiKey: config.apiKey,
    systemPrompt: params.systemPrompt,
    userMessage: params.userMessage,
    history: trimmedHistory,
    timeoutMs: 20_000,
  });
  if (primary) return primary;

  // If anonymous Pollinations fast model fails or rate-limits, try fallback model once
  if (!config.apiKey && config.model !== 'mistral') {
    return callOpenAiCompatible({
      targetUrl,
      model: 'mistral',
      systemPrompt: params.systemPrompt,
      userMessage: params.userMessage,
      history: trimmedHistory,
      timeoutMs: 15_000,
    });
  }

  return null;
}
