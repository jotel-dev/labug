import { Navigation } from '@/components/navigation';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/status';
import { CodeView } from '@/components/code-view';
import { Notice } from '@/components/product-ui';
import { configuredSourceMode } from '@/lib/web-config.server';
export default async function Foundation({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = configuredSourceMode((await searchParams).mode);
  return (
    <>
      <Navigation source={source} />
      <main id="main" className="mx-auto max-w-5xl space-y-12 px-6 py-16">
        <section>
          <p className="text-xs uppercase tracking-widest text-primary">
            Product foundation
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight">
            Clarity is a design decision.
          </h1>
          <p className="mt-4 max-w-xl leading-7 text-muted-foreground">
            Geist for the interface. Geist Mono for evidence. A neutral canvas
            and a single blue accent keep the work in focus.
          </p>
        </section>
        <section className="border-t pt-7">
          <h2 className="mb-5 text-lg font-medium">
            Status is always written, never just colored.
          </h2>
          <div className="flex flex-wrap gap-3">
            <Status>Queued</Status>
            <Status tone="info">Running</Status>
            <Status tone="warning">Suspected</Status>
            <Status tone="success">Confirmed by a test</Status>
            <Status tone="danger">Failed</Status>
          </div>
        </section>
        <section className="border-t pt-7">
          <h2 className="mb-5 text-lg font-medium">Severity</h2>
          <div className="flex flex-wrap gap-3">
            <Status tone="danger">Critical</Status>
            <Status tone="danger">High</Status>
            <Status tone="warning">Medium</Status>
            <Status tone="info">Low</Status>
            <Status>Informational</Status>
          </div>
        </section>
        <section className="border-t pt-7">
          <h2 className="mb-5 text-lg font-medium">Actions</h2>
          <div className="flex flex-wrap gap-3">
            <Button>Primary action</Button>
            <Button variant="outline">Secondary action</Button>
            <Button variant="ghost">Quiet action</Button>
            <Button disabled>Unavailable</Button>
          </div>
        </section>
        <section className="border-t pt-7">
          <h2 className="mb-4 text-lg font-medium">Evidence typography</h2>
          <CodeView
            title="Review policy example"
            text={
              '// Interface example; no command is executed.\nconst humanReviewRequired = true;'
            }
          />
          <div className="mt-5">
            <Notice>
              Inspect and copy supplied evidence. Unavailable executions and
              receipts stay unavailable; a registered digest does not prove
              software correctness.
            </Notice>
          </div>
        </section>
      </main>
    </>
  );
}
