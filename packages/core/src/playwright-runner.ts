import { existsSync } from 'node:fs';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright';
import type { ProposedBrowserAction } from './ai.js';
import { EngineError } from './ids.js';
import type {
  BrowserActionResult,
  BrowserObservation,
  BrowserRunner,
  BrowserSession,
  BrowserSessionOptions,
  InteractiveElementSummary,
} from './interfaces.js';
import {
  nodeDnsResolver,
  redactSecrets,
  validateNavigationTarget,
  type DnsResolver,
} from './security.js';

const MAX_CAPTURED_LOGS = 50;

class PlaywrightBrowserSession implements BrowserSession {
  readonly #browser: Browser;
  readonly #context: BrowserContext;
  readonly #page: Page;
  readonly #options: BrowserSessionOptions;
  readonly #dnsResolver: DnsResolver;
  readonly #consoleErrors: string[] = [];
  readonly #pageErrors: string[] = [];
  readonly #failedResponses: {
    readonly url: string;
    readonly status: number;
  }[] = [];

  constructor(
    browser: Browser,
    context: BrowserContext,
    page: Page,
    options: BrowserSessionOptions,
    dnsResolver: DnsResolver,
  ) {
    this.#browser = browser;
    this.#context = context;
    this.#page = page;
    this.#options = options;
    this.#dnsResolver = dnsResolver;

    this.#page.on('console', (msg) => {
      if (
        msg.type() === 'error' &&
        this.#consoleErrors.length < MAX_CAPTURED_LOGS
      ) {
        this.#consoleErrors.push(redactSecrets(msg.text()).slice(0, 500));
      }
    });
    this.#page.on('pageerror', (err) => {
      if (this.#pageErrors.length < MAX_CAPTURED_LOGS) {
        this.#pageErrors.push(redactSecrets(err.message).slice(0, 500));
      }
    });
    this.#page.on('response', (res) => {
      if (
        res.status() >= 500 &&
        this.#failedResponses.length < MAX_CAPTURED_LOGS
      ) {
        this.#failedResponses.push({
          url: redactSecrets(res.url()).slice(0, 300),
          status: res.status(),
        });
      }
    });
  }

  async init(): Promise<void> {
    await this.#context.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      const check = await validateNavigationTarget(
        reqUrl,
        this.#options.allowedOrigins,
        this.#options.allowLocalDemo,
        this.#dnsResolver,
      );
      if (!check.ok) {
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });

    this.#context.on('page', (popup) => {
      void popup.close().catch(() => undefined);
    });

    const initialCheck = await validateNavigationTarget(
      this.#options.targetUrl,
      this.#options.allowedOrigins,
      this.#options.allowLocalDemo,
      this.#dnsResolver,
    );
    if (!initialCheck.ok) {
      throw new EngineError('UNAUTHORIZED_TARGET', initialCheck.message, false);
    }

    await this.#page.goto(this.#options.targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: this.#options.timeoutMs,
    });
  }

  async observe(): Promise<BrowserObservation> {
    const url = this.#page.url();
    const title = redactSecrets(await this.#page.title()).slice(0, 200);

    // Trusted static extraction script only; never executes model-provided strings.
    const extracted = await this.#page.evaluate(() => {
      const nodes = Array.from(
        document.querySelectorAll(
          'button, a[href], input, select, textarea, [role="button"], form',
        ),
      ).slice(0, 40);

      const interactive: Array<{
        tag: string;
        role: string | null;
        name: string;
        selector: string;
        type: string | null;
        disabled: boolean;
      }> = [];

      nodes.forEach((el, index) => {
        const tag = el.tagName.toLowerCase();
        const id = el.getAttribute('id');
        const nameAttr = el.getAttribute('name');
        const testId = el.getAttribute('data-testid');
        const typeAttr = el.getAttribute('type');
        let selector = tag;
        if (testId && /^[A-Za-z0-9_-]+$/.test(testId)) {
          selector = `[data-testid="${testId}"]`;
        } else if (id && /^[A-Za-z0-9_-]+$/.test(id)) {
          selector = `#${id}`;
        } else if (nameAttr && /^[A-Za-z0-9_-]+$/.test(nameAttr)) {
          selector = `${tag}[name="${nameAttr}"]`;
        } else {
          selector = `${tag}:nth-of-type(${String(index + 1)})`;
        }
        const rawLabel =
          el.getAttribute('aria-label') ||
          (el instanceof HTMLElement ? el.innerText : '') ||
          el.getAttribute('placeholder') ||
          nameAttr ||
          id ||
          tag;
        interactive.push({
          tag,
          role: el.getAttribute('role'),
          name: rawLabel.replace(/\s+/g, ' ').trim().slice(0, 120),
          selector,
          type: typeAttr,
          disabled:
            el instanceof HTMLButtonElement ||
            el instanceof HTMLInputElement ||
            el instanceof HTMLSelectElement ||
            el instanceof HTMLTextAreaElement
              ? el.disabled
              : false,
        });
      });

      const bodyText = (document.body?.innerText ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 2000);

      return { interactive, bodyText };
    });

    const interactiveElements: InteractiveElementSummary[] =
      extracted.interactive.map((item) => ({
        tag: item.tag,
        role: item.role,
        name: redactSecrets(item.name),
        selector: item.selector,
        type: item.type,
        disabled: item.disabled,
      }));

    const screenshotBytes = await this.#page.screenshot({
      type: 'png',
      fullPage: false,
    });

    return {
      url: redactSecrets(url),
      title,
      interactiveElements,
      visibleTextExcerpt: redactSecrets(extracted.bodyText),
      consoleErrors: [...this.#consoleErrors],
      pageErrors: [...this.#pageErrors],
      failedResponses: [...this.#failedResponses],
      screenshotPng: new Uint8Array(screenshotBytes),
    };
  }

  async execute(action: ProposedBrowserAction): Promise<BrowserActionResult> {
    const timeout = Math.min(this.#options.timeoutMs, 10_000);
    let ok = true;
    let errorMessage: string | null = null;

    try {
      switch (action.kind) {
        case 'click': {
          await this.#page.locator(action.selector).first().click({ timeout });
          break;
        }
        case 'fill': {
          await this.#page
            .locator(action.selector)
            .first()
            .fill(action.value, { timeout });
          break;
        }
        case 'submit': {
          const locator = this.#page.locator(action.selector).first();
          const tagName = await locator.evaluate((el) =>
            el.tagName.toLowerCase(),
          );
          if (tagName === 'form') {
            const submitBtn = locator
              .locator('button[type="submit"], input[type="submit"], button')
              .first();
            if ((await submitBtn.count()) > 0) {
              await submitBtn.click({ timeout });
            } else {
              await locator.press('Enter', { timeout });
            }
          } else {
            await locator.click({ timeout });
          }
          break;
        }
        case 'navigate': {
          const check = await validateNavigationTarget(
            action.url,
            this.#options.allowedOrigins,
            this.#options.allowLocalDemo,
            this.#dnsResolver,
          );
          if (!check.ok) {
            throw new EngineError('UNAUTHORIZED_TARGET', check.message, false);
          }
          await this.#page.goto(action.url, {
            waitUntil: 'domcontentloaded',
            timeout,
          });
          break;
        }
        case 'reload': {
          await this.#page.reload({ waitUntil: 'domcontentloaded', timeout });
          break;
        }
        case 'back': {
          await this.#page.goBack({ waitUntil: 'domcontentloaded', timeout });
          break;
        }
        case 'set-viewport': {
          await this.#page.setViewportSize({
            width: action.width,
            height: action.height,
          });
          break;
        }
        case 'finish': {
          break;
        }
      }
      await this.#page.waitForTimeout(100);
    } catch (caught: unknown) {
      ok = false;
      errorMessage = redactSecrets(
        caught instanceof Error ? caught.message : 'Browser action failed',
      ).slice(0, 500);
    }

    const observation = await this.observe();
    return {
      ok,
      action,
      observation,
      errorMessage,
    };
  }

  async close(): Promise<void> {
    await this.#context.close().catch(() => undefined);
    await this.#browser.close().catch(() => undefined);
  }
}

/** Real Playwright Chromium browser runner enforcing strict egress and download policies. */
export class PlaywrightBrowserRunner implements BrowserRunner {
  readonly kind = 'playwright' as const;
  readonly #dnsResolver: DnsResolver;

  constructor(dnsResolver: DnsResolver = nodeDnsResolver) {
    this.#dnsResolver = dnsResolver;
  }

  async isAvailable(): Promise<boolean> {
    try {
      const executable = chromium.executablePath();
      return executable.length > 0 && existsSync(executable);
    } catch {
      return false;
    }
  }

  async openSession(options: BrowserSessionOptions): Promise<BrowserSession> {
    if (!(await this.isAvailable())) {
      throw new EngineError(
        'COMPONENT_UNAVAILABLE',
        'Playwright Chromium executable is not installed',
        false,
      );
    }
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({
        acceptDownloads: false,
        viewport: { width: 1280, height: 800 },
      });
      const page = await context.newPage();
      const session = new PlaywrightBrowserSession(
        browser,
        context,
        page,
        options,
        this.#dnsResolver,
      );
      await session.init();
      return session;
    } catch (err) {
      await browser.close().catch(() => undefined);
      throw err;
    }
  }
}
