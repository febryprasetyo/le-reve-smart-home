import { Suspense } from "react";
import type { Metadata } from "next";
import { CctvPage } from "@/components/pages/CctvPage";

export const metadata: Metadata = { title: "CCTV · Le Rêve" };

export default function Page() {
  // CctvPage membaca ?tab= (useSearchParams), jadi butuh batas Suspense.
  return (
    <Suspense fallback={<p className="py-14 text-center text-sm text-ink-muted">Memuat kamera…</p>}>
      <CctvPage />
    </Suspense>
  );
}
