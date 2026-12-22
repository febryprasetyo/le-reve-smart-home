import type { CctvMode } from "./types";

export function resolveMode(o: {
  frigateConfigured: boolean;
  frigateReachable: boolean;
  haConfigured: boolean;
}): CctvMode {
  if (o.frigateConfigured && o.frigateReachable) return "frigate";
  return o.haConfigured ? "ha" : "demo";
}

type Held<S> = { status: S | null; misses: number };

/** Satu polling non-frigate diabaikan; mode baru dipakai setelah dua kali berturut-turut. */
export function holdFrigate<S extends { mode: CctvMode }>(held: Held<S>, incoming: S): Held<S> {
  if (held.status?.mode === "frigate" && incoming.mode !== "frigate" && held.misses === 0) {
    return { status: held.status, misses: 1 };
  }
  return { status: incoming, misses: 0 };
}
