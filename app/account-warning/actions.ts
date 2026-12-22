"use server";

import { redirect } from "next/navigation";
import { pool } from "@/lib/db/pool";
import { SESSION_ENDED_LOGIN } from "@/lib/auth/constants";
import { getSignedInAccount } from "@/lib/auth/guard";

// "I understand" on the sharing warning: noted on the account (not logged), then on to Home.
export async function acknowledgeWarning() {
  const live = await getSignedInAccount();
  if (!live) redirect(SESSION_ENDED_LOGIN);
  if (live.account.role !== "candidate") redirect("/admin");
  await pool.query(`update users set warning_acknowledged_at = now() where id = $1 and role = 'candidate' and warned_at is not null`, [live.session.sub]);
  redirect("/dashboard");
}
