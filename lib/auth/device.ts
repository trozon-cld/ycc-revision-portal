import { isUuid } from "@/lib/ids";

// A random id each browser keeps, so a candidate's sign-ins can be counted by device (unusual sign-ins).
export const DEVICE_COOKIE_NAME = "ycc_device";
export const DEVICE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

// The browser's own id, or a new one when it has none (or it was tampered with).
export function deviceIdFrom(cookieValue: string | undefined): string {
  return isUuid(cookieValue) ? cookieValue.toLowerCase() : crypto.randomUUID();
}

// "Chrome on Android", read from the browser's user agent; only a label for staff, never used to decide anything.
export function deviceLabel(userAgent: string | null): string {
  const agent = userAgent ?? "";
  const browser =
    /Edg(e|A|iOS)?\//.test(agent) ? "Edge"
    : /SamsungBrowser\//.test(agent) ? "Samsung Internet"
    : /OPR\/|Opera/.test(agent) ? "Opera"
    : /Firefox\/|FxiOS\//.test(agent) ? "Firefox"
    : /Chrome\/|CriOS\//.test(agent) ? "Chrome"
    : /Safari\//.test(agent) ? "Safari"
    : "A browser";
  const system =
    /iPhone|iPod/.test(agent) ? "iPhone"
    : /iPad/.test(agent) ? "iPad"
    : /Android/.test(agent) ? "Android"
    : /Windows/.test(agent) ? "Windows"
    : /CrOS/.test(agent) ? "Chromebook"
    : /Macintosh|Mac OS X/.test(agent) ? "Mac"
    : /Linux/.test(agent) ? "Linux"
    : "an unknown device";
  return `${browser} on ${system}`;
}
