import { AppShell } from "@/components/app-shell";
import { AchievementCollectionClient } from "@/components/achievements/achievement-collection-client";

export default function AchievementsPage() {
  return (
    <AppShell title="Conquistas">
      <AchievementCollectionClient />
    </AppShell>
  );
}
