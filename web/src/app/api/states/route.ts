import { connection, NextResponse } from "next/server";
import { allEntityIds, type HassEntity, type StatesPayload } from "@/lib/entities";
import { haConfigured, haFetch } from "@/lib/ha-server";
import { mockStates } from "@/lib/mock";

export async function GET() {
  await connection();

  if (!haConfigured) {
    return NextResponse.json<StatesPayload>({ mode: "demo", haOnline: false, states: mockStates() });
  }

  try {
    const res = await haFetch("/api/states");
    if (!res.ok) throw new Error(`HA ${res.status}`);
    const all = (await res.json()) as HassEntity[];
    const wanted = new Set(allEntityIds());
    const states = Object.fromEntries(all.filter((s) => wanted.has(s.entity_id)).map((s) => [s.entity_id, s]));
    return NextResponse.json<StatesPayload>({ mode: "live", haOnline: true, states });
  } catch {
    return NextResponse.json<StatesPayload>({ mode: "live", haOnline: false, states: {} }, { status: 502 });
  }
}
