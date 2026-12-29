// Candidate access ends at the end of the chosen day, UK time (CITB is a UK test).

export const ACCESS_TIME_ZONE = "Europe/London";
// Length choices, all counted from today: days, or months (2.5 years = 30 months).
export const ACCESS_PRESETS = [
  { value: "30", label: "30 days", days: 30 },
  { value: "60", label: "60 days", days: 60 },
  { value: "90", label: "90 days", days: 90 },
  { value: "30m", label: "2.5 years", months: 30 },
] as const;
export const DEFAULT_ACCESS_PRESET = "30";
// Change access length only: keep the current end date (e.g. to change just whether it is shown).
export const KEEP_ACCESS = "keep";
// Choose a date can end access at most this many years from today (a guard against typos, not a limit on access).
export const MAX_ACCESS_YEARS = 5;
// Old accounts may have no end date (access never ends); new ones always get one.
export const NO_END_LABEL = "No end date";
// Staff see "Expires soon" (and can filter) this many days before access ends.
export const EXPIRES_SOON_DAYS = 30;
// The candidate-side choice of whether the end date (and its warnings) is shown; Do not show by default.
export const SHOW_ACCESS_END_FIELD = "showAccessEnd";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Turns a YYYY-MM-DD parameter into the last millisecond of that day in UK time.
export function accessEndSql(param: string) {
  return `(((${param}::date + 1)::timestamp at time zone '${ACCESS_TIME_ZONE}') - interval '1 millisecond')`;
}

// The UK day of a moment, as YYYY-MM-DD.
function ukDay(value: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ACCESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

export function todayInUk(): string {
  return ukDay(new Date());
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// The same day `months` later (the month's last day when it has no such day, e.g. 31 Aug + 6 months = 28 Feb).
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1 + months, day));
  if (value.getUTCDate() !== day) value.setUTCDate(0);
  return value.toISOString().slice(0, 10);
}

export function addYears(date: string, years: number): string {
  return addMonths(date, years * 12);
}

type Preset = (typeof ACCESS_PRESETS)[number];

// The day a length choice ends on, counted from `from` (today).
export function presetEnd(preset: Preset, from: string): string {
  return "days" in preset ? addDays(from, preset.days) : addMonths(from, preset.months);
}

export function customDateBounds() {
  const today = todayInUk();
  return { min: addDays(today, 1), max: addYears(today, MAX_ACCESS_YEARS) };
}

// The new end day from the form: null = keep the current one (Change access length only). Length choices count from
// today and never end earlier than `currentEnd` (the current UK end day); Choose a date may, on purpose.
export function resolveAccessEndDate(
  formData: FormData,
  currentEnd: string | null = null,
  allowKeep = false
): { date: string | null } | { error: string } {
  const length = String(formData.get("accessLength") ?? "");
  const today = todayInUk();
  const { min, max } = customDateBounds();
  if (allowKeep && length === KEEP_ACCESS) return { date: null };

  const preset = ACCESS_PRESETS.find((choice) => choice.value === length);
  if (preset) {
    const date = presetEnd(preset, today);
    if (currentEnd && date < currentEnd) {
      return {
        error: `${preset.label} from today ends on ${formatUkDate(dateOnly(date))}, earlier than the current end date (${formatUkDate(dateOnly(currentEnd))}). To shorten access on purpose, choose a date.`,
      };
    }
    return { date };
  }

  if (length !== "custom") {
    return { error: "Choose how long access should last." };
  }

  const date = String(formData.get("accessDate") ?? "");
  if (!DATE_PATTERN.test(date) || addDays(date, 0) !== date) {
    return { error: "Choose a valid end date." };
  }
  if (date < min) {
    return { error: "The end date must be after today." };
  }
  if (date > max) {
    return { error: `The end date can be at most ${MAX_ACCESS_YEARS} years from today.` };
  }
  return { date };
}

// "yes" or "no" from the form's radio buttons.
export function resolveShowAccessEnd(formData: FormData): { show: boolean } | { error: string } {
  const value = String(formData.get(SHOW_ACCESS_END_FIELD) ?? "");
  if (value === "yes" || value === "no") return { show: value === "yes" };
  return { error: "Choose whether the candidate sees their end date." };
}

// The UK day access ends on (YYYY-MM-DD), if it has one and it hasn't passed.
export function currentEndDay(expiresAt: string | Date | null): string | null {
  if (!expiresAt) return null;
  const end = ukDay(expiresAt);
  return end >= todayInUk() ? end : null;
}

// Staff pages and the log: the end date, or "No end date" for old accounts without one.
export function accessEndLabel(value: string | Date | null): string {
  return value ? formatUkDate(value) : NO_END_LABEL;
}

// A YYYY-MM-DD day as a Date at midday UTC, so formatting in UK time shows that same day.
export function dateOnly(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

// "5 Oct 2026" (short, admin pages) or "5 October 2026" (long, candidate pages).
export function formatUkDate(value: string | Date, month: "short" | "long" = "short"): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month,
    year: "numeric",
    timeZone: ACCESS_TIME_ZONE,
  });
}

// "8 Oct 2026, 15:34", UK time: dates with a time on admin pages.
export function formatUkDateTime(value: string | Date): string {
  return new Date(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: ACCESS_TIME_ZONE,
  });
}

// "14:05", UK time.
export function formatUkTime(value: string | Date): string {
  return new Date(value).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: ACCESS_TIME_ZONE });
}

// Whether access has already ended (no end date: never).
export function accessEnded(expiresAt: string | Date | null): boolean {
  return expiresAt !== null && new Date(expiresAt).getTime() <= Date.now();
}

// Access is still on but ends within EXPIRES_SOON_DAYS UK days.
export function expiresSoon(expiresAt: string | Date | null): boolean {
  return expiresAt !== null && !accessEnded(expiresAt) && daysLeftUk(expiresAt) < EXPIRES_SOON_DAYS;
}

// Whole days left before access ends, counted in UK days (0 on the last day).
export function daysLeftUk(expiresAt: string | Date): number {
  const diff = Date.parse(`${ukDay(expiresAt)}T00:00:00Z`) - Date.parse(`${todayInUk()}T00:00:00Z`);
  return Math.round(diff / 86_400_000);
}
