import { z } from "zod";
import { logger } from "../utils/logger.js";
import type { TeeTimeResult } from "../types.js";

const API_BASE = "https://swan.tenfore.golf/api";

const teeTimeSchema = z.object({
  golfCourseId: z.number(),
  golfCourseName: z.string(),
  golfCourseLogoUrl: z.string(),
  golfCourseVanityName: z.string(),
  subCourseId: z.number().nullable(),
  subCourseName: z.string().nullable(),
  subCourseAlias: z.string(),
  teeTimeId: z.number(),
  teeTimeTitle: z.string().nullable(),
  dateScheduled: z.string(),
  teeFeeId: z.number(),
  teeFeeTitle: z.string(),
  priceBeforeTax: z.number(),
  minPlayers: z.number(),
  maxPlayers: z.number(),
  bookedPlayers: z.number(),
});

const searchResponseSchema = z.array(teeTimeSchema);

export interface SearchParams {
  courseId: number;
  date: string; // YYYY-MM-DD
  timeStart: string; // HH:mm
  timeEnd: string; // HH:mm
  players: number;
  holes: number;
}

export async function searchTeeTimes(
  params: SearchParams
): Promise<TeeTimeResult[]> {
  const { courseId, date, timeStart, timeEnd, players, holes } = params;

  const dateFrom = `${date}T${timeStart}:00`;
  const dateTo = `${date}T${timeEnd}:00`;

  const url = new URL(`${API_BASE}/TeeTimes/Search`);
  url.searchParams.set("golfCourseIds", String(courseId));
  url.searchParams.set("dateFrom", dateFrom);
  url.searchParams.set("dateTo", dateTo);
  url.searchParams.set("players", String(players));
  url.searchParams.set("holes", String(holes));

  logger.info({ url: url.toString() }, "Searching tee times");

  const response = await fetch(url.toString());
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`TenFore API error ${response.status}: ${text}`);
  }

  const data = await response.json();
  const parsed = searchResponseSchema.parse(data);

  logger.info(
    { count: parsed.length, date, timeStart, timeEnd },
    "Found tee times"
  );

  return parsed;
}

/** Pick the best tee time: closest to 9 AM, with availability */
export function pickBestTeeTime(
  teeTimes: TeeTimeResult[],
  players: number
): TeeTimeResult | null {
  const available = teeTimes.filter(
    (t) => t.maxPlayers - t.bookedPlayers >= players
  );

  if (available.length === 0) return null;

  const TARGET_HOUR = 9; // 9 AM
  available.sort((a, b) => {
    const aHours = new Date(a.dateScheduled).getHours() + new Date(a.dateScheduled).getMinutes() / 60;
    const bHours = new Date(b.dateScheduled).getHours() + new Date(b.dateScheduled).getMinutes() / 60;
    return Math.abs(aHours - TARGET_HOUR) - Math.abs(bHours - TARGET_HOUR);
  });

  return available[0];
}

// Standalone execution for testing — no .env required
if (process.argv[1]?.endsWith("tenfore-search.ts")) {
  const { nextSaturday } = await import("../utils/dates.js");

  const dateArg = process.argv[2]; // optional: YYYY-MM-DD
  const date = dateArg ?? nextSaturday().format("YYYY-MM-DD");
  const players = 1;

  const results = await searchTeeTimes({
    courseId: 16503,
    date,
    timeStart: "08:00",
    timeEnd: "10:00",
    players,
    holes: 18,
  });

  console.log(`\nFound ${results.length} tee times for ${date}:`);
  for (const t of results) {
    const time = new Date(t.dateScheduled).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "America/New_York",
    });
    console.log(
      `  ${time} - $${t.priceBeforeTax} (${t.maxPlayers - t.bookedPlayers} spots)`
    );
  }

  const best = pickBestTeeTime(results, players);
  if (best) {
    console.log(
      `\nBest pick: ${new Date(best.dateScheduled).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} - $${best.priceBeforeTax}`
    );
  } else {
    console.log("\nNo available tee times in window.");
  }
}
