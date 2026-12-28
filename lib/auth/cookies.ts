import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME } from "./constants";
import { sessionCookieOptions } from "./cookie-options";
import { signToken, type SessionClaims } from "./jwt";
import { DEVICE_COOKIE_MAX_AGE, DEVICE_COOKIE_NAME, deviceIdFrom } from "./device";

// Server Actions / Route Handlers only — not proxy.ts, which uses
// NextRequest/NextResponse cookies instead.

export async function setSessionCookie(claims: SessionClaims) {
  const { token, maxAge } = await signToken(claims);
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, sessionCookieOptions(maxAge));
}

export async function clearAuthCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE_NAME);
}

// This browser's device id, kept (and renewed) for a year from each sign-in.
export async function keepDeviceId(): Promise<string> {
  const cookieStore = await cookies();
  const id = deviceIdFrom(cookieStore.get(DEVICE_COOKIE_NAME)?.value);
  cookieStore.set(DEVICE_COOKIE_NAME, id, sessionCookieOptions(DEVICE_COOKIE_MAX_AGE));
  return id;
}
