import type { CctvMode } from "./types";

export function resolveMode(o: {
  frigateConfigured: boolean;
  frigateReachable: boolean;
  haConfigured: boolean;
}): CctvMode {
  if (o.frigateConfigured && o.frigateReachable) return "frigate";
  return o.haConfigured ? "ha" : "demo";
}
