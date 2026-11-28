'use client';
import { useState } from 'react';
import fixtures from '@labug/shared/fixtures/v1.json';
import { ProofBundleSchema } from '@labug/shared/v1';
import { ArrowRight, Check, Minus } from 'lucide-react';
const manifest = ProofBundleSchema.parse(fixtures.proof).manifest;
const stages = [
  {
    label: 'Original',
    description: 'The reproduction detects the example defect.',
    run: manifest.reproduction.baseline,
  },
  {
    label: 'Patched',
    description: 'The same test passes with the example patch.',
    run:
      manifest.validation.status !== 'not-run'
        ? manifest.validation.reproduction
        : null,
  },
  {
    label: 'Removed',
    description: 'Remove the patch. The same test must fail again.',
    run:
      manifest.sabotage.status !== 'not-run' ? manifest.sabotage.removed : null,
  },
  {
    label: 'Restored',
    description: 'Restore the patch. The same test passes again.',
    run:
      manifest.sabotage.status !== 'not-run'
        ? manifest.sabotage.restored
        : null,
  },
];
export function ProductPreview() {
  const [selected, setSelected] = useState(0);
  const stage = stages[selected] ?? stages[0]!;
  const failed = stage.run?.outcome === 'failed';
  return (
    <section
      className="overflow-hidden rounded-lg border"
      aria-label="Interactive sabotage preview"
    >
      <div className="flex items-center justify-between gap-3 border-b bg-muted/60 px-5 py-4">
        <span className="text-xs font-medium">Patch sensitivity</span>
        <span className="font-mono text-[10px] text-muted-foreground">
          SIMULATED EXAMPLE
        </span>
      </div>
      <div className="p-5 sm:p-7">
        <div
          className="mb-6 grid grid-cols-4 gap-1.5"
          aria-label="Inspect a validation stage"
        >
          {stages.map((item, index) => (
            <button
              key={item.label}
              type="button"
              aria-pressed={selected === index}
              onClick={() => setSelected(index)}
              className={`min-h-14 border-b-2 px-1 py-2 text-xs transition-colors ${selected === index ? 'border-primary text-primary' : 'border-border text-muted-foreground hover:bg-muted'}`}
            >
              <span className="mb-1 block font-mono text-[10px]">
                0{index + 1}
              </span>
              {item.label}
            </button>
          ))}
        </div>
        <div className="mb-5 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="size-1.5 rounded-full bg-primary" />
          One immutable reproduction
        </div>
        <div
          className={`flex min-h-24 items-center gap-4 rounded-md border p-5 ${failed ? 'border-red-200 bg-red-50 text-red-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}
        >
          {failed ? (
            <Minus className="size-6 shrink-0" aria-hidden="true" />
          ) : (
            <Check className="size-6 shrink-0" aria-hidden="true" />
          )}
          <div>
            <p className="text-xs opacity-80">{stage.label} application</p>
            <p className="mt-1 text-xl font-medium tracking-tight">
              {stage.run ? `${failed ? 'Fail' : 'Pass'} · expected` : 'Not run'}
            </p>
          </div>
        </div>
        <p
          className="mt-5 min-h-12 text-sm leading-6 text-muted-foreground"
          aria-live="polite"
        >
          {stage.description}
        </p>
        <a
          href="/dashboard?mode=fixture"
          className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          Explore the fixture workspace
          <ArrowRight className="size-4" aria-hidden="true" />
        </a>
      </div>
      <p className="border-t px-5 py-3 text-[11px] leading-5 text-muted-foreground">
        Fixture outcomes, not executed tests. No scans have run. The live engine
        is not connected.
      </p>
    </section>
  );
}
