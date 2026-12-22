import type { Metadata } from "next";
import { CctvPage } from "@/components/pages/CctvPage";

export const metadata: Metadata = { title: "CCTV · Le Rêve" };

export default function Page() {
  return <CctvPage />;
}
