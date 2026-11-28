import type { LabugApiClient, ScanJob } from '@labug/shared/v1';
import {
  FixtureApi,
  DISPLAY_PATCH,
  DISPLAY_PATCH_PATH,
} from './fixture-api.ts';
import { checkedArtifact, type Artifact } from './browser-evidence.ts';
import { httpApiClient, type CancellableApiClient } from './product-api.ts';
import { validatedApiClient } from './integration.ts';
import type { SourceMode } from './api-config.ts';
export type { SourceMode } from './api-config.ts';
export { resolveSourceMode as sourceMode } from './api-config.ts';
export function sourceHref(path: string, source: SourceMode): string {
  return `${path}${path.includes('?') ? '&' : '?'}mode=${source}`;
}
export type ProductServices = {
  api: LabugApiClient;
  history(): Promise<ScanJob[]>;
  proofForBug(id: string): Promise<string | null>;
  readArtifact(artifact: Artifact): Promise<Uint8Array | null>;
  advance?: (id: string) => Promise<void>;
  forSignal?: (signal: AbortSignal) => ProductServices;
};
export function scopeServices(services: ProductServices, signal: AbortSignal) {
  return services.forSignal?.(signal) ?? services;
}
export function fixtureServices(
  assets: Readonly<Record<string, string>>,
): ProductServices {
  const fixture = new FixtureApi();
  return {
    api: validatedApiClient(fixture),
    history: () => fixture.history(),
    proofForBug: (id) => fixture.proofForBug(id),
    advance: (id) => fixture.advance(id),
    async readArtifact(artifact) {
      const text =
        artifact.path === DISPLAY_PATCH_PATH
          ? DISPLAY_PATCH
          : assets[artifact.path];
      return text === undefined
        ? null
        : checkedArtifact(artifact, new TextEncoder().encode(text));
    },
  };
}
/** Session index only: no undocumented list-scans or artifact endpoint is invented. */
export function apiServices(
  client: LabugApiClient = httpApiClient(),
): ProductServices {
  const scans = new Map<string, ScanJob>();
  const proofs = new Map<string, string>();
  function bind(transport: LabugApiClient): ProductServices {
    const validated = validatedApiClient(transport);
    const api: LabugApiClient = {
      ...validated,
      async createScan(request, key) {
        const job = await validated.createScan(request, key);
        scans.set(job.id, job);
        return job;
      },
      async getScan(id) {
        const job = await validated.getScan(id);
        scans.set(job.id, job);
        return job;
      },
      async getProof(id) {
        const bundle = await validated.getProof(id);
        proofs.set(bundle.manifest.bugId, id);
        return bundle;
      },
    };
    return {
      api,
      history: async () =>
        Promise.all(Array.from(scans.keys(), (id) => api.getScan(id))),
      proofForBug: async (id) => proofs.get(id) ?? null,
      readArtifact: async () => null,
      forSignal: (signal) =>
        bind(
          isCancellable(transport) ? transport.withSignal(signal) : transport,
        ),
    };
  }
  return bind(client);
}
function isCancellable(client: LabugApiClient): client is CancellableApiClient {
  return 'withSignal' in client && typeof client.withSignal === 'function';
}
