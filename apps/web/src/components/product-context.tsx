'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import {
  apiServices,
  fixtureServices,
  type ProductServices,
  type SourceMode,
} from '@/lib/product-services';
const Context = createContext<Record<SourceMode, ProductServices> | null>(null);
export function ProductProvider({
  assets,
  children,
}: {
  assets: Record<string, string>;
  children: ReactNode;
}) {
  const [services] = useState(() => ({
    api: apiServices(),
    fixture: fixtureServices(assets),
  }));
  return <Context value={services}>{children}</Context>;
}
export function useProduct(source: SourceMode): ProductServices {
  const services = useContext(Context);
  if (!services) throw new Error('Product context is required.');
  return services[source];
}
