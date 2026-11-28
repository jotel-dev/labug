import { ProductShell } from '@/components/product-shell';
import { VerificationLookup } from '@/components/verification';
import { configuredSourceMode as sourceMode } from '@/lib/web-config.server';
export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = sourceMode((await searchParams).mode);
  return (
    <ProductShell source={source}>
      <VerificationLookup source={source} />
    </ProductShell>
  );
}
