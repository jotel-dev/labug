import {
  BugReportSchema,
  SCHEMA_VERSION,
  type BugReport,
  type ScanRequest,
} from '@labug/shared/v1';
import type { AiProvider, ProposedBrowserAction } from './ai.js';
import { createBugId, EngineError, nowTimestamp } from './ids.js';
import type {
  BrowserObservation,
  BrowserRunner,
  BugExplorer,
  ExplorationResult,
} from './interfaces.js';
import {
  LOCAL_DEMO_ORIGIN,
  redactSecrets,
  validateNavigationTarget,
} from './security.js';

export interface DiscoveredFindingDetails {
  readonly bugId: string;
  readonly steps: readonly string[];
  readonly observedError: string;
  readonly targetUrl: string;
  readonly screenshotPng: Uint8Array | null;
}

export interface DetailedExplorationResult extends ExplorationResult {
  readonly findings: readonly DiscoveredFindingDetails[];
  readonly actionTrace: readonly ProposedBrowserAction[];
  readonly plannerKind: AiProvider['kind'];
}

function summarizeInteractive(obs: BrowserObservation): string {
  return obs.interactiveElements
    .slice(0, 25)
    .map(
      (el) =>
        `${el.tag}[${el.selector}] name=${JSON.stringify(el.name.slice(0, 60))} type=${el.type ?? 'none'} disabled=${String(el.disabled)}`,
    )
    .join('\n')
    .slice(0, 2500);
}

function formatActionStep(action: ProposedBrowserAction): string {
  switch (action.kind) {
    case 'click':
      return `click ${action.selector}`;
    case 'fill':
      return `fill ${action.selector} with ${JSON.stringify(redactSecrets(action.value))}`;
    case 'submit':
      return `submit ${action.selector}`;
    case 'navigate':
      return `navigate ${action.url}`;
    case 'reload':
      return 'reload page';
    case 'back':
      return 'navigate back';
    case 'set-viewport':
      return `set viewport ${String(action.width)}x${String(action.height)}`;
    case 'finish':
      return `finish: ${action.summary}`;
  }
}

/** Runs an autonomous AI observation-plan-act-evaluate browser exploration loop. */
export class AutonomousBugExplorer implements BugExplorer {
  readonly #ai: AiProvider;
  readonly #browser: BrowserRunner;
  readonly #maxStepsCap: number;

  constructor(ai: AiProvider, browser: BrowserRunner, maxStepsCap = 50) {
    this.#ai = ai;
    this.#browser = browser;
    this.#maxStepsCap = maxStepsCap;
  }

  async explore(
    scanId: string,
    request: ScanRequest,
    signal?: AbortSignal,
  ): Promise<DetailedExplorationResult> {
    if (!this.#ai.isAvailable()) {
      throw new EngineError(
        'COMPONENT_UNAVAILABLE',
        `AI provider ${this.#ai.id} is not available`,
        false,
      );
    }

    const allowLocalDemo =
      request.authorization.localDemoOrigin === LOCAL_DEMO_ORIGIN;
    const session = await this.#browser.openSession({
      targetUrl: request.targetUrl,
      allowedOrigins: request.authorization.allowedOrigins,
      allowLocalDemo,
      timeoutMs: Math.min(request.limits.maxDurationMs, 30_000),
    });

    const reports: BugReport[] = [];
    const findings: DiscoveredFindingDetails[] = [];
    const actionTrace: ProposedBrowserAction[] = [];
    const history: string[] = [];
    const evidenceNotes: string[] = [];
    const maxSteps = Math.min(request.limits.maxActions, this.#maxStepsCap);

    let prevPageErrors = 0;
    let prevConsoleErrors = 0;
    let prevFailedResponses = 0;

    try {
      let observation = await session.observe();
      prevPageErrors = observation.pageErrors.length;
      prevConsoleErrors = observation.consoleErrors.length;
      prevFailedResponses = observation.failedResponses.length;

      if (prevPageErrors > 0 || prevFailedResponses > 0) {
        const bugId = createBugId();
        const errText =
          observation.pageErrors[0] ??
          `HTTP ${String(observation.failedResponses[0]?.status ?? 500)} on initial load`;
        reports.push(
          BugReportSchema.parse({
            schemaVersion: SCHEMA_VERSION,
            id: bugId,
            scanId,
            title: 'Uncaught error or server failure on initial page load',
            severity: prevFailedResponses > 0 ? 'high' : 'medium',
            impact: redactSecrets(errText).slice(0, 2000),
            discoveredAt: nowTimestamp(),
            status: 'suspected',
            reproduction: null,
          }),
        );
        findings.push({
          bugId,
          steps: [`open ${request.targetUrl}`],
          observedError: errText,
          targetUrl: observation.url,
          screenshotPng: observation.screenshotPng ?? null,
        });
      }

      for (let stepIndex = 0; stepIndex < maxSteps; stepIndex++) {
        if (signal?.aborted) {
          evidenceNotes.push('Exploration stopped by cancellation signal');
          break;
        }

        const proposed = await this.#ai.planBrowserAction({
          stepIndex,
          maxSteps,
          url: observation.url,
          title: observation.title,
          interactiveSummary: summarizeInteractive(observation),
          recentConsoleErrors: observation.consoleErrors.slice(-3),
          recentNetworkFailures: observation.failedResponses
            .slice(-3)
            .map((r) => `${String(r.status)} ${r.url}`),
          history: history.slice(-8),
          ...(this.#ai.capabilities.vision && observation.screenshotPng
            ? { screenshotPng: observation.screenshotPng }
            : {}),
        });

        if (proposed.kind === 'navigate') {
          const check = await validateNavigationTarget(
            proposed.url,
            request.authorization.allowedOrigins,
            allowLocalDemo,
          );
          if (!check.ok) {
            evidenceNotes.push(
              `Blocked unauthorized proposed navigation to ${redactSecrets(proposed.url)}`,
            );
            history.push(`blocked navigate ${proposed.url}`);
            continue;
          }
        }

        actionTrace.push(proposed);
        const stepLabel = formatActionStep(proposed);
        history.push(stepLabel);

        if (proposed.kind === 'finish') {
          if (proposed.suspectedIssue && reports.length === 0) {
            const bugId = createBugId();
            reports.push(
              BugReportSchema.parse({
                schemaVersion: SCHEMA_VERSION,
                id: bugId,
                scanId,
                title: redactSecrets(proposed.suspectedIssue.title).slice(
                  0,
                  200,
                ),
                severity: proposed.suspectedIssue.severity,
                impact: redactSecrets(proposed.suspectedIssue.impact).slice(
                  0,
                  2000,
                ),
                discoveredAt: nowTimestamp(),
                status: 'suspected',
                reproduction: null,
              }),
            );
            findings.push({
              bugId,
              steps: [...history],
              observedError: proposed.suspectedIssue.impact,
              targetUrl: observation.url,
              screenshotPng: observation.screenshotPng ?? null,
            });
          }
          evidenceNotes.push(redactSecrets(proposed.summary));
          break;
        }

        const outcome = await session.execute(proposed);
        observation = outcome.observation;

        const newPageErrs = observation.pageErrors.slice(prevPageErrors);
        const newConsoleErrs =
          observation.consoleErrors.slice(prevConsoleErrors);
        const newFailures =
          observation.failedResponses.slice(prevFailedResponses);

        prevPageErrors = observation.pageErrors.length;
        prevConsoleErrors = observation.consoleErrors.length;
        prevFailedResponses = observation.failedResponses.length;

        if (
          newPageErrs.length > 0 ||
          newConsoleErrs.length > 0 ||
          newFailures.length > 0 ||
          !outcome.ok
        ) {
          const reason =
            newPageErrs[0] ??
            newConsoleErrs[0] ??
            (newFailures[0]
              ? `HTTP ${String(newFailures[0].status)} from ${newFailures[0].url}`
              : null) ??
            outcome.errorMessage ??
            'Unexpected browser error';

          const bugId = createBugId();
          reports.push(
            BugReportSchema.parse({
              schemaVersion: SCHEMA_VERSION,
              id: bugId,
              scanId,
              title: `Runtime anomaly after ${stepLabel}`.slice(0, 200),
              severity:
                newPageErrs.length > 0 || newFailures.length > 0
                  ? 'high'
                  : 'medium',
              impact: redactSecrets(reason).slice(0, 2000),
              discoveredAt: nowTimestamp(),
              status: 'suspected',
              reproduction: null,
            }),
          );
          findings.push({
            bugId,
            steps: [...history],
            observedError: reason,
            targetUrl: observation.url,
            screenshotPng: observation.screenshotPng ?? null,
          });
        }
      }
    } finally {
      await session.close();
    }

    const usage = this.#ai.getUsage();
    evidenceNotes.push(
      `Exploration executed ${String(actionTrace.length)} action(s) with ${usage.activeProvider} (${usage.activeModel}, kind=${this.#ai.kind}, requests=${String(usage.requestsUsed)}, tokens=${String(usage.totalTokens)}, fallbacks=${String(usage.fallbackCount)}); found ${String(reports.length)} suspected issue(s).`,
    );

    return {
      reports,
      findings,
      actionCount: actionTrace.length,
      actionTrace,
      evidenceNotes,
      plannerKind: this.#ai.kind,
    };
  }
}
