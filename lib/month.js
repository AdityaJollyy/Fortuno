// The app's month boundaries, fixed to IST.
//
// Vercel functions run in UTC, and TZ is a reserved variable on the underlying
// Lambda runtime, so it cannot be overridden from the project's environment
// settings. Building the window by hand is therefore the only reliable way to
// make "this month" mean what a user in India means by it.
//
// India has a single fixed offset of UTC+5:30 and has never observed daylight
// saving, so a constant offset is correct here. It would not be for a timezone
// with DST — that would need Intl.DateTimeFormat with a timeZone option.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// Returns the half-open window [startOfMonth, startOfNextMonth) as real UTC
// instants, so Prisma can compare them against `date` directly.
export function currentMonthWindow(now = new Date()) {
  // Shift into IST, then read the calendar fields off the shifted value.
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth();

  return {
    startOfMonth: new Date(Date.UTC(year, month, 1) - IST_OFFSET_MS),
    startOfNextMonth: new Date(Date.UTC(year, month + 1, 1) - IST_OFFSET_MS),
  };
}
