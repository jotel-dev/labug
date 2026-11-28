import { backendBridge } from '@/lib/backend-bridge';
import { privateBridgeConfiguration } from '@/lib/bridge-config.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Native local-owner authentication; backend bearer credentials never reach the browser. */
export function GET(request: Request) {
  return backendBridge(request, privateBridgeConfiguration);
}
