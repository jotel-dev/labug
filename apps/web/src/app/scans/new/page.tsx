import { ProductShell } from '@/components/product-shell';
import { configuredSourceMode as sourceMode } from '@/lib/web-config.server';
import { ScanDraft } from '@/components/scan-draft';
export default async function NewScan({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = sourceMode((await searchParams).mode);
  return (
    <ProductShell source={source}>
      <div className="max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-widest text-primary">
          Permission first
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight">
          Prepare an authorized scan.
        </h1>
        <p className="mt-4 leading-7 text-muted-foreground">
          Confirm your scope before any browser session starts. This foundation
          validates scope and configuration. The server remains responsible for
          authorization and network safety.
        </p>
        <ScanDraft source={source} />
      </div>
    </ProductShell>
  );
}
