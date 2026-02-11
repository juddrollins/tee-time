import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";

const DATA_DIR = join(import.meta.dirname, "../../data");
const AUTH_STATE_FILE = join(DATA_DIR, "browser-state.json");
const DEBUG_DIR = join(DATA_DIR, "debug");

let browser: Browser | null = null;
let context: BrowserContext | null = null;

function ensureDirs(): void {
  for (const dir of [DATA_DIR, DEBUG_DIR]) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }
}

export async function getBrowser(): Promise<Browser> {
  if (browser && browser.isConnected()) return browser;
  browser = await chromium.launch({ headless: config.HEADLESS });
  return browser;
}

export async function getContext(): Promise<BrowserContext> {
  if (context) return context;
  ensureDirs();

  const b = await getBrowser();

  if (existsSync(AUTH_STATE_FILE)) {
    logger.info("Restoring saved auth state");
    context = await b.newContext({ storageState: AUTH_STATE_FILE });
  } else {
    // Interactive Google login — uses a separate visible browser, then saves state
    const tempCtx = await b.newContext();
    await login(tempCtx);
    // Now load the saved state into a fresh context on the main browser
    context = await b.newContext({ storageState: AUTH_STATE_FILE });
  }

  return context;
}

export async function getPage(): Promise<Page> {
  const ctx = await getContext();
  const page = await ctx.newPage();
  return page;
}

async function login(_ctx: BrowserContext): Promise<void> {
  logger.info("Logging in to TenFore via Google Sign-In...");
  logger.info("A browser window will open — please complete the Google sign-in.");

  // Google blocks automated sign-in from headless browsers, so we always
  // launch a visible (non-headless) browser for the interactive login flow.
  const loginBrowser = await chromium.launch({ headless: false });
  const loginContext = await loginBrowser.newContext();
  const page = await loginContext.newPage();

  try {
    await page.goto("https://fox.tenfore.golf/auth/login");
    await page.waitForLoadState("networkidle");

    // Click the Google sign-in button
    const googleBtn = page.locator(
      'a[href*="google"], button:has-text("Google"), [data-provider="google"]'
    );
    await googleBtn.first().click();

    // Wait for the user to complete Google auth and be redirected back.
    // We consider login complete once the URL is on fox.tenfore.golf and
    // no longer on the login or accounts.google.com pages.
    await page.waitForURL(
      (url) => {
        const host = url.hostname;
        const path = url.pathname;
        return (
          host === "fox.tenfore.golf" &&
          !path.startsWith("/auth/")
        );
      },
      { timeout: 120_000 }
    );

    logger.info("Login successful, saving auth state");
    await loginContext.storageState({ path: AUTH_STATE_FILE });
  } finally {
    await page.close();
    await loginContext.close();
    await loginBrowser.close();
  }

  // Reload saved state into the main browser context so it picks up cookies
  if (_ctx) {
    await _ctx.close();
    context = null;
  }
}

export async function ensureLoggedIn(): Promise<boolean> {
  try {
    const page = await getPage();
    await page.goto(`https://fox.tenfore.golf/${config.GOLF_COURSE_VANITY_NAME}`);
    await page.waitForLoadState("networkidle");

    // Check if we're redirected to login
    if (page.url().includes("/auth/login")) {
      logger.warn("Session expired, re-logging in");
      await page.close();
      // Clear context and re-login via interactive Google flow
      if (context) await context.close();
      context = null;
      const b = await getBrowser();
      const tempCtx = await b.newContext();
      await login(tempCtx);
      // Reload saved state into new context
      context = await b.newContext({ storageState: AUTH_STATE_FILE });
      return true;
    }

    await page.close();
    return true;
  } catch (err) {
    logger.error({ err }, "Failed to verify login state");
    return false;
  }
}

export async function saveDebugScreenshot(
  page: Page,
  name: string
): Promise<string> {
  ensureDirs();
  const path = join(DEBUG_DIR, `${name}-${Date.now()}.png`);
  await page.screenshot({ path, fullPage: true });
  logger.info({ path }, "Debug screenshot saved");
  return path;
}

export async function closeBrowser(): Promise<void> {
  if (context) {
    await context.close();
    context = null;
  }
  if (browser) {
    await browser.close();
    browser = null;
  }
}

// Standalone test
if (process.argv[1]?.endsWith("session.ts")) {
  const loggedIn = await ensureLoggedIn();
  console.log(`Login status: ${loggedIn ? "OK" : "FAILED"}`);
  await closeBrowser();
}
