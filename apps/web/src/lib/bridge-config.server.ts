import { bridgeConfiguration } from './backend-bridge.ts';

/** Only route handlers import this function. Never serialize its return value. */
export function privateBridgeConfiguration() {
  return bridgeConfiguration({
    LABUG_LOCAL_BRIDGE: process.env['LABUG_LOCAL_BRIDGE'],
    LABUG_REMOTE_BRIDGE: process.env['LABUG_REMOTE_BRIDGE'],
    LABUG_EXECUTION_VERIFIED: process.env['LABUG_EXECUTION_VERIFIED'],
    LABUG_BRIDGE_ORIGIN: process.env['LABUG_BRIDGE_ORIGIN'],
    LABUG_BACKEND_URL: process.env['LABUG_BACKEND_URL'],
    LABUG_BACKEND_TOKEN: process.env['LABUG_BACKEND_TOKEN'],
    LABUG_BRIDGE_USERNAME: process.env['LABUG_BRIDGE_USERNAME'],
    LABUG_BRIDGE_PASSWORD: process.env['LABUG_BRIDGE_PASSWORD'],
  });
}
