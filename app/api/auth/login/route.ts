import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { pool } from "@/lib/db/pool";
import type { UserRole } from "@/lib/auth/jwt";
import { keepDeviceId, setSessionCookie } from "@/lib/auth/cookies";
import { deviceLabel } from "@/lib/auth/device";
import { isJsonRequest } from "@/lib/auth/constants";
import { SITE_WIDE_MESSAGE, loginPause, pausedMessage, shouldRecordLogin, siteWidePause } from "@/lib/auth/rate-limit";
import { MAX_LOGIN_BODY_BYTES, readSmallJson } from "@/lib/auth/request";
import { MAX_EMAIL_LENGTH } from "@/lib/users/credentials";
import { ipFromHeaders, logAuthEvent } from "@/lib/audit/log";
import { OFFICE_ONLY_MESSAGE, isOutsideOffice } from "@/lib/auth/office-network";

// Valid credentials always log in, even if blocked/expired — requireRole then sends that candidate
// to /access-expired.

// Checked against when the email has no account, so both kinds of failure take as long.
const NO_ACCOUNT_HASH = "$2a$12$/SpzJMQCGqFqcSkzdEJ6POalyGLSDAH64p8sxT1sG9TBhCENLPIU6";
// Anything longer fails without being checked (new passwords are 64 characters at most).
const MAX_LOGIN_PASSWORD_LENGTH = 1024;

export async function POST(request: NextRequest) {
  if (!isJsonRequest(request.headers)) {
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 415 });
  }
  const read = await readSmallJson(request, MAX_LOGIN_BODY_BYTES);
  if (!read.ok && read.tooLarge) {
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 413 });
  }
  const body = read.ok && typeof read.value === "object" ? (read.value as { email?: unknown; password?: unknown } | null) : null;
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email and password are required." },
      { status: 400 }
    );
  }

  const ipAddress = ipFromHeaders(request.headers);

  // Under a flood from many addresses: everyone waits, nothing is checked or recorded (keeps the server and log small).
  if ((await siteWidePause(pool)) > 0) {
    return NextResponse.json({ error: SITE_WIDE_MESSAGE }, { status: 429 });
  }

  // Paused: refused before the password is checked, and not logged again (keeps the log bounded).
  const pausedSeconds = await loginPause(pool, email, ipAddress);
  if (pausedSeconds > 0) {
    return NextResponse.json({ error: pausedMessage(pausedSeconds) }, { status: 429 });
  }

  const invalidCredentials = async (user?: { id: string; role: UserRole }) => {
    const who = { id: user?.id ?? null, email, role: user?.role ?? null };
    await logAuthEvent(pool, "login_failed", who, ipAddress);
    // This failure reached a limit: note the pause once and say so now.
    const nowPaused = await loginPause(pool, email, ipAddress);
    if (nowPaused > 0) {
      await logAuthEvent(pool, "login_paused", who, ipAddress);
      return NextResponse.json({ error: pausedMessage(nowPaused) }, { status: 429 });
    }
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  };

  const { rows } = await pool.query<{ id: string; email: string; password_hash: string; role: UserRole; session_version: number; office_exempt: boolean }>(
    `select id, email, password_hash, role, session_version, office_exempt
     from users where email = $1`,
    [email]
  );
  const user = rows[0];

  // Same generic error, and the same time taken, whether the email doesn't exist or the password is
  // wrong, so a failed attempt doesn't reveal which emails are registered.
  if (email.length > MAX_EMAIL_LENGTH || password.length > MAX_LOGIN_PASSWORD_LENGTH) {
    return invalidCredentials(user ? { id: user.id, role: user.role } : undefined);
  }
  const passwordMatches = await bcrypt.compare(password, user?.password_hash ?? NO_ACCOUNT_HASH);
  if (!user) {
    return invalidCredentials();
  }
  if (!passwordMatches) {
    return invalidCredentials({ id: user.id, role: user.role });
  }

  // Said only after the right password, so it doesn't reveal which emails are Admins. Counts towards the pauses.
  if (await isOutsideOffice(user, ipAddress)) {
    await logAuthEvent(pool, "login_refused_network", { id: user.id, email: user.email, role: user.role }, ipAddress);
    return NextResponse.json({ error: OFFICE_ONLY_MESSAGE }, { status: 403 });
  }

  if (await shouldRecordLogin(pool, user.id)) {
    // Candidates' sign-ins also note the device, for the unusual sign-ins flag; staff are never checked.
    const device = user.role === "candidate" ? { id: await keepDeviceId(), label: deviceLabel(request.headers.get("user-agent")) } : null;
    await logAuthEvent(pool, "login_success", { id: user.id, email: user.email, role: user.role }, ipAddress, device);
  }

  await setSessionCookie({
    sub: user.id,
    email: user.email,
    role: user.role,
    ver: user.session_version,
    loginAt: Math.floor(Date.now() / 1000),
  });
  const redirectTo = user.role === "candidate" ? "/dashboard" : "/admin";
  return NextResponse.json({ role: user.role, redirectTo });
}
