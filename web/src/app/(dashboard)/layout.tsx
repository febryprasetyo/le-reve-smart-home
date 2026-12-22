import { SetupGuard } from "@/components/SetupGuard";
import { Shell } from "@/components/Shell";
import { ConfigProvider } from "@/hooks/ConfigProvider";
import { HassProvider } from "@/hooks/HassProvider";

/** Bingkai dashboard (config, setup guard, data HA, sidebar, header). Halaman login & setup berada di luar grup ini. */
export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <ConfigProvider>
      <SetupGuard>
        <HassProvider>
          <Shell>{children}</Shell>
        </HassProvider>
      </SetupGuard>
    </ConfigProvider>
  );
}
