import { connection, NextResponse } from "next/server";
import { clearAdminCookie } from "@/lib/settings-auth";

export async function POST() {
  await connection();
  const res = NextResponse.json({ ok: true });
  clearAdminCookie(res);
  return res;
}
