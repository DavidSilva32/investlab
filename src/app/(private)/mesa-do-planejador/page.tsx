import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { PlannerDesk } from "./planner-desk";

export const metadata: Metadata = {
  title: "Área do Planejador | InvestLab",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PlannerPage() {
  return (
    <AppShell title="Área do Planejador">
      <PlannerDesk />
    </AppShell>
  );
}
