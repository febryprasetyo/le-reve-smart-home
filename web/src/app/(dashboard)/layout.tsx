import { Shell } from "@/components/Shell";
import { HassProvider } from "@/hooks/HassProvider";

/** Bingkai dashboard (data HA, sidebar, header). Halaman login berada di luar grup ini. */
export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <HassProvider>
      <Shell>{children}</Shell>
    </HassProvider>
  );
}
