export const chip = (active: boolean) =>
  `min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition ${
    active ? "bg-amber-500 text-white" : "bg-track text-ink-soft hover:bg-track-strong hover:text-ink"
  }`;

export const action =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-track text-ink transition hover:bg-track-strong";

export const select = "min-h-11 rounded-full border border-stone-900/25 bg-chip px-4 text-sm font-medium text-ink";
