import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { PortfolioView } from "./portfolio-navigation";

const detailHeaders = {
  positions: {
    title: "Posições na carteira",
    description: "Valores, instituições e vencimentos registrados",
    className: "gap-3 border-b bg-muted/20 px-4 py-3 sm:px-5",
  },
  movements: {
    title: "Movimentações",
    description: "Histórico registrado da carteira",
    className: "border-b bg-muted/10 px-5 py-4 sm:px-6",
  },
};

export function PortfolioDataSkeleton({
  view,
}: {
  view: Exclude<PortfolioView, "proventos">;
}) {
  const header = view === "overview" ? null : detailHeaders[view];
  return (
    <section
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="min-w-0 space-y-5"
    >
      <p className="sr-only">Carregando carteira</p>
      {header ? (
        <Card className="min-w-0 overflow-hidden">
          <CardHeader className={header.className}>
            <CardTitle className="text-base">{header.title}</CardTitle>
            <CardDescription>{header.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:p-5" aria-hidden="true">
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border p-3 md:grid-cols-4"
              >
                <Skeleton className="h-4 w-32 max-w-full" />
                <Skeleton className="hidden h-4 w-24 max-w-full md:block" />
                <Skeleton className="hidden h-4 w-20 max-w-full md:block" />
                <Skeleton className="h-4 w-16 max-w-full justify-self-end" />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="grid gap-4 p-4 sm:gap-5 sm:p-6 lg:grid-cols-2 lg:divide-x lg:gap-0">
              <div className="min-w-0 lg:pr-6">
                <p className="text-sm font-medium text-muted-foreground">
                  Valor conhecido da carteira
                </p>
                <Skeleton
                  aria-hidden="true"
                  className="mt-1 h-8 w-40 max-w-full sm:h-9 lg:h-10"
                />
              </div>
              <div className="border-t pt-4 lg:border-t-0 lg:pt-0 lg:pl-6">
                <p className="text-sm font-medium text-muted-foreground">
                  Posições com valor
                </p>
                <Skeleton
                  aria-hidden="true"
                  className="mt-1 h-7 w-28 max-w-full sm:h-8"
                />
              </div>
            </CardContent>
          </Card>
          <div aria-hidden="true" className="grid gap-5 lg:grid-cols-2">
            {["instituição", "classe"].map((group) => (
              <Card key={group} className="p-4 sm:p-6">
                <Skeleton className="h-5 w-44 max-w-full" />
                <Skeleton className="mt-4 h-40 w-full sm:h-52" />
              </Card>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
