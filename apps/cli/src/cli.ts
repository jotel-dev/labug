import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Command } from 'commander';
import {
  FixRequestSchema,
  SCHEMA_VERSION,
  ScanRequestSchema,
  Sha256Schema,
  type LabugApiClient,
  type ProofBundle,
  type VerificationResult,
} from '@labug/shared/v1';
import { hashManifest } from '@labug/shared/node';
import { redactSecrets } from '@labug/core/security';
import { verifyDetachedSignature } from '@labug/core/evidence';
import { HttpLabugApiClient, LabugHttpError } from '@labug/api/client';

export interface CliIo {
  readonly stdout: (line: string) => void;
  readonly stderr: (line: string) => void;
}

export interface CliContext {
  readonly io?: CliIo;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly createClient?: (
    apiUrl: string,
    token: string | null,
  ) => LabugApiClient;
}

export const CLI_VERSION = '0.1.0';

function defaultIo(): CliIo {
  return {
    stdout: (line) => console.log(line),
    stderr: (line) => console.error(line),
  };
}

function formatOut(
  io: CliIo,
  jsonMode: boolean,
  payload: unknown,
  humanLines: readonly string[],
): void {
  if (jsonMode) {
    io.stdout(redactSecrets(JSON.stringify(payload, null, 2)));
    return;
  }
  for (const line of humanLines) {
    io.stdout(redactSecrets(line));
  }
}

export async function runCli(
  argv: readonly string[],
  context: CliContext = {},
): Promise<number> {
  const io = context.io ?? defaultIo();
  const env = context.env ?? process.env;
  const makeClient =
    context.createClient ??
    ((apiUrl: string, token: string | null) =>
      new HttpLabugApiClient(apiUrl, token));

  let exitCode = 0;

  const program = new Command();
  program
    .name('labug')
    .description(
      'Labug — Find it. Fix it. Prove it. CLI for authorized scans, isolated fixes, and Stellar proof verification.',
    )
    .version(CLI_VERSION)
    .option(
      '--api-url <url>',
      'Labug API base URL',
      env['LABUG_API_URL'] ?? 'http://127.0.0.1:3002',
    )
    .option(
      '--token <token>',
      'API bearer token (prefer LABUG_API_TOKEN env var)',
    )
    .option('--json', 'Emit machine-readable JSON output', false)
    .exitOverride()
    .configureOutput({
      writeOut: (str) => io.stdout(str.trimEnd()),
      writeErr: (str) => io.stderr(redactSecrets(str.trimEnd())),
    });

  const getGlobal = () => {
    const opts = program.opts<{
      apiUrl: string;
      token?: string;
      json: boolean;
    }>();
    const token = opts.token ?? env['LABUG_API_TOKEN'] ?? null;
    return {
      apiUrl: opts.apiUrl,
      token,
      json: Boolean(opts.json),
      client: makeClient(opts.apiUrl, token),
    };
  };

  program
    .command('init')
    .description('Create a template labug.config.json without secrets')
    .option('--out <path>', 'Output file path', 'labug.config.json')
    .option('--force', 'Overwrite an existing config file', false)
    .action((opts: { out: string; force: boolean }) => {
      const globalOpts = getGlobal();
      const targetPath = resolve(opts.out);
      if (existsSync(targetPath) && !opts.force) {
        io.stderr(
          `Config already exists at ${targetPath}. Use --force to overwrite.`,
        );
        exitCode = 2;
        return;
      }
      const template = {
        schemaVersion: SCHEMA_VERSION,
        apiUrl: 'http://127.0.0.1:3002',
        repository: {
          url: 'https://github.com/org/repo.git',
          baseCommit: '0'.repeat(40),
        },
        authorization: {
          localDemoOrigin: null,
          allowedOrigins: ['https://staging.example.com'],
        },
        note: 'Set LABUG_API_TOKEN in environment variables; never store secrets in this file.',
      };
      writeFileSync(
        targetPath,
        JSON.stringify(template, null, 2) + '\n',
        'utf8',
      );
      formatOut(io, globalOpts.json, { initialized: targetPath }, [
        `Initialized Labug config template at ${targetPath}`,
      ]);
    });

  program
    .command('scan')
    .description('Submit an explicitly authorized scan job')
    .requiredOption('--target <url>', 'Authorized target HTTP(S) URL')
    .requiredOption('--repo <url>', 'Canonical HTTPS repository URL')
    .requiredOption('--commit <sha>', '40-hex base Git commit')
    .requiredOption('--actor <id>', 'Authenticated actor ID')
    .option(
      '--confirm',
      'Explicitly confirm authorization to test the target',
      false,
    )
    .option(
      '--local-demo',
      'Enable exact http://127.0.0.1:3001 demo exception',
      false,
    )
    .option('--seed <hex16>', '16-hex deterministic seed')
    .option(
      '--wait',
      'Poll events until the scan reaches a terminal state',
      false,
    )
    .action(
      async (opts: {
        target: string;
        repo: string;
        commit: string;
        actor: string;
        confirm: boolean;
        localDemo: boolean;
        seed?: string;
        wait: boolean;
      }) => {
        const globalOpts = getGlobal();
        if (!opts.confirm) {
          io.stderr(
            'Explicit authorization confirmation is required. Re-run with --confirm.',
          );
          exitCode = 2;
          return;
        }
        let targetOrigin: string;
        try {
          targetOrigin = new URL(opts.target).origin;
        } catch {
          io.stderr('Invalid --target URL');
          exitCode = 2;
          return;
        }
        const now = Date.now();
        const requestCandidate = {
          schemaVersion: SCHEMA_VERSION,
          targetUrl: opts.target,
          repository: {
            url: opts.repo,
            baseCommit: opts.commit,
          },
          authorization: {
            confirmed: true,
            actorId: opts.actor,
            grantedAt: new Date(now - 1000).toISOString(),
            expiresAt: new Date(now + 3_600_000).toISOString(),
            allowedOrigins: [targetOrigin],
            localDemoOrigin: opts.localDemo ? 'http://127.0.0.1:3001' : null,
          },
          limits: {
            maxDurationMs: 120_000,
            maxActions: 50,
            maxRetries: 1,
            memoryMiB: 512,
            cpuMillis: 60_000,
            maxFuzzCases: 100,
            maxEvidenceBytes: 10_485_760,
          },
          seed: opts.seed ?? randomBytes(8).toString('hex'),
        };

        const validated = ScanRequestSchema.safeParse(requestCandidate);
        if (!validated.success) {
          io.stderr(
            `Scan request validation failed: ${validated.error.issues.map((i) => i.message).join('; ')}`,
          );
          exitCode = 2;
          return;
        }

        const idempotencyKey = `cli-scan-${randomBytes(8).toString('hex')}`;
        const job = await globalOpts.client.createScan(
          validated.data,
          idempotencyKey,
        );

        const dashboardBase = (
          env['LABUG_WEB_URL'] ?? 'https://labug-six.vercel.app'
        ).replace(/\/+$/, '');
        const dashboardUrl = `${dashboardBase}/scans/${job.id}?mode=api`;

        if (!opts.wait) {
          formatOut(io, globalOpts.json, { ...job, dashboardUrl }, [
            `Queued scan ${job.id} (status=${job.status}, phase=${job.phase})`,
            `Dashboard: ${dashboardUrl}`,
          ]);
          return;
        }

        let after = 0;
        let terminal = false;
        const events = [];
        for (let poll = 0; poll < 120 && !terminal; poll++) {
          const page = await globalOpts.client.getEvents(job.id, after);
          events.push(...page.items);
          after = page.nextAfter;
          terminal = page.terminal;
          if (!terminal) {
            await sleep(50);
          }
        }
        const finalJob = await globalOpts.client.getScan(job.id);
        const bugs = await globalOpts.client.getBugs(job.id);
        formatOut(
          io,
          globalOpts.json,
          { job: finalJob, bugs: bugs.items, events },
          [
            `Scan ${finalJob.id}: status=${finalJob.status}, bugs=${String(finalJob.bugCount)}, confirmed=${String(finalJob.confirmedBugCount)}`,
            ...bugs.items.map(
              (b) => `  - [${b.status}] ${b.id} (${b.severity}): ${b.title}`,
            ),
          ],
        );
        if (finalJob.status === 'failed') {
          exitCode = 1;
        }
      },
    );

  program
    .command('fix <bugId>')
    .description(
      'Request isolated reproduction and patch generation for a confirmed bug (or create a pay-per-fix escrow order with --order)',
    )
    .option('--commit <sha>', '40-hex base Git commit')
    .option(
      '--repro-sha256 <sha256>',
      '64-hex SHA-256 of immutable reproduction test',
    )
    .option(
      '--order',
      'Create a pay-per-verified-fix escrow order and return the dashboard payment URL',
      false,
    )
    .option(
      '--amount-stroops <stroops>',
      'Escrow amount in integer stroops',
      '50000000',
    )
    .action(
      async (
        bugId: string,
        opts: {
          commit?: string;
          reproSha256?: string;
          order: boolean;
          amountStroops: string;
        },
      ) => {
        const globalOpts = getGlobal();
        if (opts.order) {
          if (!(globalOpts.client instanceof HttpLabugApiClient)) {
            io.stderr('Repair order creation requires HTTP API client');
            exitCode = 2;
            return;
          }
          const order = await globalOpts.client.createRepairOrder({
            schemaVersion: SCHEMA_VERSION,
            bugId,
            amountStroops: opts.amountStroops,
          });
          const dashboardBase = (
            env['LABUG_WEB_URL'] ?? 'https://labug-six.vercel.app'
          ).replace(/\/+$/, '');
          const paymentUrl = `${dashboardBase}/bugs/${bugId}?order=${order.id}&mode=api`;
          formatOut(io, globalOpts.json, { ...order, paymentUrl }, [
            `Created repair order ${order.id} for bug ${order.bugId} (${order.pricing.displayAmount}, status=${order.status})`,
            `Authorize escrow payment in dashboard: ${paymentUrl}`,
          ]);
          return;
        }
        if (!opts.commit || !opts.reproSha256) {
          io.stderr(
            '--commit and --repro-sha256 are required unless using --order',
          );
          exitCode = 2;
          return;
        }
        const parsed = FixRequestSchema.safeParse({
          schemaVersion: SCHEMA_VERSION,
          baseCommit: opts.commit,
          reproductionTestSha256: opts.reproSha256,
        });
        if (!parsed.success) {
          io.stderr(
            'Invalid fix preconditions (commit or reproductionTestSha256)',
          );
          exitCode = 2;
          return;
        }
        const idempotencyKey = `cli-fix-${randomBytes(8).toString('hex')}`;
        const fixJob = await globalOpts.client.fixBug(
          bugId,
          parsed.data,
          idempotencyKey,
        );
        formatOut(io, globalOpts.json, fixJob, [
          `Queued fix job ${fixJob.id} for bug ${fixJob.bugId} (status=${fixJob.status})`,
          'Note: Generated patches remain isolated and require human review before merging.',
        ]);
      },
    );

  program
    .command('verify <identifier>')
    .description(
      'Verify a Stellar proof transaction hash (or --proof bundle SHA-256) and recompute integrity hashes',
    )
    .option(
      '--proof',
      'Treat identifier as a 64-hex proofId instead of txHash',
      false,
    )
    .action(async (identifier: string, opts: { proof: boolean }) => {
      const globalOpts = getGlobal();
      if (!Sha256Schema.safeParse(identifier).success) {
        io.stderr(
          'Identifier must be a 64-character lowercase hex SHA-256 hash',
        );
        exitCode = 2;
        return;
      }

      if (opts.proof) {
        const bundle: ProofBundle =
          await globalOpts.client.getProof(identifier);
        const recomputed = hashManifest(bundle.manifest);
        const hashMatches = recomputed === bundle.receipt.proofId;
        const signatureValid =
          bundle.signature !== null &&
          verifyDetachedSignature(recomputed, bundle.signature);
        const summary = {
          proofId: bundle.receipt.proofId,
          kind: bundle.receipt.kind,
          manifestKind: bundle.manifest.kind,
          manifestHash: hashMatches ? 'match' : 'mismatch',
          signature: signatureValid ? 'valid' : 'invalid-or-missing',
          correctness: 'not-established',
        };
        formatOut(io, globalOpts.json, summary, [
          `Proof ${summary.proofId}: kind=${summary.kind}, hash=${summary.manifestHash}, signature=${summary.signature}`,
          'Trust notice: Integrity verification does not establish software correctness.',
        ]);
        if (!hashMatches || bundle.receipt.kind === 'simulated') {
          exitCode = 3;
        }
        return;
      }

      const result: VerificationResult =
        await globalOpts.client.verifyTransaction(identifier);
      formatOut(io, globalOpts.json, result, [
        `Verification status: ${result.status} (kind=${result.kind}, correctness=${result.correctness})`,
        result.status === 'integrity-verified'
          ? `  proofId=${result.proofId} manifestHash=${result.manifestHash} signature=${result.signature} registry=${result.registry}`
          : result.status === 'unverified'
            ? `  reason=${result.reason}`
            : `  fixture-only proofId=${result.proofId} (not genuine Stellar verification)`,
      ]);
      if (result.status !== 'integrity-verified') {
        exitCode = 3;
      }
    });

  try {
    await program.parseAsync([...argv], { from: 'user' });
  } catch (caught: unknown) {
    const err = caught as {
      code?: string;
      exitCode?: number;
      message?: string;
    };
    if (
      err.code === 'commander.helpDisplayed' ||
      err.code === 'commander.version'
    ) {
      return 0;
    }
    if (caught instanceof LabugHttpError) {
      io.stderr(
        redactSecrets(
          `API error (${String(caught.statusCode)}): ${caught.message}`,
        ),
      );
      return caught.statusCode === 503 ? 3 : 1;
    }
    if (typeof err.exitCode === 'number') {
      return err.exitCode;
    }
    io.stderr(
      redactSecrets(
        caught instanceof Error ? caught.message : 'CLI command failed',
      ),
    );
    return 1;
  }

  return exitCode;
}
