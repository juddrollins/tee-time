import express from "express";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";
import { findByToken, updateBookingStatus } from "../state/store.js";
import { cancelBooking } from "../browser/cancel.js";
import { sendCancellationEmail } from "../notifications/email.js";
import { formatForDisplay } from "../utils/dates.js";

const app = express();

app.get("/confirm/:token", async (req, res) => {
  const booking = findByToken(req.params.token);

  if (!booking) {
    res.status(404).send(page("Not Found", "Booking not found."));
    return;
  }

  if (booking.status === "confirmed") {
    res.send(page("Already Confirmed", "This tee time is already confirmed. See you on the course!"));
    return;
  }

  if (booking.status !== "booked") {
    res.send(page("Cannot Confirm", `This booking has status: ${booking.status}`));
    return;
  }

  updateBookingStatus(booking.id, "confirmed");
  const displayDate = formatForDisplay(booking.dateScheduled);

  logger.info({ bookingId: booking.id }, "Booking confirmed by user");
  res.send(
    page(
      "Confirmed!",
      `Your tee time at <strong>${booking.courseName}</strong> on <strong>${displayDate}</strong> is confirmed. See you on the course!`
    )
  );
});

app.get("/decline/:token", async (req, res) => {
  const booking = findByToken(req.params.token);

  if (!booking) {
    res.status(404).send(page("Not Found", "Booking not found."));
    return;
  }

  if (booking.status === "cancelled") {
    res.send(page("Already Cancelled", "This tee time has already been cancelled."));
    return;
  }

  if (booking.status !== "booked") {
    res.send(page("Cannot Cancel", `This booking has status: ${booking.status}`));
    return;
  }

  // Cancel via Playwright
  const result = await cancelBooking(booking);
  if (result.success) {
    updateBookingStatus(booking.id, "cancelled");
    await sendCancellationEmail(booking, "Declined by user");
    logger.info({ bookingId: booking.id }, "Booking declined by user");
    res.send(page("Cancelled", "Your tee time has been cancelled."));
  } else {
    res.status(500).send(
      page("Error", `Failed to cancel: ${result.error}. Please cancel manually.`)
    );
  }
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

function page(title: string, body: string): string {
  return `<!DOCTYPE html>
<html>
<head><title>${title}</title><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family: sans-serif; max-width: 500px; margin: 60px auto; text-align: center; padding: 0 20px;">
  <h1>${title}</h1>
  <p>${body}</p>
</body>
</html>`;
}

export function startConfirmationServer(): void {
  app.listen(config.CONFIRM_SERVER_PORT, () => {
    logger.info(
      { port: config.CONFIRM_SERVER_PORT },
      "Confirmation server started"
    );
  });
}
