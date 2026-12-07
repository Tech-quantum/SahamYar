import { GoogleGenAI } from '@google/genai';

export interface StructuredAiResult {
  data: Record<string, unknown>;
  provider: 'Gemini' | 'OpenRouter';
  model: string;
}

interface StructuredAiRequest {
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  timeoutMs?: number;
}

const GEMINI_MODEL = 'gemini-3.1-flash-lite';
const OPENROUTER_MODEL = 'openrouter/free';
const DEFAULT_TIMEOUT_MS = 20_000;

let geminiClient: GoogleGenAI | null = null;
let geminiCachedKey: string | null = null;

function getGeminiClient(apiKey: string, timeoutMs: number): GoogleGenAI {
  if (!geminiClient || geminiCachedKey !== apiKey) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: timeoutMs,
        headers: {
          'User-Agent': 'SahamYar',
        },
      },
    });
    geminiCachedKey = apiKey;
  }

  return geminiClient;
}

function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;

  const value = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
  };

  if (typeof value.status === 'number') return value.status;
  if (typeof value.statusCode === 'number') return value.statusCode;

  const code = Number(value.code);
  return Number.isFinite(code) && code >= 400 && code <= 599
    ? code
    : undefined;
}


function normalizeJsonSchema(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeJsonSchema);
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};

  for (const [key, item] of Object.entries(source)) {
    if (key === 'type' && typeof item === 'string') {
      const typeMap: Record<string, string> = {
        OBJECT: 'object',
        STRING: 'string',
        NUMBER: 'number',
        INTEGER: 'integer',
        BOOLEAN: 'boolean',
        ARRAY: 'array',
      };
      result.type = typeMap[item] ?? item.toLowerCase();
    } else {
      result[key] = normalizeJsonSchema(item);
    }
  }

  if (result.type === 'object' || result.properties) {
    const properties =
      result.properties && typeof result.properties === 'object'
        ? (result.properties as Record<string, unknown>)
        : {};

    result.properties = properties;
    result.required = Object.keys(properties);
    result.additionalProperties = false;
  }

  return result;
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw);

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_AI_JSON_OBJECT');
  }

  return parsed as Record<string, unknown>;
}

async function generateWithGemini(
  apiKey: string,
  request: StructuredAiRequest,
  timeoutMs: number,
): Promise<StructuredAiResult> {
  const ai = getGeminiClient(apiKey, timeoutMs);

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: request.prompt,
    config: {
      systemInstruction: request.systemInstruction,
      responseMimeType: 'application/json',
      responseJsonSchema: normalizeJsonSchema(request.schema),
    },
  });

  const content = response.text?.trim();
  if (!content) throw new Error('EMPTY_GEMINI_RESPONSE');

  return {
    data: parseJsonObject(content),
    provider: 'Gemini',
    model: GEMINI_MODEL,
  };
}

async function generateWithOpenRouter(
  apiKey: string,
  request: StructuredAiRequest,
  timeoutMs: number,
): Promise<StructuredAiResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'SahamYar',
      },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        temperature: 0.2,
        messages: [
          { role: 'system', content: request.systemInstruction },
          { role: 'user', content: request.prompt },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'sahamyar_analysis',
            strict: true,
            schema: normalizeJsonSchema(request.schema),
          },
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const error = new Error('OPENROUTER_REQUEST_FAILED') as Error & {
        status?: number;
      };
      error.status = response.status;
      throw error;
    }

    const payload = (await response.json()) as {
      model?: string;
      choices?: {
        message?: {
          content?: string | null;
        };
      }[];
    };

    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error('EMPTY_OPENROUTER_RESPONSE');

    return {
      data: parseJsonObject(content),
      provider: 'OpenRouter',
      model: payload.model || OPENROUTER_MODEL,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateStructuredAiResponse(
  request: StructuredAiRequest,
): Promise<StructuredAiResult> {
  const timeoutMs = Math.max(
    5_000,
    Math.min(request.timeoutMs ?? DEFAULT_TIMEOUT_MS, 60_000),
  );

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();

  const hasGeminiKey =
    Boolean(geminiKey) && geminiKey !== 'MY_GEMINI_API_KEY';
  const hasOpenRouterKey =
    Boolean(openRouterKey) && openRouterKey !== 'MY_OPENROUTER_API_KEY';

  if (!hasGeminiKey && !hasOpenRouterKey) {
    throw new Error(
      'هیچ ارائه‌دهنده رایگان هوش مصنوعی پیکربندی نشده است. کلید Gemini یا OpenRouter را در تنظیمات سرور وارد کنید.',
    );
  }

  const failures: string[] = [];

  if (hasGeminiKey && geminiKey) {
    try {
      return await generateWithGemini(geminiKey, request, timeoutMs);
    } catch (error) {
      const status = getErrorStatus(error);
      failures.push(`Gemini:${status ?? 'upstream_error'}`);

      console.warn(
        '[SahamYar AI] Gemini failed; trying the next configured provider.',
        { status: status ?? null },
      );
    }
  }

  if (hasOpenRouterKey && openRouterKey) {
    try {
      return await generateWithOpenRouter(
        openRouterKey,
        request,
        timeoutMs,
      );
    } catch (error) {
      const status = getErrorStatus(error);
      failures.push(`OpenRouter:${status ?? 'upstream_error'}`);

      console.warn('[SahamYar AI] OpenRouter request failed.', {
        status: status ?? null,
      });
    }
  }

  console.error('[SahamYar AI] All configured providers failed.', failures);

  throw new Error(
    'سرویس‌های رایگان هوش مصنوعی فعلاً در دسترس نیستند یا سهمیه آن‌ها به پایان رسیده است. لطفاً بعداً دوباره تلاش کنید.',
  );
}
