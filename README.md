# Tee Time Auto-Booker

Automatically books a weekly Saturday tee time at Falls Road Golf Course (TenFore Golf platform). Searches for available slots in your preferred time window, books the best one, and emails you to confirm or decline. Unconfirmed bookings are auto-cancelled 24 hours before the tee time.

## How It Works

1. **Saturday at midnight** — tee times release for the following Saturday. The app immediately searches and books the slot closest to 9 AM in your preferred window.
2. **Every 30 minutes** — polls for newly available slots (cancellations). Stops polling once a booking is acquired.
3. **Email notification** — sends you an email with Confirm/Decline links after booking.
4. **Auto-cancel** — if you don't confirm within 24 hours of the tee time, it's automatically cancelled.

## Architecture

- **Search**: Direct HTTP against TenFore's public search API (no auth needed)
- **Book/Cancel**: Playwright browser automation (TenFore's booking API isn't publicly documented)
- **State**: JSON file persistence in `data/bookings.json`
- **Notifications**: Nodemailer (Gmail App Password recommended)
- **Confirmation**: Tiny Express server handles confirm/decline link clicks

## Prerequisites

1. Create a TenFore account at [fox.tenfore.golf/auth/signup](https://fox.tenfore.golf/auth/signup)
2. Set up a [Gmail App Password](https://support.google.com/accounts/answer/185833) (or other SMTP credentials)
3. Node.js 20+

## Setup

```bash
npm install
npx playwright install chromium
cp .env.example .env
# Fill in your credentials in .env
```

## Usage

**Search only** (no account needed):

```bash
npm run search                              # next Saturday, 8-10 AM
npx tsx src/api/tenfore-search.ts 2026-03-07 # specific date
```

**Manual booking**:

```bash
npm run book-now
```

**Run the scheduler** (full automation):

```bash
npm start
```

**Test login** (opens visible browser):

```bash
npm run login-test
```

## Configuration

See [`.env.example`](.env.example) for all options. Key settings:

| Variable | Description | Default |
|----------|-------------|---------|
| `PREFERRED_TIME_START` | Start of preferred window | `08:00` |
| `PREFERRED_TIME_END` | End of preferred window | `10:00` |
| `PREFERRED_PLAYERS` | Number of players | `1` |
| `PREFERRED_HOLES` | 9 or 18 | `18` |
| `CONFIRM_SERVER_PORT` | Port for confirm/decline links | `3847` |

## Refining Playwright Selectors

The booking and cancellation flows use generic selectors. To capture exact selectors for your setup:

```bash
npx playwright codegen fox.tenfore.golf
```

Then update `src/browser/book.ts` and `src/browser/cancel.ts` with the recorded selectors.
