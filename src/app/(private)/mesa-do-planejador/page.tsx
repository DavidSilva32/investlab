import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { PlannerDesk } from "./planner-desk";

export const metadata: Metadata = {
  title: "Mesa do Planejador | InvestLab",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PlannerPage() {
  return (
    <AppShell title="Mesa do Planejador">
      <PlannerDesk />
    </AppShell>
  );
}
