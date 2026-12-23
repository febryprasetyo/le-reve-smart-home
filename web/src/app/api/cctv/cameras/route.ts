import { connection, NextResponse } from "next/server";
import { readCameraStates } from "@/lib/cctv/frigate-ws";
import { frigateFailure, registeredCameras } from "@/lib/cctv/upstream";

/** Keadaan saklar, gerakan, dan objek saat ini untuk tiap kamera terdaftar. */
export async function GET() {
  await connection();
  try {
    return NextResponse.json(await readCameraStates(registeredCameras()), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return frigateFailure(err);
  }
}
