"use client";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
export function LogoutButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  return (
    <Button
      variant="ghost"
      className={`w-full text-muted-foreground hover:text-foreground ${compact ? "min-h-11 justify-center px-0" : "justify-start"}`}
      title={compact ? "Sair" : undefined}
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        queryClient.clear();
        router.push("/entrar");
      }}
    >
      <LogOut aria-hidden="true" className={compact ? "size-5" : "size-4"} />
      <span className={compact ? "sr-only" : undefined}>Sair</span>
    </Button>
  );
}
