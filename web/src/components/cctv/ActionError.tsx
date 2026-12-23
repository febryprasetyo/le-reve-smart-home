import Link from "next/link";

export type Failure = { text: string; locked: boolean };

/** Pesan kegagalan dari respons API; 403 berarti Pengaturan masih terkunci. */
export async function readFailure(res: Response, fallback: string): Promise<Failure> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return { text: body?.error ?? `${fallback} (${res.status})`, locked: res.status === 403 };
}

export const OFFLINE: Failure = { text: "Tidak dapat terhubung ke server", locked: false };

export function ActionError({ error }: { error: Failure | null }) {
  if (!error) return null;
  return (
    <div role="alert">
      <p className="text-sm font-medium text-red-700 dark:text-red-400">{error.text}</p>
      {error.locked && (
        <Link
          href="/pengaturan"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-amber-700 underline underline-offset-2"
        >
          Buka kunci di Pengaturan
        </Link>
      )}
    </div>
  );
}
