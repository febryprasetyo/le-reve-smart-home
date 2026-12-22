import { connection, NextResponse, type NextRequest } from "next/server";
import { isLocalRequest } from "@/lib/auth";
import { isSetupCompleted } from "@/lib/config-repo";
import {
  getAdminCookieValue,
  isAdminAuthConfigured,
  isEnvPasswordOverride,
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
    {
      unlocked,
      authConfigured,
      needsPasswordSetup: !authConfigured,
      envPasswordOverride: isEnvPasswordOverride(),
      isLocal: isLocalRequest(request.headers),
      setupCompleted,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
