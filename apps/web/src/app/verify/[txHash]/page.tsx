import { ProductShell } from '@/components/product-shell';
import { VerificationDetails } from '@/components/verification';
import { configuredSourceMode as sourceMode } from '@/lib/web-config.server';
export default async function VerifyTransactionPage({
  params,
  searchParams,
}: {
  params: Promise<{ txHash: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = sourceMode((await searchParams).mode);
  const { txHash } = await params;
  return (
    <ProductShell source={source}>
      <VerificationDetails
        key={`${source}:${txHash}`}
        source={source}
        txHash={txHash}
      />
    </ProductShell>
  );
}
