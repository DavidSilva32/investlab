import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { ScreenerDataSettings } from "@/app/(private)/settings/_components/screener-data-settings";
import { DataSourceBatch } from "@/app/(private)/settings/_components/data-source-batch";
import { MarketDataSettings } from "@/app/(private)/settings/_components/market-data-settings";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getAuthenticatedUser(await headers());
  if (!user) redirect("/entrar");
  if (user.role !== "ADMIN") redirect("/");
  return (
    <AppShell title="Fontes de dados">
      <div className="@container w-full min-w-0 space-y-5">
        <div className="flex flex-col justify-between gap-2 border-b pb-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              Balanços e cotações
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Veja quando os dados foram atualizados. Cada fonte tem sua própria
              rotina.
            </p>
          </div>
        </div>
        <DataSourceBatch />
        <div className="grid min-w-0 items-start gap-5 @min-[64rem]:grid-cols-2">
          <ScreenerDataSettings />
          <MarketDataSettings />
        </div>
      </div>
    </AppShell>
  );
}
