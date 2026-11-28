import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Braces,
  FileCheck2,
  GitCompareArrows,
  Search,
  Terminal,
} from 'lucide-react';
import { Navigation } from '@/components/navigation';
import { Button } from '@/components/ui/button';
import { ProductPreview } from '@/components/product-preview';
import { CodeView } from '@/components/code-view';
import { configuredSourceMode } from '@/lib/web-config.server';
import { sourceHref } from '@/lib/product-services';
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = configuredSourceMode((await searchParams).mode);
  const steps = [
    {
      icon: Search,
      title: 'Find the unexpected',
      body: 'Explore user journeys in a real browser, within an explicitly authorized scope.',
    },
    {
      icon: Braces,
      title: 'Make it reproducible',
      body: 'Separate suspicions from confirmed failures. Preserve the test and its evidence.',
    },
    {
      icon: GitCompareArrows,
      title: 'Test the fix. Then the test.',
      body: 'Pass with the patch, fail without it, then pass again after restoration.',
    },
    {
      icon: FileCheck2,
      title: 'Seal the evidence',
      body: 'Hash the evidence, register its integrity on Stellar testnet, and leave the diff to a human.',
    },
  ];
  return (
    <>
      <Navigation source={source} />
      <main
        id="main"
        className="mx-auto max-w-7xl px-5 pb-10 pt-10 sm:px-8 lg:px-10 lg:pt-16"
      >
        <div className="mb-7 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="rounded border px-2 py-1 font-mono text-primary">
            LABUG / PRODUCT PREVIEW
          </span>
          <span>Independent testing. Accountable fixes.</span>
        </div>
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1fr] lg:gap-20">
          <section>
            <h1 className="text-[3rem] font-semibold leading-[1.08] tracking-[-0.055em] sm:text-[3.75rem]">
              Find it.
              <br />
              Fix it.
              <br />
              <span className="text-primary">Prove it.</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-8 text-muted-foreground">
              Independent AI testing for developers who want a reproducible
              failure, a reviewable fix and evidence they can inspect.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href={sourceHref('/scans/new', source)}>
                  Start a scan
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/dashboard?mode=fixture">
                  Explore demo
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
            <p className="mt-5 max-w-lg text-xs leading-6 text-muted-foreground">
              For authorized web applications, starting with Stellar apps.
              Engine and chain integration are pending; the walkthrough is
              explicitly simulated.
            </p>
          </section>
          <ProductPreview />
        </div>
        <section
          aria-labelledby="workflow-title"
          className="mt-16 border-t pt-8 sm:mt-20"
        >
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">From behavior to evidence</p>
              <h2
                id="workflow-title"
                className="mt-2 text-2xl font-medium tracking-tight"
              >
                A fix should hold up to scrutiny.
              </h2>
            </div>
            <span className="text-xs text-muted-foreground">
              Find → reproduce → validate → review
            </span>
          </div>
          <ol className="grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step.title} className="border-t pt-5">
                <div className="mb-4 flex items-center justify-between">
                  <step.icon
                    className="size-5 text-primary"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px] text-muted-foreground">
                    0{index + 1}
                  </span>
                </div>
                <h3 className="text-sm font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </section>
        <section className="mt-16 grid gap-8 border-t pt-8 lg:grid-cols-2">
          <div>
            <p className="eyebrow">The sabotage check</p>
            <h2 className="mt-2 text-2xl font-medium tracking-tight">
              A passing test is only the beginning.
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground">
              Removing the patch should bring the failure back. Restoring it
              should make the same test pass. This demonstrates the test’s
              sensitivity to that patch; it does not establish universal
              software correctness.
            </p>
          </div>
          <div className="border-l-2 border-primary pl-6">
            <p className="eyebrow">Stellar’s role</p>
            <h2 className="mt-2 text-lg font-medium">
              A tamper-evident reference to the evidence.
            </h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              A SHA-256 digest and agent signature bind the published evidence.
              A Soroban record can register that digest on testnet. Screenshots,
              tests and human judgment still carry the substance.
            </p>
            <p className="mt-3 text-xs text-muted-foreground">
              No bounty marketplace. No wallet needed to inspect the interface.
            </p>
          </div>
        </section>
        <section className="mt-16 grid gap-8 border-t pt-8 lg:grid-cols-2">
          <div>
            <Terminal className="mb-4 size-5 text-primary" aria-hidden="true" />
            <h2 className="text-xl font-medium tracking-tight">
              One workflow. Your preferred interface.
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-7 text-muted-foreground">
              CLI source is now available on the engine branch, using the shared
              formats. These command names are a preview in this frontend
              checkout; npm publication and genuine full-stack integration
              remain unverified.
            </p>
            <a
              className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm text-primary hover:underline"
              href="https://github.com/jotel-dev/labug"
              target="_blank"
              rel="noreferrer"
            >
              Follow development on GitHub
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </a>
          </div>
          <CodeView
            title="CLI command preview"
            text={'labug scan\nlabug fix\nlabug verify <tx-hash>'}
          />
        </section>
        <footer className="mt-14 flex flex-wrap justify-between gap-4 border-t pt-6 text-xs leading-6 text-muted-foreground">
          <span>labug / Find it. Fix it. Prove it.</span>
          <span>
            Blockchain records evidence integrity. It does not prove software
            correctness.
          </span>
        </footer>
      </main>
    </>
  );
}
