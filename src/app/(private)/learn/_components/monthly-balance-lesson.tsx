"use client";

import { useRef } from "react";
import { ArrowRight, CirclePlay } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AssetClassLearningVideo } from "./asset-class-learning-video";
import { MonthlyBalancePractice } from "./monthly-balance-practice";

const summary = [
  "Ana recebeu R$ 2.500 e gastou R$ 1.400. Sobraram R$ 1.100 nos registros.",
  "Dinheiro que ainda não entrou e contas ainda não pagas ficam na previsão.",
  "O que sobrou nos registros não é necessariamente o saldo do banco.",
] as const;

export function MonthlyBalanceLesson() {
  const exercise = useRef<HTMLDivElement>(null);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-fit max-w-full whitespace-normal text-left"
        >
          <CirclePlay aria-hidden="true" className="size-4 shrink-0" />
          Praticar: quanto sobrou?
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Quanto sobrou no mês?</DialogTitle>
          <DialogDescription>
            Um exemplo fictício, sem mexer na sua conta.
          </DialogDescription>
        </DialogHeader>
        <AssetClassLearningVideo
          label="Quanto sobrou no mês"
          src="/videos/quanto-sobrou.mp4"
          poster="/videos/quanto-sobrou.webp"
          captions="/videos/quanto-sobrou.pt-BR.vtt"
          summary={summary}
          onGoToExercise={() => exercise.current?.focus()}
        />
        <div ref={exercise} tabIndex={-1} className="scroll-mt-3">
          <MonthlyBalancePractice />
        </div>
        <Button asChild className="w-fit min-h-11">
          <Link href="/financas">
            Abrir Finanças
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
