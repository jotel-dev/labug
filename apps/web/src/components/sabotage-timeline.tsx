import type { EvidenceManifest, ReproductionEvidence } from '@labug/shared/v1';
import { Status } from '@/components/status';
import { ArtifactPanel } from '@/components/artifact-panel';
import { sabotageStages } from '@/lib/proof-view';
import type { ProductServices } from '@/lib/product-services';
export function SabotageTimeline({
  manifest,
  reproduction = null,
  services,
  simulated,
}: {
  manifest: EvidenceManifest | null;
  reproduction?: ReproductionEvidence | null;
  services: ProductServices;
  simulated: boolean;
}) {
  const stages = sabotageStages(manifest, reproduction);
  const digest =
    manifest?.reproduction.test.sha256 ?? reproduction?.test.sha256;
  return (
    <section aria-labelledby="sabotage-title">
      <div className="mb-4">
        <p className="eyebrow">Test the fix. Then test the test.</p>
        <h2
          id="sabotage-title"
          className="mt-2 text-xl font-medium tracking-tight"
        >
          The sabotage check.
        </h2>
      </div>
      <ol
        className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4"
        aria-label="Four-stage sabotage validation"
      >
        {stages.map((stage, index) => {
          const run = stage.run;
          const matches = run?.outcome === stage.expected;
          return (
            <li key={stage.label} className="min-w-0 rounded-md border p-4">
              <p className="font-mono text-[10px] text-muted-foreground">
                0{index + 1} / {simulated ? 'SIMULATED' : 'RECORDED'}
              </p>
              <h3 className="mt-3 text-sm font-medium">{stage.label}</h3>
              <div className="mt-4">
                <Status
                  tone={
                    !run
                      ? 'neutral'
                      : run.outcome === 'passed'
                        ? 'success'
                        : 'danger'
                  }
                >
                  {!run
                    ? 'Not run'
                    : run.outcome === 'error'
                      ? 'Runner error'
                      : `${run.outcome === 'failed' ? 'Fail' : 'Pass'} · ${matches ? 'expected' : 'unexpected'}`}
                </Status>
              </div>
              {run ? (
                <>
                  <p className="mt-4 font-mono text-[11px] text-muted-foreground">
                    exit {run.exitCode ?? '—'} · {run.durationMs} ms
                  </p>
                  <p className="mt-1 text-[10px] leading-5 text-muted-foreground">
                    {simulated
                      ? 'Sample execution metadata'
                      : `${run.assertionFailures} assertion failure(s)`}
                  </p>
                  <details className="mt-3">
                    <summary className="cursor-pointer py-2 text-xs font-medium">
                      Test output
                    </summary>
                    <div className="mt-2">
                      <ArtifactPanel
                        artifact={run.output}
                        services={services}
                        title={`${stage.label} output`}
                      />
                    </div>
                  </details>
                </>
              ) : (
                <p className="mt-4 text-xs leading-6 text-muted-foreground">
                  {stage.reason}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {digest && (
        <p className="mt-4 break-all font-mono text-[10px] leading-6 text-muted-foreground">
          Same reproduction SHA-256 at every stage: {digest}
        </p>
      )}
      <p className="mt-3 text-xs leading-6 text-muted-foreground">
        Removing and restoring the patch tests the reproduction’s sensitivity to
        that change. It does not prove universal software correctness. A missing
        or failed stage is never automatically marked passed.
      </p>
    </section>
  );
}
