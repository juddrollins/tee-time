import { createTransport } from "nodemailer";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";
import { formatForDisplay } from "../utils/dates.js";
import type { BookingRecord } from "../types.js";

const transporter = createTransport({
  host: config.SMTP_HOST,
  port: config.SMTP_PORT,
  secure: false,
  auth: {
    user: config.SMTP_USER,
    pass: config.SMTP_PASS,
  },
});

export async function sendBookingConfirmationEmail(
  booking: BookingRecord
): Promise<void> {
  const confirmUrl = `${config.CONFIRM_SERVER_URL}/confirm/${booking.confirmToken}`;
  const declineUrl = `${config.CONFIRM_SERVER_URL}/decline/${booking.confirmToken}`;
  const displayDate = formatForDisplay(booking.dateScheduled);

  const html = `
    <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto;">
      <h2>Tee Time Booked!</h2>
      <p>A tee time has been automatically booked for you:</p>
      <table style="border-collapse: collapse; width: 100%; margin: 16px 0;">
        <tr><td style="padding: 8px; font-weight: bold;">Course</td><td style="padding: 8px;">${booking.courseName}</td></tr>
        <tr><td style="padding: 8px; font-weight: bold;">Date & Time</td><td style="padding: 8px;">${displayDate}</td></tr>
        <tr><td style="padding: 8px; font-weight: bold;">Players</td><td style="padding: 8px;">${booking.players}</td></tr>
        <tr><td style="padding: 8px; font-weight: bold;">Holes</td><td style="padding: 8px;">${booking.holes}</td></tr>
        <tr><td style="padding: 8px; font-weight: bold;">Price</td><td style="padding: 8px;">$${booking.priceBeforeTax.toFixed(2)}</td></tr>
      </table>
      <p>Please confirm or decline this booking:</p>
      <div style="margin: 24px 0;">
        <a href="${confirmUrl}" style="background: #22c55e; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin-right: 12px;">Confirm</a>
        <a href="${declineUrl}" style="background: #ef4444; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;">Decline</a>
      </div>
      <p style="color: #666; font-size: 14px;">If you don't respond, this booking will be <strong>automatically cancelled</strong> 24 hours before the tee time.</p>
    </div>
  `;

  await transporter.sendMail({
    from: config.SMTP_USER,
    to: config.NOTIFICATION_EMAIL,
    subject: `Tee Time Booked: ${displayDate}`,
    html,
  });

  logger.info(
    { bookingId: booking.id, to: config.NOTIFICATION_EMAIL },
    "Booking confirmation email sent"
  );
}

export async function sendCancellationEmail(
  booking: BookingRecord,
  reason: string
): Promise<void> {
  const displayDate = formatForDisplay(booking.dateScheduled);

  const html = `
    <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto;">
      <h2>Tee Time Cancelled</h2>
      <p>Your tee time has been cancelled:</p>
      <table style="border-collapse: collapse; width: 100%; margin: 16px 0;">
        <tr><td style="padding: 8px; font-weight: bold;">Course</td><td style="padding: 8px;">${booking.courseName}</td></tr>
        <tr><td style="padding: 8px; font-weight: bold;">Date & Time</td><td style="padding: 8px;">${displayDate}</td></tr>
      </table>
      <p><strong>Reason:</strong> ${reason}</p>
    </div>
  `;

  await transporter.sendMail({
    from: config.SMTP_USER,
    to: config.NOTIFICATION_EMAIL,
    subject: `Tee Time Cancelled: ${displayDate}`,
    html,
  });

  logger.info(
    { bookingId: booking.id, reason },
    "Cancellation email sent"
  );
}

export async function sendFailureEmail(
  error: string,
  context: string
): Promise<void> {
  const html = `
    <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto;">
      <h2>Tee Time Booking Error</h2>
      <p><strong>Context:</strong> ${context}</p>
      <p><strong>Error:</strong></p>
      <pre style="background: #f3f4f6; padding: 12px; border-radius: 6px; overflow-x: auto;">${error}</pre>
    </div>
  `;

  await transporter.sendMail({
    from: config.SMTP_USER,
    to: config.NOTIFICATION_EMAIL,
    subject: "Tee Time Booking Error",
    html,
  });

  logger.info("Failure notification email sent");
}
