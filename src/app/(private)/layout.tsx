import { Suspense, type ReactNode } from "react";
import { SessionCheckLoading } from "./_components/session-check-loading";
import { ValidatedPrivateLayout } from "./_components/validated-private-layout";

export const dynamic = "force-dynamic";

export default function PrivateLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense fallback={<SessionCheckLoading />}>
      <ValidatedPrivateLayout>{children}</ValidatedPrivateLayout>
    </Suspense>
  );
}
