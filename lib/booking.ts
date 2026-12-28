import { BOOKING_URL_MAX_LENGTH } from "./limits";

// A test area's booking link (no server imports: safe in forms). Null means none.
export function bookingUrlProblem(url: string | null): string | null {
  if (url === null) return null;
  if (url.length > BOOKING_URL_MAX_LENGTH) return `The link can be at most ${BOOKING_URL_MAX_LENGTH} characters.`;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "Enter a full web address, starting with https://";
  }
  if (parsed.protocol !== "https:" || /\s/.test(url)) return "Enter a full web address, starting with https://";
  return null;
}
