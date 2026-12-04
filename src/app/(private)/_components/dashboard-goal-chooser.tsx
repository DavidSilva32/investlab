"use client";

import { ArrowRight, ChartPie, Wallet } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { newFinancialEntryHref } from "@/lib/financial-entry-navigation";

export function DashboardGoalChooser() {
  const [collapsed, setCollapsed] = useState(false);
  const moveFocus = useRef(false);
  const skipButton = useRef<HTMLButtonElement>(null);
  const showButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    const target = collapsed ? showButton.current : skipButton.current;
    target?.focus();
    moveFocus.current = false;
  }, [collapsed]);

  function toggle() {
    moveFocus.current = true;
    setCollapsed((current) => !current);
  }

  if (collapsed) {
    return (
      <Button
        ref={showButton}
        type="button"
        variant="ghost"
        className="min-h-11"
        onClick={toggle}
      >
        Ver opções para começar
      </Button>
    );
  }

  return (
    <section aria-labelledby="dashboard-goal-chooser-title">
      <Card className="border-primary/20">
        <CardContent className="grid gap-3 p-4 sm:p-5">
          <h2
            id="dashboard-goal-chooser-title"
            className="text-lg font-semibold"
          >
            O que você quer fazer primeiro?
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <Link
              href={newFinancialEntryHref}
              className="group flex min-h-14 items-center gap-3 rounded-xl border bg-card p-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary hover:bg-muted"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Wallet aria-hidden="true" className="size-5" />
              </span>
              <span className="flex-1">Organizar meu mês</span>
              <ArrowRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </Link>
            <Link
              href="/carteira"
              className="group flex min-h-14 items-center gap-3 rounded-xl border bg-card p-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary hover:bg-muted"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <ChartPie aria-hidden="true" className="size-5" />
              </span>
              <span className="flex-1">Acompanhar meus investimentos</span>
              <ArrowRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </Link>
          </div>
          <Button
            ref={skipButton}
            type="button"
            variant="ghost"
            className="min-h-11 justify-self-start px-0 text-muted-foreground"
            onClick={toggle}
          >
            Pular por agora
          </Button>
        </CardContent>
      </Card>
    </section>
  );
}
