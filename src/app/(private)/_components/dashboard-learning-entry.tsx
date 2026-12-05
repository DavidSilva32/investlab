import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DashboardLearningEntry() {
  return (
    <section
      aria-labelledby="dashboard-learning-title"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 sm:px-4"
    >
      <h2
        id="dashboard-learning-title"
        className="flex items-center gap-2 text-sm font-medium"
      >
        <BookOpen aria-hidden="true" className="size-4 text-primary" />
        Aprender
      </h2>
      <Button asChild variant="ghost" className="min-h-10">
        <Link href="/aprender">
          Ver cursos
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </Button>
    </section>
  );
}
