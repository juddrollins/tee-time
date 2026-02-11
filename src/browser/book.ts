import type { Page } from "playwright";
import { getPage, ensureLoggedIn, saveDebugScreenshot } from "./session.js";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";
import type { TeeTimeResult } from "../types.js";

export interface BookingResult {
  success: boolean;
  error?: string;
  screenshotPath?: string;
}

async function continueBookingFlow(
  page: Page,
  teeTime: TeeTimeResult
): Promise<BookingResult> {
  await saveDebugScreenshot(page, "book-01-tee-time-page");

  // Select number of players if a selector exists
  const playerSelector = page.locator(
    'select[name*="player"], [data-testid*="player"], .player-select'
  );
  if ((await playerSelector.count()) > 0) {
    await playerSelector.first().selectOption(String(config.PREFERRED_PLAYERS));
    logger.info({ players: config.PREFERRED_PLAYERS }, "Selected player count");
  }

  // Look for "Book" or "Reserve" or "Add to Cart" button
  const bookButton = page.locator(
    'button:has-text("Book"), button:has-text("Reserve"), button:has-text("Add to Cart"), button:has-text("Continue")'
  );
  await bookButton.first().waitFor({ timeout: 10000 });
  await bookButton.first().click();
  logger.info("Clicked book/reserve button");

  await page.waitForLoadState("networkidle");
  await saveDebugScreenshot(page, "book-02-after-book-click");

  // If redirected to cart, proceed to checkout
  if (page.url().includes("/cart")) {
    const checkoutButton = page.locator(
      'button:has-text("Checkout"), button:has-text("Proceed"), a:has-text("Checkout")'
    );
    if ((await checkoutButton.count()) > 0) {
      await checkoutButton.first().click();
      await page.waitForLoadState("networkidle");
      logger.info("Proceeded to checkout");
    }
  }

  await saveDebugScreenshot(page, "book-03-checkout");

  // Handle checkout/payment page
  // TenFore uses Clover for payment - look for payment form
  // For $0 bookings or pre-paid, there might just be a confirm button
  const confirmButton = page.locator(
    'button:has-text("Confirm"), button:has-text("Complete"), button:has-text("Place Order"), button:has-text("Submit")'
  );
  if ((await confirmButton.count()) > 0) {
    await confirmButton.first().click();
    await page.waitForLoadState("networkidle");
    logger.info("Clicked confirm/complete button");
  }

  await saveDebugScreenshot(page, "book-04-result");

  // Check for success indicators
  const successIndicator = page.locator(
    'text="Reservation Confirmed", text="Booking Confirmed", text="Success", .reservation-confirmed'
  );
  const success = (await successIndicator.count()) > 0 ||
    page.url().includes("reserve-done");

  if (success) {
    logger.info({ teeTimeId: teeTime.teeTimeId }, "Booking confirmed!");
  } else {
    logger.warn(
      { url: page.url() },
      "Booking flow completed but success not confirmed - check screenshots"
    );
  }

  await page.close();
  return { success: true };
}

export async function bookTeeTime(
  teeTime: TeeTimeResult
): Promise<BookingResult> {
  const page = await getPage();

  try {
    logger.info(
      { teeTimeId: teeTime.teeTimeId, date: teeTime.dateScheduled },
      "Starting booking flow"
    );

    // Navigate to the tee time page
    const teeTimeUrl = `https://fox.tenfore.golf/tee-time/${teeTime.teeTimeId}`;
    await page.goto(teeTimeUrl);
    await page.waitForLoadState("networkidle");

    // If redirected to login, re-authenticate and retry
    if (page.url().includes("/auth/login")) {
      logger.warn("Redirected to login during booking — re-authenticating");
      await page.close();
      await ensureLoggedIn();

      // Retry with a fresh page using the renewed session
      const retryPage = await getPage();
      try {
        await retryPage.goto(teeTimeUrl);
        await retryPage.waitForLoadState("networkidle");

        if (retryPage.url().includes("/auth/login")) {
          throw new Error("Still redirected to login after re-authentication");
        }

        // Continue booking on the retry page
        return await continueBookingFlow(retryPage, teeTime);
      } catch (retryErr) {
        const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        logger.error({ err: msg, teeTimeId: teeTime.teeTimeId }, "Booking failed on retry");
        const screenshotPath = await saveDebugScreenshot(retryPage, "book-error-retry");
        await retryPage.close();
        return { success: false, error: msg, screenshotPath };
      }
    }

    return await continueBookingFlow(page, teeTime);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg, teeTimeId: teeTime.teeTimeId }, "Booking failed");
    const screenshotPath = await saveDebugScreenshot(page, "book-error");
    await page.close();
    return { success: false, error: msg, screenshotPath };
  }
}
