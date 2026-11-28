import { Navigation } from '@/components/navigation';
import { ScanDraft } from '@/components/scan-draft';
export default function NewScan() {
  return (
    <>
      <Navigation />
      <main id="main" className="mx-auto max-w-2xl px-6 py-16">
        <p className="text-xs font-medium uppercase tracking-widest text-primary">
          Permission first
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight">
          Prepare an authorized scan.
        </h1>
        <p className="mt-4 leading-7 text-muted-foreground">
          Confirm your scope before any browser session starts. This foundation
          does not submit scans or contact your target.
        </p>
        <ScanDraft />
      </main>
    </>
  );
}
