import { ProductShell } from '@/components/product-shell';
import { ScanSummary } from '@/components/scan-summary';
import { configuredSourceMode as sourceMode } from '@/lib/web-config.server';
export default async function ScanPage({
  params,
  searchParams,
}: {
  params: Promise<{ scanId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = sourceMode((await searchParams).mode);
  return (
    <ProductShell source={source}>
      <ScanSummary scanId={(await params).scanId} source={source} />
    </ProductShell>
  );
}
