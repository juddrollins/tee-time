import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  // TenFore Course Config
  GOLF_COURSE_ID: z.coerce.number().default(16503),
  GOLF_COURSE_VANITY_NAME: z.string().default("fallsroad"),
  TEE_FEE_ID: z.coerce.number().default(2404),

  // Booking Preferences
  PREFERRED_DAY: z.string().default("saturday"),
  PREFERRED_TIME_START: z.string().default("08:00"),
  PREFERRED_TIME_END: z.string().default("10:00"),
  PREFERRED_PLAYERS: z.coerce.number().default(1),
  PREFERRED_HOLES: z.coerce.number().default(18),

  // TenFore Account (optional — only needed for email/password login)
  TENFORE_EMAIL: z.string().email().optional(),
  TENFORE_PASSWORD: z.string().min(1).optional(),

  // Email / SMTP
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().email(),
  SMTP_PASS: z.string().min(1),
  NOTIFICATION_EMAIL: z.string().email(),

  // Confirmation Server
  CONFIRM_SERVER_PORT: z.coerce.number().default(3847),
  CONFIRM_SERVER_URL: z.string().url().default("http://localhost:3847"),

  // Browser
  HEADLESS: z
    .string()
    .default("true")
    .transform((v) => v === "true"),
});

function loadConfig() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error("Invalid environment configuration:");
    for (const issue of result.error.issues) {
      console.error(`  ${issue.path.join(".")}: ${issue.message}`);
    }
    process.exit(1);
  }
  return result.data;
}

export const config = loadConfig();
export type Config = z.infer<typeof envSchema>;
