import { connection, NextResponse } from "next/server";
import { getAllowedEntityIds, isSetupCompleted } from "@/lib/config-repo";
import type { HassEntity, StatesPayload } from "@/lib/entities";
import { haFetch, isHaConfigured } from "@/lib/ha-server";

export async function GET() {
  await connection();

  if (!isSetupCompleted() || !isHaConfigured()) {
    return NextResponse.json<StatesPayload>({
      mode: "unconfigured",
      haOnline: false,
      states: {},
    });
  }

  try {
    const res = await haFetch("/api/states");
    if (!res.ok) throw new Error(`HA ${res.status}`);
    const all = (await res.json()) as HassEntity[];
    const wanted = new Set(getAllowedEntityIds());
    const states = Object.fromEntries(
      all.filter((s) => wanted.has(s.entity_id)).map((s) => [s.entity_id, s]),
    );
    return NextResponse.json<StatesPayload>({ mode: "live", haOnline: true, states });
  } catch {
    return NextResponse.json<StatesPayload>(
      { mode: "live", haOnline: false, states: {} },
      { status: 502 },
    );
  }
}
