import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertFreeModelAllowed,
  createConfiguredAiProvider,
  EngineError,
  GeminiAiProvider,
  GroqAiProvider,
  loadEngineConfig,
  OpenRouterAiProvider,
  ResilientAiRouter,
  resolveAiCredentials,
  runLiveAiSmokeTest,
} from '../dist/index.js';

function jsonResponse(body, status = 200, headers = {}) {
  const lowered = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: {
      get(name) {
        return lowered[name.toLowerCase()] ?? null;
      },
    },
    async json() {
      return body;
    },
    async text() {
      return JSON.stringify(body);
    },
  };
}

test('Free-only model policy rejects paid models and unapproved providers', () => {
  assert.doesNotThrow(() =>
    assertFreeModelAllowed('groq', 'openai/gpt-oss-120b', false),
  );
  assert.doesNotThrow(() =>
    assertFreeModelAllowed('gemini', 'gemini-2.5-flash-lite', false),
  );
  assert.doesNotThrow(() =>
    assertFreeModelAllowed('openrouter', 'openrouter/free', false),
  );
  assert.doesNotThrow(() =>
    assertFreeModelAllowed(
      'openrouter',
      'meta-llama/llama-3.3-70b:free',
      false,
    ),
  );

  for (const [provider, model] of [
    ['anthropic', 'claude-sonnet-4-20250514'],
    ['gemini', 'gemini-2.5-pro'],
    ['gemini', 'gemini-3-pro-preview'],
    ['openrouter', 'openai/gpt-4o'],
    ['groq', 'some-paid-or-unapproved-model'],
  ]) {
    assert.throws(
      () => assertFreeModelAllowed(provider, model, false),
      (err) => err instanceof EngineError && err.code === 'UNAUTHORIZED_TARGET',
      `${provider}:${model}`,
    );
  }
});

test('Groq adapter produces structured responses, tracks usage, and rejects unsupported vision input', async () => {
  const groq = new GroqAiProvider({
    apiKey: 'gsk_fake_test_key',
    model: 'openai/gpt-oss-120b',
    fetchFn: async (_url, init) => {
      const req = JSON.parse(String(init?.body));
      assert.equal(req.model, 'openai/gpt-oss-120b');
      assert.equal(req.response_format.type, 'json_object');
      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                kind: 'click',
                selector: '#pay-btn',
                rationale: 'Trigger payment flow',
              }),
            },
          },
        ],
        usage: { prompt_tokens: 180, completion_tokens: 32 },
      });
    },
  });

  const action = await groq.planBrowserAction({
    stepIndex: 0,
    maxSteps: 10,
    url: 'http://127.0.0.1:3001/',
    title: 'Demo',
    interactiveSummary: 'button#pay-btn Pay',
    recentConsoleErrors: [],
    recentNetworkFailures: [],
    history: [],
  });
  assert.equal(action.kind, 'click');
  assert.equal(groq.getUsage().totalTokens, 212);

  await assert.rejects(
    () =>
      groq.analyzeObservation({
        url: 'http://127.0.0.1:3001/',
        title: 'Demo',
        interactiveSummary: 'button#pay-btn',
        visibleTextExcerpt: 'Pay',
        consoleErrors: [],
        screenshotPng: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]),
      }),
    (err) => err instanceof EngineError && err.code === 'INVALID_REQUEST',
  );
});

test('Gemini adapter handles structured JSON and optional image input cleanly via header auth', async () => {
  const gemini = new GeminiAiProvider({
    apiKey: 'AIzaFakeGeminiTestKey123456',
    model: 'gemini-2.5-flash-lite',
    fetchFn: async (url, init) => {
      assert.equal(String(url).includes('AIza'), false);
      const headers = init?.headers;
      assert.equal(headers['x-goog-api-key'], 'AIzaFakeGeminiTestKey123456');
      const body = JSON.parse(String(init?.body));
      assert.equal(body.generationConfig.responseMimeType, 'application/json');
      assert.equal(body.contents[0].parts.length, 2);
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    pageSummary: 'Payment checkout form',
                    anomalies: ['Missing amount validation'],
                    suggestedProbes: ['empty-submit'],
                  }),
                },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 210, candidatesTokenCount: 40 },
      });
    },
  });

  const analysis = await gemini.analyzeObservation({
    url: 'http://127.0.0.1:3001/',
    title: 'Demo',
    interactiveSummary: 'form#pay',
    visibleTextExcerpt: 'Submit payment',
    consoleErrors: [],
    screenshotPng: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]),
  });
  assert.equal(analysis.pageSummary, 'Payment checkout form');
  assert.equal(gemini.getUsage().totalTokens, 250);
});

test('ResilientAiRouter handles HTTP 429, model retirement (404), and invalid JSON via free fallback', async () => {
  let groqCalls = 0;
  let geminiCalls = 0;
  let openRouterCalls = 0;

  const groq = new GroqAiProvider({
    apiKey: 'gsk_fake_key_1',
    fetchFn: async () => {
      groqCalls++;
      return jsonResponse({ error: { message: 'Rate limit reached' } }, 429, {
        'Retry-After': '0',
      });
    },
  });

  const gemini = new GeminiAiProvider({
    apiKey: 'AIzaFakeKey222222222222222',
    fetchFn: async () => {
      geminiCalls++;
      if (geminiCalls === 1) {
        return jsonResponse({ error: { message: 'Model retired' } }, 404);
      }
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: 'not-valid-json' }] } }],
      });
    },
  });

  const openRouter = new OpenRouterAiProvider({
    apiKey: 'sk-or-fake-key-3',
    model: 'openrouter/free',
    fetchFn: async () => {
      openRouterCalls++;
      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                severity: 'high',
                category: 'validation',
                impact: 'Empty input triggers crash',
                requiresReproduction: true,
              }),
            },
          },
        ],
        usage: { prompt_tokens: 90, completion_tokens: 25 },
      });
    },
  });

  const router = new ResilientAiRouter({
    providers: [groq, gemini, openRouter],
    maxRequestsPerScan: 20,
    maxRetries: 1,
    fallbackEnabled: true,
    baseBackoffMs: 1,
  });

  const classification = await router.classifyBug({
    title: 'Empty input crash',
    observedError: 'Unhandled error',
    steps: ['click #submit'],
  });
  assert.equal(classification.severity, 'high');
  assert.equal(groqCalls, 2); // primary + 1 retry on 429
  assert.equal(geminiCalls, 1); // 404 falls back immediately
  assert.equal(openRouterCalls, 1);

  const usage = router.getUsage();
  assert.equal(usage.fallbackCount, 2);
  assert.equal(usage.activeProvider, 'openrouter');
  assert.equal(usage.totalTokens, 115);
});

test('ResilientAiRouter enforces per-scan request budget and fails cleanly when all providers fail', async () => {
  const groq = new GroqAiProvider({
    apiKey: 'gsk_fake_key_budget',
    fetchFn: async () =>
      jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                kind: 'finish',
                summary: 'Done',
                suspectedIssue: null,
              }),
            },
          },
        ],
      }),
  });

  const budgeted = new ResilientAiRouter({
    providers: [groq],
    maxRequestsPerScan: 1,
    maxRetries: 0,
    fallbackEnabled: false,
  });

  await budgeted.planBrowserAction({
    stepIndex: 0,
    maxSteps: 5,
    url: 'http://127.0.0.1:3001/',
    title: 'Demo',
    interactiveSummary: '',
    recentConsoleErrors: [],
    recentNetworkFailures: [],
    history: [],
  });

  await assert.rejects(
    () =>
      budgeted.planBrowserAction({
        stepIndex: 1,
        maxSteps: 5,
        url: 'http://127.0.0.1:3001/',
        title: 'Demo',
        interactiveSummary: '',
        recentConsoleErrors: [],
        recentNetworkFailures: [],
        history: [],
      }),
    (err) => err instanceof EngineError && err.code === 'RESOURCE_LIMIT',
  );

  // All providers failing returns explicit COMPONENT_UNAVAILABLE
  const failingGroq = new GroqAiProvider({
    apiKey: 'gsk_fake_fail',
    fetchFn: async () => jsonResponse({ error: 'unavailable' }, 503),
  });
  const failingGemini = new GeminiAiProvider({
    apiKey: 'AIzaFakeFailGemini1234567890',
    fetchFn: async () => jsonResponse({ error: 'quota exhausted' }, 429),
  });
  const router = new ResilientAiRouter({
    providers: [failingGroq, failingGemini],
    maxRequestsPerScan: 10,
    maxRetries: 0,
    fallbackEnabled: true,
    baseBackoffMs: 1,
  });

  await assert.rejects(
    () =>
      router.classifyBug({
        title: 'Bug',
        observedError: 'Err',
        steps: ['step 1'],
      }),
    (err) => err instanceof EngineError && err.code === 'COMPONENT_UNAVAILABLE',
  );
});

test('createConfiguredAiProvider executes genuine free-tier smoke test only when key is provided', async (t) => {
  const creds = resolveAiCredentials(process.env);
  if (!creds.groqApiKey && !creds.geminiApiKey && !creds.openRouterApiKey) {
    t.skip('No live free-tier AI API key configured in environment');
    return;
  }
  const config = loadEngineConfig(process.env);
  const ai = createConfiguredAiProvider(config, creds);
  const res = await ai.classifyBug({
    title: 'Empty form submission causes uncaught error',
    observedError: 'TypeError: Cannot read properties of undefined',
    steps: ['Open page', 'Click submit with empty amount'],
  });
  assert.equal(res.requiresReproduction, true);
  assert.ok(ai.getUsage().requestsUsed >= 1);
});

test('runLiveAiSmokeTest refuses deterministic-test and missing credentials', async () => {
  await assert.rejects(
    () => runLiveAiSmokeTest({ AI_PROVIDER: 'deterministic-test' }),
    (err) => err instanceof EngineError && err.code === 'INVALID_REQUEST',
  );
  await assert.rejects(
    () => runLiveAiSmokeTest({ AI_PROVIDER: 'groq' }),
    (err) => err instanceof EngineError && err.code === 'COMPONENT_UNAVAILABLE',
  );
});
