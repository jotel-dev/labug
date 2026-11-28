import { ProductShell } from '@/components/product-shell';
import { ScanSummary } from '@/components/scan-summary';
import { sourceMode } from '@/lib/product-services';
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
