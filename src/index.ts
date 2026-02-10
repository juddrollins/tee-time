import { config } from "./config.js";
import { logger } from "./utils/logger.js";
import { startConfirmationServer } from "./confirmation/server.js";
import { scheduleJobs, runBookingJob } from "./scheduler/jobs.js";
import { closeBrowser } from "./browser/session.js";

async function main(): Promise<void> {
  logger.info("Tee Time Auto-Booker starting up");
  logger.info(
    {
      course: config.GOLF_COURSE_VANITY_NAME,
      day: config.PREFERRED_DAY,
      window: `${config.PREFERRED_TIME_START}-${config.PREFERRED_TIME_END}`,
      players: config.PREFERRED_PLAYERS,
      holes: config.PREFERRED_HOLES,
    },
    "Configuration"
  );

  // Handle --book-now flag for manual trigger
  const bookNowArg = process.argv.find((a) => a.startsWith("--book-now"));
  if (bookNowArg) {
    logger.info("Manual booking triggered via --book-now");
    await runBookingJob();
    await closeBrowser();
    return;
  }

  // Start confirmation server
  startConfirmationServer();

  // Schedule cron jobs
  scheduleJobs();

  // Graceful shutdown
  const shutdown = async () => {
    logger.info("Shutting down...");
    await closeBrowser();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  logger.info("Tee Time Auto-Booker running. Press Ctrl+C to stop.");
}

main().catch((err) => {
  logger.error({ err }, "Fatal error");
  process.exit(1);
});
