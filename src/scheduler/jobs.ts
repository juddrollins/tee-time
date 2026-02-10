import cron from "node-cron";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";
import { searchTeeTimes, pickBestTeeTime } from "../api/tenfore-search.js";
import { bookTeeTime } from "../browser/book.js";
import { cancelBooking } from "../browser/cancel.js";
import { ensureLoggedIn } from "../browser/session.js";
import {
  createBooking,
  findByStatus,
  hasActiveBookingForDate,
  updateBookingStatus,
} from "../state/store.js";
import {
  sendBookingConfirmationEmail,
  sendCancellationEmail,
  sendFailureEmail,
} from "../notifications/email.js";
import {
  nextDayOfWeek,
  dayNameToNumber,
  isWithinHours,
} from "../utils/dates.js";

/**
 * Search for and book a tee time for the next preferred day.
 * @param isInitialRelease - true on the midnight run when tee times first drop;
 *                           false on the 30-min polling runs (skips failure emails)
 */
export async function runBookingJob(
  isInitialRelease = false
): Promise<void> {
  logger.info(
    { isInitialRelease },
    "=== Booking job started ==="
  );

  try {
    const targetDay = nextDayOfWeek(dayNameToNumber(config.PREFERRED_DAY));
    const date = targetDay.format("YYYY-MM-DD");

    // Skip if we already have an active booking for this date
    const existing = hasActiveBookingForDate(date);
    if (existing) {
      logger.info(
        { bookingId: existing.id, date },
        "Already have an active booking for target date, skipping"
      );
      return;
    }

    logger.info({ targetDate: date }, "Searching for tee times");

    const results = await searchTeeTimes({
      courseId: config.GOLF_COURSE_ID,
      date,
      timeStart: config.PREFERRED_TIME_START,
      timeEnd: config.PREFERRED_TIME_END,
      players: config.PREFERRED_PLAYERS,
      holes: config.PREFERRED_HOLES,
    });

    if (results.length === 0) {
      logger.warn({ date }, "No tee times found in window");
      if (isInitialRelease) {
        await sendFailureEmail(
          "No tee times available in the preferred time window.",
          `Searching for ${date} ${config.PREFERRED_TIME_START}-${config.PREFERRED_TIME_END}`
        );
      }
      return;
    }

    const best = pickBestTeeTime(results, config.PREFERRED_PLAYERS);
    if (!best) {
      logger.warn("No tee times with enough availability");
      if (isInitialRelease) {
        await sendFailureEmail(
          "All tee times in the window are fully booked.",
          `Searching for ${date} with ${config.PREFERRED_PLAYERS} player(s)`
        );
      }
      return;
    }

    logger.info(
      { teeTimeId: best.teeTimeId, time: best.dateScheduled, price: best.priceBeforeTax },
      "Best tee time selected, booking..."
    );

    // Ensure we're logged in
    await ensureLoggedIn();

    const result = await bookTeeTime(best);
    if (!result.success) {
      const booking = createBooking(
        best.teeTimeId,
        best.dateScheduled,
        best.golfCourseName,
        best.priceBeforeTax,
        config.PREFERRED_PLAYERS,
        config.PREFERRED_HOLES
      );
      updateBookingStatus(booking.id, "failed", result.error);
      await sendFailureEmail(
        result.error ?? "Unknown error",
        "Playwright booking flow"
      );
      return;
    }

    const booking = createBooking(
      best.teeTimeId,
      best.dateScheduled,
      best.golfCourseName,
      best.priceBeforeTax,
      config.PREFERRED_PLAYERS,
      config.PREFERRED_HOLES
    );

    await sendBookingConfirmationEmail(booking);
    logger.info({ bookingId: booking.id }, "Booking complete, email sent");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg }, "Booking job failed");
    await sendFailureEmail(msg, "Booking job").catch(() => {});
  }
}

/** Check for unconfirmed bookings that are <24h away and auto-cancel them */
export async function runCancelCheckJob(): Promise<void> {
  logger.info("Cancel check running");

  const unconfirmed = findByStatus("booked");
  for (const booking of unconfirmed) {
    if (isWithinHours(booking.dateScheduled, 24)) {
      logger.warn(
        { bookingId: booking.id, date: booking.dateScheduled },
        "Unconfirmed booking within 24h - auto-cancelling"
      );

      await ensureLoggedIn();
      const result = await cancelBooking(booking);
      if (result.success) {
        updateBookingStatus(booking.id, "cancelled");
        await sendCancellationEmail(
          booking,
          "Auto-cancelled: not confirmed within 24 hours of tee time"
        );
      } else {
        logger.error(
          { bookingId: booking.id, err: result.error },
          "Auto-cancel failed"
        );
        await sendFailureEmail(
          result.error ?? "Unknown error",
          `Auto-cancel for booking ${booking.id}`
        );
      }
    }
  }
}

/** Health check: verify auth state and log status */
export async function runHealthCheck(): Promise<void> {
  logger.info("Health check running");

  const loggedIn = await ensureLoggedIn();
  logger.info({ loggedIn }, "Auth state check");

  const booked = findByStatus("booked");
  const confirmed = findByStatus("confirmed");
  logger.info(
    { unconfirmed: booked.length, confirmed: confirmed.length },
    "Booking summary"
  );
}

export function scheduleJobs(): void {
  // Saturday at midnight ET - tee times release for the following Saturday
  cron.schedule("0 0 * * 6", () => {
    runBookingJob(true).catch((err) =>
      logger.error({ err }, "Initial booking cron failed")
    );
  });

  // Every 30 minutes - check for cancellations / newly available slots
  // Skips automatically if we already have an active booking for the target date
  cron.schedule("*/30 * * * *", () => {
    runBookingJob(false).catch((err) =>
      logger.error({ err }, "Polling booking cron failed")
    );
  });

  // Every hour - check for unconfirmed bookings to auto-cancel
  cron.schedule("0 * * * *", () => {
    runCancelCheckJob().catch((err) =>
      logger.error({ err }, "Cancel check cron failed")
    );
  });

  // Daily at 8 AM - health check
  cron.schedule("0 8 * * *", () => {
    runHealthCheck().catch((err) =>
      logger.error({ err }, "Health check cron failed")
    );
  });

  logger.info(
    "Cron jobs scheduled: booking (Sat midnight), poll (every 30min), cancel-check (hourly), health (daily 8AM)"
  );
}
