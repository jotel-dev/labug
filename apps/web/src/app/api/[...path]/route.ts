import { backendBridge } from '@/lib/backend-bridge';
import { privateBridgeConfiguration } from '@/lib/bridge-config.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return backendBridge(request, privateBridgeConfiguration);
}
export function POST(request: Request) {
  return backendBridge(request, privateBridgeConfiguration);
}
