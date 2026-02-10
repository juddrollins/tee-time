import dayjs from "dayjs";
import utc from "dayjs/plugin/utc.js";
import timezone from "dayjs/plugin/timezone.js";

dayjs.extend(utc);
dayjs.extend(timezone);

const TZ = "America/New_York";

/** Get next occurrence of a given day of week (0=Sun, 6=Sat) */
export function nextDayOfWeek(dayOfWeek: number): dayjs.Dayjs {
  const today = dayjs().tz(TZ);
  const currentDay = today.day();
  const daysUntil =
    currentDay <= dayOfWeek
      ? dayOfWeek - currentDay
      : 7 - currentDay + dayOfWeek;
  // If today is the target day, go to next week
  const offset = daysUntil === 0 ? 7 : daysUntil;
  return today.add(offset, "day").startOf("day");
}

/** Get the next Saturday */
export function nextSaturday(): dayjs.Dayjs {
  return nextDayOfWeek(6);
}

/** Parse a time string like "08:00" into hours and minutes */
function parseTime(time: string): { hour: number; minute: number } {
  const [hour, minute] = time.split(":").map(Number);
  return { hour, minute };
}

/** Build a date string for the TenFore API (YYYY-MM-DDTHH:mm:ss) */
export function toApiDate(date: dayjs.Dayjs, time: string): string {
  const { hour, minute } = parseTime(time);
  return date.hour(hour).minute(minute).second(0).format("YYYY-MM-DDTHH:mm:ss");
}

/** Check if a date is less than N hours from now */
export function isWithinHours(dateStr: string, hours: number): boolean {
  const target = dayjs(dateStr).tz(TZ);
  const now = dayjs().tz(TZ);
  return target.diff(now, "hour") < hours;
}

/** Format a date for display in emails */
export function formatForDisplay(dateStr: string): string {
  return dayjs(dateStr).tz(TZ).format("dddd, MMMM D, YYYY [at] h:mm A");
}

/** Day name to dayjs day number */
export function dayNameToNumber(name: string): number {
  const days: Record<string, number> = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };
  return days[name.toLowerCase()] ?? 6;
}
