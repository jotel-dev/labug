import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import {
  EvidenceManifestSchema,
  ProofBundleSchema,
  VerificationResultSchema,
  canonicalManifestBytes,
  evidenceSigningMessage,
  SCHEMA_VERSION,
  TESTNET_PASSPHRASE,
} from '../../packages/shared/dist/index.js';
const examples = JSON.parse(
  readFileSync(
    new URL(
      '../../packages/shared/fixtures/development.fixtures.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
const syntheticTx = '0'.repeat(64); // Structural test sentinel; never submitted or presented as a live observation in reports.

test('fixture proof inspection shows real canonical bytes and no blockchain attestation', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:3000/dashboard?mode=fixture');
  await page
    .getByRole('link', { name: 'Fixture package', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Inspect the evidence.' }),
  ).toBeVisible();
  await expect(
    page.getByText('No blockchain attestation', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Manifest hash matches', { exact: true }),
  ).toBeVisible();
  const stages = page.getByRole('list', {
    name: 'Four-stage sabotage validation',
  });
  await expect(
    stages.getByText('Fail · expected', { exact: true }),
  ).toHaveCount(2);
  await expect(
    stages.getByText('Pass · expected', { exact: true }),
  ).toHaveCount(2);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page
      .getByRole('button', { name: 'Download manifest', exact: true })
      .click(),
  ]);
  const path = await download.path();
  expect(path).not.toBeNull();
  const bytes = readFileSync(path!);
  const manifest = EvidenceManifestSchema.parse(
    JSON.parse(bytes.toString('utf8')),
  );
  expect(manifest.kind).toBe('simulated');
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(
    new URL(page.url()).pathname.split('/').at(-1),
  );
  await expect(page.locator('a[href*="stellar.expert"]')).toHaveCount(0);
});

test('verification lookup validates a transaction hash without inventing a record', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:3000/verify');
  await page
    .getByLabel('Stellar testnet transaction hash', { exact: true })
    .fill('invalid');
  await page
    .getByRole('button', { name: 'Verify transaction', exact: true })
    .click();
  await expect(page.locator('#verification-error')).toContainText(
    '64-character',
  );
});

for (const reason of ['Evidence hash mismatch.', 'Invalid signature.']) {
  test(`verification displays ${reason} (synthetic API fixture)`, async ({
    page,
  }) => {
    await page.route('**/api/verify/*', (route) =>
      route.fulfill({
        json: {
          schemaVersion: SCHEMA_VERSION,
          status: 'unverified',
          kind: 'local',
          proofId: null,
          reason,
          correctness: 'not-established',
        },
      }),
    );
    await page.goto(`http://127.0.0.1:3000/verify/${syntheticTx}`);
    await expect(
      page.getByRole('heading', { name: 'Evidence is not verified.' }),
    ).toBeVisible();
    await expect(page.getByText(reason, { exact: true })).toBeVisible();
    await expect(
      page.getByText('Software correctness: not established', { exact: true }),
    ).toBeVisible();
  });
}

test('missing verification records and unavailable networks remain errors (synthetic API fixture)', async ({
  page,
}) => {
  let available = false;
  await page.route('**/api/verify/*', (route) =>
    route.fulfill({
      status: available ? 404 : 503,
      json: {
        schemaVersion: SCHEMA_VERSION,
        requestId: 'verification-test',
        error: {
          code: available ? 'NOT_FOUND' : 'COMPONENT_UNAVAILABLE',
          message: available
            ? 'No registry record was supplied.'
            : 'Network unavailable in test fixture.',
          retryable: true,
          details: [],
        },
      },
    }),
  );
  await page.goto(`http://127.0.0.1:3000/verify/${syntheticTx}`);
  await expect(
    page.getByRole('heading', { name: 'Verification unavailable.' }),
  ).toBeVisible();
  available = true;
  await page
    .getByRole('button', { name: 'Retry verification', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Record not found.' }),
  ).toBeVisible();
});

test('genuine-result presentation verifies supplied bytes and signature (synthetic API fixture; no ledger operation)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  // All ledger/account/contract fields below are synthetic presentation data. Private test keys never leave this process.
  const keys = generateKeyPairSync('ed25519');
  const publicKeyHex = keys.publicKey
    .export({ type: 'spki', format: 'der' })
    .subarray(-32)
    .toString('hex');
  const original = EvidenceManifestSchema.parse(examples.proof.manifest);
  const manifest = EvidenceManifestSchema.parse({
    ...original,
    kind: 'local',
    agent: { ...original.agent, publicKeyHex },
    reproduction: { ...original.reproduction, kind: 'local' },
    stellarTransactions: [],
  });
  const proofId = createHash('sha256')
    .update(canonicalManifestBytes(manifest))
    .digest('hex');
  const signature = {
    algorithm: 'ed25519',
    publicKeyHex,
    signedHash: proofId,
    signatureHex: sign(
      null,
      evidenceSigningMessage(proofId),
      keys.privateKey,
    ).toString('hex'),
  };
  const bundle = ProofBundleSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    manifest,
    signature,
    receipt: {
      schemaVersion: SCHEMA_VERSION,
      kind: 'stellar-testnet',
      manifestKind: 'local',
      proofId,
      recordId: proofId,
      transactionHash: syntheticTx,
      contractId: 'C' + 'A'.repeat(55),
      networkPassphrase: TESTNET_PASSPHRASE,
      ledger: 1,
      registeredAt: '2026-11-28T00:00:00.000Z',
      agentAccount: 'G' + 'A'.repeat(55),
      signature,
    },
  });
  const result = VerificationResultSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    status: 'integrity-verified',
    kind: 'stellar-testnet',
    manifestKind: 'local',
    proofId,
    transactionHash: syntheticTx,
    manifestHash: 'match',
    signature: 'valid',
    registry: 'match',
    replay: 'not-run',
    correctness: 'not-established',
  });
  await page.route('**/api/verify/*', (route) =>
    route.fulfill({ json: result }),
  );
  await page.route('**/api/proofs/*', (route) =>
    route.fulfill({ json: bundle }),
  );
  await page.goto(`http://127.0.0.1:3000/verify/${syntheticTx}`);
  await expect(
    page.getByRole('heading', { name: 'Registered integrity matches.' }),
  ).toBeVisible();
  await expect(page.getByText('match / valid', { exact: true })).toBeVisible();
  await expect(
    page.getByText(
      bundle.receipt.kind === 'stellar-testnet'
        ? bundle.receipt.contractId
        : 'unreachable',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText('Software correctness: not established', { exact: true }),
  ).toBeVisible();
  // Screenshot label is test-only DOM, keeping synthetic ledger sentinels explicit in the exported images.
  await page.evaluate(() => {
    const label = document.createElement('aside');
    label.textContent =
      'SYNTHETIC API PRESENTATION TEST — No ledger contacted. All transaction, account and contract identifiers below are test sentinels.';
    label.style.cssText =
      'padding:16px;background:#fffbeb;color:#78350f;border-bottom:2px solid #f59e0b;font:600 14px/1.6 sans-serif;';
    document.body.prepend(label);
  });
  for (const width of [320, 375, 390, 428, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      `public verification at ${width}px`,
    ).toBe(true);
    if (width === 390 || width === 1440) {
      const path = test
        .info()
        .outputPath(`verify-synthetic-result-${width}.png`);
      await page.screenshot({ path, fullPage: true, animations: 'disabled' });
      await test.info().attach(`verify-synthetic-result-${width}`, {
        path,
        contentType: 'image/png',
      });
    }
  }
});
