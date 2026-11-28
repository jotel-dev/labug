import { Dashboard } from '@/components/dashboard';
import { ProductShell } from '@/components/product-shell';
import { configuredSourceMode as sourceMode } from '@/lib/web-config.server';
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const source = sourceMode((await searchParams).mode);
  return (
    <ProductShell source={source}>
      <Dashboard source={source} />
    </ProductShell>
  );
}
