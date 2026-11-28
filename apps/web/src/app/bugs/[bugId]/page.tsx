import { ProductShell } from '@/components/product-shell';
import { BugDetails } from '@/components/bug-details';
import { configuredSourceMode as sourceMode } from '@/lib/web-config.server';
export default async function BugPage({
  params,
  searchParams,
}: {
  params: Promise<{ bugId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = sourceMode((await searchParams).mode);
  const { bugId } = await params;
  return (
    <ProductShell source={source}>
      <BugDetails key={`${source}:${bugId}`} bugId={bugId} source={source} />
    </ProductShell>
  );
}
