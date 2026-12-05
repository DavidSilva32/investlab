import { createHash } from "node:crypto";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { AppShell } from "@/components/app-shell";
import { AnalysesTabs } from "@/app/(private)/analyses/_components/analyses-tabs";

export default async function AnalysesPage({
  searchParams,
}: {
  searchParams: Promise<{ ticker?: string }>;
}) {
  const [{ ticker }, user] = await Promise.all([
    searchParams,
    getAuthenticatedUser(),
  ]);
  const recentTickerScope = user
    ? createHash("sha256").update(user.id).digest("hex")
    : undefined;
  return (
    <AppShell title="Análises">
      <AnalysesTabs
        key={recentTickerScope}
        recentTickerScope={recentTickerScope}
        initialTicker={
          ticker?.match(/^[A-Za-z]{4}[0-9]{1,2}$/)
            ? ticker.toUpperCase()
            : undefined
        }
      />
    </AppShell>
  );
}
