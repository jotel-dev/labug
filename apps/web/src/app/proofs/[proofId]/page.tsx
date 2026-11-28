import { ProductShell } from '@/components/product-shell';
import { ProofDetails } from '@/components/proof-details';
import { sourceMode } from '@/lib/product-services';
export default async function ProofPage({
  params,
  searchParams,
}: {
  params: Promise<{ proofId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = sourceMode((await searchParams).mode);
  const { proofId } = await params;
  return (
    <ProductShell source={source}>
      <ProofDetails
        key={`${source}:${proofId}`}
        proofId={proofId}
        source={source}
      />
    </ProductShell>
  );
}
