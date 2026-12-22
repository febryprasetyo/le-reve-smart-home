import { connection, NextResponse, type NextRequest } from "next/server";
import { isSetupCompleted } from "@/lib/config-repo";
import {
  getAdminCookieValue,
  isAdminAuthConfigured,
  verifyAdminToken,
} from "@/lib/settings-auth";

export async function GET(request: NextRequest) {
  await connection();
  const authConfigured = isAdminAuthConfigured();
  const unlocked = authConfigured && verifyAdminToken(getAdminCookieValue(request));
  let setupCompleted = false;
  try {
    setupCompleted = isSetupCompleted();
  } catch {
    setupCompleted = false;
  }

  return NextResponse.json(
    { unlocked, authConfigured, setupCompleted },
    { headers: { "Cache-Control": "no-store" } },
  );
}
