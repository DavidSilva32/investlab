import Link from "next/link";
import { ExternalLink, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function AppHelpContent({ supportUrl }: { supportUrl: string | null }) {
  return (
    <Card className="mx-auto w-full max-w-xl">
      <CardHeader>
        <CardTitle>Ajuda e feedback</CardTitle>
        <CardDescription>
          Fale com a equipe do InvestLab para tirar uma dúvida, contar como foi
          sua experiência, sugerir uma melhoria ou relatar um erro.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm leading-6 text-muted-foreground">
        {supportUrl ? (
          <Button
            asChild
            className="h-auto min-h-11 w-full px-4 whitespace-normal sm:w-auto"
          >
            <a href={supportUrl} target="_blank" rel="noopener noreferrer">
              <span
                aria-hidden="true"
                className="relative inline-flex size-5 shrink-0 items-center justify-center"
              >
                <MessageCircle className="absolute inset-0 size-5" />
                <Phone className="size-2.5" />
              </span>
              Falar no WhatsApp
              <ExternalLink aria-hidden="true" className="size-4" />
            </a>
          </Button>
        ) : (
          <p role="status">O WhatsApp de ajuda está indisponível no momento.</p>
        )}
        <p>Não envie senhas, tokens, extratos ou outros dados financeiros.</p>
        <Link
          href="/privacidade-conta"
          className="font-medium text-primary underline underline-offset-4"
        >
          Solicitações sobre privacidade e dados
        </Link>
      </CardContent>
    </Card>
  );
}
