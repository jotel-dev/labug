'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import {
  apiServices,
  fixtureServices,
  type ProductServices,
  type SourceMode,
} from '@/lib/product-services';
import { httpApiClient } from '@/lib/product-api';
import type { WebConfiguration } from '@/lib/api-config';
const Context = createContext<Record<SourceMode, ProductServices> | null>(null);
export function ProductProvider({
  assets,
  configuration,
  children,
}: {
  assets: Record<string, string>;
  configuration: WebConfiguration;
  children: ReactNode;
}) {
  const [services] = useState(() => ({
    api: apiServices(
      httpApiClient(fetch, {
        baseUrl: configuration.apiBaseUrl,
        timeoutMs: configuration.timeoutMs,
        readRetries: configuration.readRetries,
      }),
    ),
    fixture: fixtureServices(assets),
  }));
  return <Context value={services}>{children}</Context>;
}
export function useProduct(source: SourceMode): ProductServices {
  const services = useContext(Context);
  if (!services) throw new Error('Product context is required.');
  return services[source];
}
