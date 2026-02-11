/**
 * Interactive test: mirrors the real booking flow without actually booking.
 * 1. Search for tee times (unauthenticated)
 * 2. Navigate to the tee time page
 * 3. If redirected to /courses, log in via returnTo flow
 * 4. Pause on the tee time page so you can verify it worked
 *
 * Usage: npm run user-test
 */
import { getPage, loginForBooking, closeBrowser } from "./session.js";
import { searchTeeTimes, pickBestTeeTime } from "../api/tenfore-search.js";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";
import { nextDayOfWeek, dayNameToNumber } from "../utils/dates.js";

async function main() {
  logger.info("=== User test: search → navigate → login if needed ===");

  // 1. Search for tee times (unauthenticated API call)
  const targetDay = nextDayOfWeek(dayNameToNumber(config.PREFERRED_DAY));
  const date = targetDay.format("YYYY-MM-DD");

  logger.info({ date }, "Searching for tee times");
  const results = await searchTeeTimes({
    courseId: config.GOLF_COURSE_ID,
    date,
    timeStart: config.PREFERRED_TIME_START,
    timeEnd: config.PREFERRED_TIME_END,
    players: config.PREFERRED_PLAYERS,
    holes: config.PREFERRED_HOLES,
  });

  if (results.length === 0) {
    logger.warn("No tee times found — nothing to test with");
    await closeBrowser();
    return;
  }

  const best = pickBestTeeTime(results, config.PREFERRED_PLAYERS);
  if (!best) {
    logger.warn("No tee times with enough availability");
    await closeBrowser();
    return;
  }

  logger.info(
    { teeTimeId: best.teeTimeId, time: best.dateScheduled, price: best.priceBeforeTax },
    "Best tee time selected"
  );

  // 2. Navigate to tee time page
  let page = await getPage();
  const teeTimeUrl = `https://fox.tenfore.golf/tee-time/${best.teeTimeId}?players=${config.PREFERRED_PLAYERS}&backToSearch=true`;
  await page.goto(teeTimeUrl);
  await page.waitForLoadState("networkidle");

  logger.info({ url: page.url() }, "Navigated to tee time URL");

  // 3. If redirected to /courses, session is inactive — log in with returnTo
  if (!page.url().includes("/tee-time/")) {
    logger.warn({ redirectedTo: page.url() }, "Not on tee time page — logging in with returnTo");
    await page.close();
    page = await loginForBooking(best.teeTimeId, config.PREFERRED_PLAYERS);
    logger.info({ url: page.url() }, "Landed on page after login");
  } else {
    logger.info("Session is active — already on tee time page");
  }

  // 4. Pause so you can inspect the browser (does NOT proceed with booking)
  logger.info("Pausing 10s so you can inspect the browser...");
  await page.waitForTimeout(10_000);

  await closeBrowser();
  logger.info("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
