import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { ImportReceipt } from "./import-receipt";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Resultado da importação | InvestLab",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function ImportReceiptPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; recibo?: string }>;
}) {
  const { mes, recibo } = await searchParams;
  return (
    <AppShell title="Resultado da importação">
      <ImportReceipt month={mes} receipt={recibo} />
    </AppShell>
  );
}
