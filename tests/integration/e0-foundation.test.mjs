import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  HealthResponseSchema,
  ScanEventSchema,
  ScanJobSchema,
  SCHEMA_VERSION,
} from '@labug/shared/v1';
import {
  DeterministicTestAiProvider,
  DisabledExecutionSandbox,
  loadEngineConfig,
  PlaywrightBrowserRunner,
  ScanOrchestrator,
} from '@labug/core';

test('E0 integration: orchestrator authorizes scan and fails cleanly when explorer is absent', async () => {
  const config = loadEngineConfig({
    LABUG_ALLOW_LOCAL_DEMO: 'true',
    LABUG_AI_PROVIDER: 'deterministic-test',
  });
  const orchestrator = new ScanOrchestrator(config, {
    ai: new DeterministicTestAiProvider(),
    sandbox: new DisabledExecutionSandbox(),
    browser: new PlaywrightBrowserRunner(),
  });

  const now = Date.now();
  const job = await orchestrator.createScan(
    {
      schemaVersion: SCHEMA_VERSION,
      targetUrl: 'http://127.0.0.1:3001/',
      repository: {
        url: 'https://example.invalid/labug-demo.git',
        baseCommit: 'b'.repeat(40),
      },
      authorization: {
        confirmed: true,
        actorId: 'integration-actor',
        grantedAt: new Date(now - 10_000).toISOString(),
        expiresAt: new Date(now + 60_000).toISOString(),
        allowedOrigins: ['http://127.0.0.1:3001'],
        localDemoOrigin: 'http://127.0.0.1:3001',
      },
      limits: {
        maxDurationMs: 30_000,
        maxActions: 10,
        maxRetries: 0,
        memoryMiB: 512,
        cpuMillis: 15_000,
        maxFuzzCases: 10,
        maxEvidenceBytes: 65_536,
      },
      seed: 'fedcba9876543210',
    },
    'integration-actor',
    now,
  );
  assert.equal(ScanJobSchema.safeParse(job).success, true);

  const outcome = await orchestrator.runScan(job.id);
  assert.equal(outcome.job.status, 'failed');
  assert.equal(outcome.job.error?.code, 'COMPONENT_UNAVAILABLE');
  for (const event of outcome.events) {
    assert.equal(ScanEventSchema.safeParse(event).success, true);
  }

  const health = await orchestrator.health();
  assert.equal(HealthResponseSchema.safeParse(health).success, true);
  assert.equal(health.status, 'degraded');
});
