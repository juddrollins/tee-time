import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import type { BookingRecord, BookingStatus } from "../types.js";
import { logger } from "../utils/logger.js";

const DATA_DIR = join(import.meta.dirname, "../../data");
const BOOKINGS_FILE = join(DATA_DIR, "bookings.json");

function ensureDataDir(): void {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readBookings(): BookingRecord[] {
  ensureDataDir();
  if (!existsSync(BOOKINGS_FILE)) return [];
  const raw = readFileSync(BOOKINGS_FILE, "utf-8");
  return JSON.parse(raw);
}

function writeBookings(bookings: BookingRecord[]): void {
  ensureDataDir();
  writeFileSync(BOOKINGS_FILE, JSON.stringify(bookings, null, 2));
}

export function createBooking(
  teeTimeId: number,
  dateScheduled: string,
  courseName: string,
  priceBeforeTax: number,
  players: number,
  holes: number
): BookingRecord {
  const bookings = readBookings();
  const now = new Date().toISOString();
  const record: BookingRecord = {
    id: randomBytes(8).toString("hex"),
    teeTimeId,
    dateScheduled,
    courseName,
    priceBeforeTax,
    players,
    holes,
    status: "booked",
    confirmToken: randomBytes(16).toString("hex"),
    createdAt: now,
    updatedAt: now,
  };
  bookings.push(record);
  writeBookings(bookings);
  logger.info({ id: record.id, teeTimeId }, "Booking record created");
  return record;
}

export function updateBookingStatus(
  id: string,
  status: BookingStatus,
  failureReason?: string
): BookingRecord | null {
  const bookings = readBookings();
  const booking = bookings.find((b) => b.id === id);
  if (!booking) return null;
  booking.status = status;
  booking.updatedAt = new Date().toISOString();
  if (failureReason) booking.failureReason = failureReason;
  writeBookings(bookings);
  logger.info({ id, status }, "Booking status updated");
  return booking;
}

export function findByToken(token: string): BookingRecord | null {
  return readBookings().find((b) => b.confirmToken === token) ?? null;
}

export function findByStatus(status: BookingStatus): BookingRecord[] {
  return readBookings().filter((b) => b.status === status);
}

export function findById(id: string): BookingRecord | null {
  return readBookings().find((b) => b.id === id) ?? null;
}

export function getAllBookings(): BookingRecord[] {
  return readBookings();
}

/** Check if there's an active (booked or confirmed) booking for a given date (YYYY-MM-DD) */
export function hasActiveBookingForDate(date: string): BookingRecord | null {
  return (
    readBookings().find(
      (b) =>
        b.dateScheduled.startsWith(date) &&
        (b.status === "booked" || b.status === "confirmed")
    ) ?? null
  );
}
