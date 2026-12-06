"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import {
  getLearningClassHref,
  resolveLearningClassId,
} from "@/lib/asset-class-learning";
import { strategyAssetClassById } from "@/lib/strategy-allocation";

type CourseCheckpoint = {
  courseId: string;
  hasCurrentVersionProgress: boolean;
  currentVersionPassed: boolean;
  updatedAt: string;
};

export function LearningContinueCourse() {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<CourseCheckpoint[] | "error" | null>(
    null,
  );
  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ courses: CourseCheckpoint[] }>("/api/learning/progress", {
      signal: controller.signal,
    }).then(
      (value) => {
        if (!controller.signal.aborted) setResult(value.courses);
      },
      () => {
        if (!controller.signal.aborted) setResult("error");
      },
    );
    return () => controller.abort();
  }, [request]);

  if (result === null) return null;
  if (result === "error") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
        <span>Não foi possível consultar seu progresso.</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setResult(null);
            setRequest((current) => current + 1);
          }}
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  const current = result.filter((course) => course.hasCurrentVersionProgress);
  const inProgress = current
    .filter((course) => !course.currentVersionPassed)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const next = resolveLearningClassId(inProgress[0]?.courseId);
  if (next) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm">
        <span>Em andamento: {strategyAssetClassById[next].label}</span>
        <Button asChild size="sm">
          <Link href={getLearningClassHref(next)}>Continuar curso</Link>
        </Button>
      </div>
    );
  }

  const completed = current.some((course) => course.currentVersionPassed);
  return (
    <p className="text-sm text-muted-foreground">
      {completed
        ? "Você concluiu os cursos que iniciou."
        : "Você ainda não iniciou um curso nesta versão."}
    </p>
  );
}
