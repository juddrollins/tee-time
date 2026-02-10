import { getPage, saveDebugScreenshot } from "./session.js";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";
import type { BookingRecord } from "../types.js";

export interface CancelResult {
  success: boolean;
  error?: string;
}

export async function cancelBooking(
  booking: BookingRecord
): Promise<CancelResult> {
  const page = await getPage();

  try {
    logger.info(
      { bookingId: booking.id, teeTimeId: booking.teeTimeId },
      "Starting cancellation flow"
    );

    // Navigate to reservations/profile page where bookings are listed
    await page.goto(
      `https://fox.tenfore.golf/${config.GOLF_COURSE_VANITY_NAME}`
    );
    await page.waitForLoadState("networkidle");

    // Navigate to profile/reservations
    // Look for a user menu or reservations link
    const profileLink = page.locator(
      'a:has-text("Reservations"), a:has-text("My Bookings"), a[href*="profile"], a[href*="reservations"]'
    );
    if ((await profileLink.count()) > 0) {
      await profileLink.first().click();
      await page.waitForLoadState("networkidle");
    } else {
      // Try direct navigation to profile
      await page.goto("https://fox.tenfore.golf/auth/profile");
      await page.waitForLoadState("networkidle");
    }

    await saveDebugScreenshot(page, "cancel-01-reservations");

    // Find the specific booking by tee time ID or date
    const bookingDate = new Date(booking.dateScheduled);
    const dateStr = bookingDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "America/New_York",
    });

    // Look for the booking entry - try multiple strategies
    const bookingEntry = page.locator(
      `text="${dateStr}", [data-tee-time-id="${booking.teeTimeId}"]`
    );

    if ((await bookingEntry.count()) > 0) {
      await bookingEntry.first().click();
      await page.waitForLoadState("networkidle");
    }

    await saveDebugScreenshot(page, "cancel-02-booking-detail");

    // Click cancel button
    const cancelButton = page.locator(
      'button:has-text("Cancel"), button:has-text("Cancel Reservation"), a:has-text("Cancel")'
    );
    await cancelButton.first().waitFor({ timeout: 10000 });
    await cancelButton.first().click();
    logger.info("Clicked cancel button");

    // Handle confirmation dialog
    const confirmCancel = page.locator(
      'button:has-text("Yes"), button:has-text("Confirm"), button:has-text("OK")'
    );
    if ((await confirmCancel.count()) > 0) {
      await confirmCancel.first().click();
      await page.waitForLoadState("networkidle");
      logger.info("Confirmed cancellation");
    }

    await saveDebugScreenshot(page, "cancel-03-result");

    logger.info(
      { bookingId: booking.id, teeTimeId: booking.teeTimeId },
      "Cancellation completed"
    );

    await page.close();
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(
      { err: msg, bookingId: booking.id },
      "Cancellation failed"
    );
    await saveDebugScreenshot(page, "cancel-error");
    await page.close();
    return { success: false, error: msg };
  }
}
