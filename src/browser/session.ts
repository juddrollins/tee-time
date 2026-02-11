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
    logger.info("No saved auth state — creating unauthenticated context");
    context = await b.newContext();
  }

  return context;
}

export async function getPage(): Promise<Page> {
  const ctx = await getContext();
  const page = await ctx.newPage();
  return page;
}

async function login(ctx: BrowserContext): Promise<void> {
  logger.info("Logging in to TenFore...");

  if (!config.TENFORE_EMAIL || !config.TENFORE_PASSWORD) {
    throw new Error("TENFORE_EMAIL and TENFORE_PASSWORD are required for login");
  }

  const page = await ctx.newPage();

  await page.goto("https://fox.tenfore.golf/auth/login");
  await page.waitForLoadState("networkidle");

  await page.fill('input[type="email"]', config.TENFORE_EMAIL);
  await page.fill('input[type="password"]', config.TENFORE_PASSWORD);
  await page.click('button[type="submit"]');

  // Wait for navigation after login
  await page.waitForURL(`**/${config.GOLF_COURSE_VANITY_NAME}**`, { timeout: 15000 }).catch(() => {
    // Some logins redirect differently; wait for any navigation
    return page.waitForLoadState("networkidle", { timeout: 10000 });
  });

  logger.info("Login successful, saving auth state");
  await ctx.storageState({ path: AUTH_STATE_FILE });
  await page.close();
}

/**
 * Log in via the /auth/login page with a returnTo parameter so that
 * TenFore redirects to the tee time page after successful auth.
 * Returns the page already on the tee time URL, ready for booking.
 */
export async function loginForBooking(
  teeTimeId: number,
  players: number
): Promise<Page> {
  logger.info({ teeTimeId }, "Logging in with returnTo for booking...");

  if (!config.TENFORE_EMAIL || !config.TENFORE_PASSWORD) {
    throw new Error("TENFORE_EMAIL and TENFORE_PASSWORD are required for login");
  }

  // Clear stale context so we get a fresh session
  if (context) await context.close();
  context = null;

  ensureDirs();
  const b = await getBrowser();
  context = await b.newContext();
  const page = await context.newPage();

  // Visit the course page first to establish course context — TenFore is
  // multi-tenant and auth routes require knowing which course is active.
  await page.goto(`https://fox.tenfore.golf/${config.GOLF_COURSE_VANITY_NAME}`);
  await page.waitForLoadState("networkidle");

  const loginUrl = `https://fox.tenfore.golf/auth/login?returnTo=/tee-time/${teeTimeId}?players=${players}&backToSearch=true`;

  await page.goto(loginUrl);
  await page.waitForLoadState("networkidle");

  await page.fill('input[type="email"]', config.TENFORE_EMAIL);
  await page.fill('input[type="password"]', config.TENFORE_PASSWORD);
  await page.click('button[type="submit"]');

  // TenFore should redirect to the tee time page via returnTo
  await page.waitForURL("**/tee-time/**", { timeout: 15000 });
  await page.waitForLoadState("networkidle");

  logger.info("Login successful, saving auth state");
  await context.storageState({ path: AUTH_STATE_FILE });

  return page;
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
      // Clear context and re-login
      if (context) await context.close();
      context = null;
      const b = await getBrowser();
      context = await b.newContext();
      await login(context);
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
