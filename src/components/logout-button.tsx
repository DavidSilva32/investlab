"use client";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
export function LogoutButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const requestPending = useRef(false);
  const showRetryNotice = useRef(false);
  const [pending, setPending] = useState(false);

  async function logout() {
    if (requestPending.current) return;
    requestPending.current = true;
    setPending(true);
    if (showRetryNotice.current) {
      toast.dismiss("logout-failed");
      showRetryNotice.current = false;
    }
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok || response.redirected)
        throw new Error("Logout not confirmed");
    } catch {
      requestPending.current = false;
      setPending(false);
      showRetryNotice.current = true;
      toast.error("Não foi possível sair. Tente novamente.", {
        id: "logout-failed",
      });
      return;
    }
    queryClient.clear();
    router.push("/entrar");
  }

  return (
    <Button
      variant="ghost"
      className={`w-full text-muted-foreground hover:text-foreground ${compact ? "min-h-11 justify-center px-0" : "justify-start"}`}
      title={compact ? "Sair" : undefined}
      type="button"
      disabled={pending}
      onClick={logout}
    >
      <LogOut aria-hidden="true" className={compact ? "size-5" : "size-4"} />
      <span className={compact ? "sr-only" : undefined}>
        {pending ? "Saindo..." : "Sair"}
      </span>
    </Button>
  );
}
