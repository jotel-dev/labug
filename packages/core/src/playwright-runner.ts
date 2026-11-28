import { chromium } from 'playwright';
import { EngineError } from './ids.js';
import type {
  BrowserRunner,
  BrowserSession,
  BrowserSessionOptions,
} from './interfaces.js';

/** Real Playwright browser availability check and session boundary. */
export class PlaywrightBrowserRunner implements BrowserRunner {
  readonly kind = 'playwright' as const;

  async isAvailable(): Promise<boolean> {
    try {
      const executable = chromium.executablePath();
      const { existsSync } = await import('node:fs');
      return executable.length > 0 && existsSync(executable);
    } catch {
      return false;
    }
  }

  async openSession(_options: BrowserSessionOptions): Promise<BrowserSession> {
    void _options;
    throw new EngineError(
      'COMPONENT_UNAVAILABLE',
      'Playwright exploration session implementation arrives in Phase E1',
      false,
    );
  }
}
