import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { hasAdminSupportViewCookie } from "@/backend/services/admin-support-view.service";
import { plannerRepository } from "@/backend/repositories/planner.repository";

export default async function PlannerWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const requestHeaders = await headers();
  const user = await getAuthenticatedUser(requestHeaders);
  if (!user) redirect("/entrar");
  if (
    hasAdminSupportViewCookie(requestHeaders) ||
    !(await plannerRepository.canUseWorkspace(user.id).catch(() => false))
  )
    redirect("/privacidade-conta#compartilhamento-com-planejador");

  return children;
}
