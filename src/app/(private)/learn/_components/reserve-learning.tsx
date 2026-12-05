"use client";

import { useRef, useState } from "react";
import { CirclePlay } from "lucide-react";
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
import { ReservePractice } from "./reserve-practice";

const summary = [
  "Joana soma aluguel, mercado e contas básicas: R$ 1.250 para um mês nesse exemplo.",
  "O passeio pode esperar; as despesas que você precisa manter nem sempre são iguais às da Joana.",
  "Uma reserva precisa estar disponível quando surgir um imprevisto.",
];

export function ReserveLearning() {
  const [videoOpen, setVideoOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const toPractice = useRef(false);
  const practiceButton = useRef<HTMLButtonElement>(null);

  function openPractice() {
    toPractice.current = true;
    setPracticeOpen(true);
    setVideoOpen(false);
  }

  return (
    <>
      <Dialog open={videoOpen} onOpenChange={setVideoOpen}>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" className="min-h-11 w-fit">
            <CirclePlay aria-hidden="true" className="size-4" />
            Ver vídeo de reserva
          </Button>
        </DialogTrigger>
        <DialogContent
          className="max-h-[88dvh] overflow-y-auto sm:max-w-3xl"
          onCloseAutoFocus={(event) => {
            if (!toPractice.current) return;
            toPractice.current = false;
            event.preventDefault();
            // The practice button stays mounted beside the dialog.
            practiceButton.current!.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Reserva de emergência</DialogTitle>
            <DialogDescription>
              Separe as contas que não podem esperar.
            </DialogDescription>
          </DialogHeader>
          <AssetClassLearningVideo
            label="Reserva de emergência"
            src="/videos/reserva-emergencia.mp4"
            poster="/videos/reserva-emergencia.webp"
            captions="/videos/reserva-emergencia.pt-BR.vtt"
            summary={summary}
            onGoToExercise={openPractice}
          />
        </DialogContent>
      </Dialog>
      <ReservePractice
        open={practiceOpen}
        onOpenChange={setPracticeOpen}
        triggerRef={practiceButton}
      />
    </>
  );
}
