import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateStructuredAiResponse,
  type AiProviderDependencies,
} from '../server/aiProvider';

const request = {
  systemInstruction: 'دستور آزمایشی',
  prompt: 'پرسش آزمایشی',
  schema: {
    type: 'OBJECT',
    properties: {
      result: { type: 'STRING' },
    },
  },
  timeoutMs: 5_000,
};

const GEMINI_KEY = 'fake-gemini-secret';
const OPENROUTER_KEY = 'fake-openrouter-secret';

function makeDependencies(
  overrides: Partial<AiProviderDependencies> = {},
): AiProviderDependencies {
  return {
    env: {
      GEMINI_API_KEY: GEMINI_KEY,
      OPENROUTER_API_KEY: OPENROUTER_KEY,
    },
    geminiGenerateContent: async () => ({
      text: JSON.stringify({ result: 'gemini-ok' }),
    }),
    fetch: async () =>
      new Response(
        JSON.stringify({
          model: 'openrouter-test-model',
          choices: [{ message: { content: '{"result":"openrouter-ok"}' } }],
        }),
        { status: 200 },
      ),
    warn: () => undefined,
    error: () => undefined,
    ...overrides,
  };
}

test('Gemini provider is selected first and OpenRouter is not called', async () => {
  let geminiCalls = 0;
  let openRouterCalls = 0;
  let received: unknown;

  const result = await generateStructuredAiResponse(
    request,
    makeDependencies({
      geminiGenerateContent: async (input) => {
        geminiCalls++;
        received = input;
        return { text: '{"result":"gemini-ok"}' };
      },
      fetch: async () => {
        openRouterCalls++;
        throw new Error('OpenRouter must not be called');
      },
    }),
  );

  assert.equal(result.provider, 'Gemini');
  assert.equal(result.model, 'gemini-3.1-flash-lite');
  assert.deepEqual(result.data, { result: 'gemini-ok' });
  assert.equal(geminiCalls, 1);
  assert.equal(openRouterCalls, 0);

  const input = received as {
    apiKey: string;
    model: string;
    contents: string;
    timeoutMs: number;
    config: { responseMimeType: string; responseJsonSchema: unknown };
  };

  assert.equal(input.apiKey, GEMINI_KEY);
  assert.equal(input.model, 'gemini-3.1-flash-lite');
  assert.equal(input.contents, request.prompt);
  assert.equal(input.timeoutMs, 5_000);
  assert.equal(input.config.responseMimeType, 'application/json');
  assert.ok(input.config.responseJsonSchema);
});

test('OpenRouter fallback runs after Gemini failure', async () => {
  const calls: string[] = [];

  const result = await generateStructuredAiResponse(
    request,
    makeDependencies({
      geminiGenerateContent: async () => {
        calls.push('Gemini');
        throw new Error('simulated Gemini failure');
      },
      fetch: async (url, init) => {
        calls.push('OpenRouter');
        assert.equal(String(url), 'https://openrouter.ai/api/v1/chat/completions');
        assert.equal(init?.method, 'POST');
        assert.equal(
          new Headers(init?.headers).get('Authorization'),
          `Bearer ${OPENROUTER_KEY}`,
        );

        return new Response(
          JSON.stringify({
            model: 'openrouter-test-model',
            choices: [{ message: { content: '{"result":"fallback-ok"}' } }],
          }),
          { status: 200 },
        );
      },
    }),
  );

  assert.deepEqual(calls, ['Gemini', 'OpenRouter']);
  assert.equal(result.provider, 'OpenRouter');
  assert.equal(result.model, 'openrouter-test-model');
  assert.deepEqual(result.data, { result: 'fallback-ok' });
});

test('missing and placeholder API keys are rejected without provider calls', async () => {
  for (const env of [
    {},
    {
      GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
      OPENROUTER_API_KEY: 'MY_OPENROUTER_API_KEY',
    },
  ]) {
    let calls = 0;

    await assert.rejects(
      generateStructuredAiResponse(
        request,
        makeDependencies({
          env,
          geminiGenerateContent: async () => {
            calls++;
            return { text: '{"result":"unexpected"}' };
          },
          fetch: async () => {
            calls++;
            return new Response('{}', { status: 200 });
          },
        }),
      ),
      /هیچ ارائه‌دهنده رایگان/,
    );

    assert.equal(calls, 0);
  }
});

test('valid JSON object is parsed and non-object or invalid JSON is rejected', async () => {
  const valid = await generateStructuredAiResponse(
    request,
    makeDependencies({
      geminiGenerateContent: async () => ({
        text: '  {"result":"valid"}  ',
      }),
    }),
  );

  assert.deepEqual(valid.data, { result: 'valid' });

  for (const invalidText of [
    '{invalid-json',
    '[]',
    'null',
    '"plain text"',
  ]) {
    await assert.rejects(
      generateStructuredAiResponse(
        request,
        makeDependencies({
          env: { GEMINI_API_KEY: GEMINI_KEY },
          geminiGenerateContent: async () => ({ text: invalidText }),
        }),
      ),
    );
  }
});

test('OpenRouter HTTP errors are handled and do not expose API keys', async () => {
  const logArguments: unknown[] = [];

  await assert.rejects(
    generateStructuredAiResponse(
      request,
      makeDependencies({
        env: { OPENROUTER_API_KEY: OPENROUTER_KEY },
        fetch: async () => new Response('upstream failure', { status: 429 }),
        warn: (...args) => logArguments.push(...args),
        error: (...args) => logArguments.push(...args),
      }),
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.doesNotMatch(error.message, /fake-openrouter-secret/);
      return true;
    },
  );

  assert.ok(logArguments.length > 0);
  assert.doesNotMatch(JSON.stringify(logArguments), /fake-openrouter-secret/);
  assert.match(JSON.stringify(logArguments), /429/);
});

test('invalid OpenRouter JSON is rejected without leaking credentials', async () => {
  const logs: unknown[] = [];

  await assert.rejects(
    generateStructuredAiResponse(
      request,
      makeDependencies({
        env: { OPENROUTER_API_KEY: OPENROUTER_KEY },
        fetch: async () =>
          new Response(
            JSON.stringify({
              model: 'test-model',
              choices: [{ message: { content: '{bad-json' } }],
            }),
            { status: 200 },
          ),
        error: (...args) => logs.push(...args),
      }),
    ),
  );

  assert.doesNotMatch(JSON.stringify(logs), /fake-openrouter-secret/);
});

test('OpenRouter timeout aborts the request and clears its timer', async () => {
  let timeoutScheduled = false;
  let timeoutCleared = false;
  let observedAbort = false;

  const resultPromise = generateStructuredAiResponse(
    request,
    makeDependencies({
      env: { OPENROUTER_API_KEY: OPENROUTER_KEY },
      setTimeout: ((callback: (...args: unknown[]) => void) => {
        timeoutScheduled = true;
        return setTimeout(callback, 0);
      }) as typeof setTimeout,
      clearTimeout: ((timer: ReturnType<typeof setTimeout>) => {
        timeoutCleared = true;
        clearTimeout(timer);
      }) as typeof clearTimeout,
      fetch: async (_url, init) => {
        const signal = init?.signal;
        assert.ok(signal);
        if (signal.aborted) {
          observedAbort = true;
          throw new Error('request aborted');
        }

        await new Promise<void>((resolve) => {
          signal.addEventListener(
            'abort',
            () => {
              observedAbort = true;
              resolve();
            },
            { once: true },
          );
        });

        throw new Error('request aborted');
      },
    }),
  );

  await assert.rejects(resultPromise);
  assert.equal(timeoutScheduled, true);
  assert.equal(timeoutCleared, true);
  assert.equal(observedAbort, true);
});

test('Gemini failure logs and final errors never expose configured API keys', async () => {
  const logs: unknown[] = [];

  await assert.rejects(
    generateStructuredAiResponse(
      request,
      makeDependencies({
        geminiGenerateContent: async () => {
          throw new Error(`failure containing ${GEMINI_KEY}`);
        },
        fetch: async () => {
          throw new Error(`failure containing ${OPENROUTER_KEY}`);
        },
        warn: (...args) => logs.push(...args),
        error: (...args) => logs.push(...args),
      }),
    ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.doesNotMatch(error.message, /fake-gemini-secret|fake-openrouter-secret/);
      return true;
    },
  );

  const serializedLogs = JSON.stringify(logs);
  assert.doesNotMatch(serializedLogs, /fake-gemini-secret|fake-openrouter-secret/);
});
