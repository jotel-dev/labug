import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Braces,
  Check,
  FileCheck2,
  GitPullRequest,
  LockKeyhole,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Navigation } from '@/components/navigation';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/status';
export default function Home() {
  const steps = [
    {
      icon: Search,
      title: 'Find the unexpected',
      body: 'Explore real journeys in an authorized browser.',
    },
    {
      icon: Braces,
      title: 'Make it reproducible',
      body: 'Turn suspicious behavior into a failing test.',
    },
    {
      icon: GitPullRequest,
      title: 'Test the fix, then test the test',
      body: 'Validate the patch. Remove it. Watch the test fail again.',
    },
    {
      icon: FileCheck2,
      title: 'Seal the evidence',
      body: 'Register an evidence hash on Stellar testnet.',
    },
  ];
  return (
    <>
      <Navigation />
      <main
        id="main"
        className="mx-auto max-w-7xl px-6 pb-20 pt-12 lg:px-10 lg:pt-20"
      >
        <div className="mb-8 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
          <span className="h-px w-8 bg-primary" />
          <span>Independent testing. Accountable fixes.</span>
        </div>
        <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr] lg:gap-24">
          <section>
            <h1 className="max-w-2xl text-5xl font-semibold leading-[1.08] tracking-[-0.055em] sm:text-7xl">
              Find it.
              <br />
              Fix it.
              <br />
              <span className="text-primary">Prove it.</span>
            </h1>
            <p className="mt-7 max-w-lg text-lg leading-8 text-muted-foreground">
              Your app deserves more than &ldquo;it should work.&rdquo; Labug
              turns unexpected behavior into reproducible tests and fixes you
              can review.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/scans/new">
                  Prepare a scan
                  <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="http://127.0.0.1:3001">
                  Explore the payment lab
                  <ArrowUpRight />
                </a>
              </Button>
            </div>
            <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
              <LockKeyhole size={14} aria-hidden="true" />
              Authorized targets only. Every merge stays in your hands.
            </p>
          </section>
          <section
            aria-labelledby="workspace-title"
            className="self-center rounded-xl border"
          >
            <div className="flex items-center justify-between border-b px-6 py-5">
              <h2 id="workspace-title" className="text-sm font-medium">
                Your workspace
              </h2>
              <Status>Not connected</Status>
            </div>
            <div className="px-6 py-10">
              <div className="mb-5 flex size-12 items-center justify-center rounded-lg border bg-muted">
                <Search
                  size={22}
                  className="text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
              <h3 className="text-xl font-medium tracking-tight">
                A clean slate. A clear starting point.
              </h3>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                No scans have run. Connect the engine to explore an authorized
                target and build an evidence trail.
              </p>
              <div className="mt-7 space-y-3 border-t pt-5 text-sm">
                {[
                  'Reproduction before a confirmed bug',
                  'Human review before a merge',
                  'Integrity evidence, with honest limits',
                ].map((text) => (
                  <p key={text} className="flex items-start gap-2.5">
                    <Check
                      size={16}
                      className="mt-0.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    {text}
                  </p>
                ))}
              </div>
            </div>
            <div className="border-t bg-muted/60 px-6 py-4 text-xs leading-5 text-muted-foreground">
              Foundation preview · Scan execution and proof registration are not
              connected.
            </div>
          </section>
        </div>
        <section
          aria-labelledby="workflow-title"
          className="mt-24 border-t pt-10"
        >
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-widest text-primary">
                From behavior to evidence
              </p>
              <h2
                id="workflow-title"
                className="mt-3 text-2xl font-medium tracking-tight"
              >
                A fix should hold up to scrutiny.
              </h2>
            </div>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck size={16} aria-hidden="true" />
              Built for human review
            </span>
          </div>
          <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, i) => (
              <li key={step.title} className="border-t pt-5">
                <div className="mb-5 flex items-center justify-between">
                  <step.icon
                    size={20}
                    className="text-primary"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-xs text-muted-foreground">
                    0{i + 1}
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
        <footer className="mt-16 flex flex-wrap justify-between gap-4 border-t pt-6 text-xs leading-5 text-muted-foreground">
          <span>Labug · An independent testing agent for web apps.</span>
          <span>
            Blockchain records evidence integrity. It does not prove software
            correctness.
          </span>
        </footer>
      </main>
    </>
  );
}
