import type { Metadata } from "next";
import { SetupWizardPage } from "@/components/pages/SetupWizardPage";

export const metadata: Metadata = {
  title: "Setup Awal · Le Rêve",
};

export default function SetupPage() {
  return <SetupWizardPage />;
}
