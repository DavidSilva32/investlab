"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Calculator,
  ChevronDown,
  Compass,
  CircleAlert,
  CalendarClock,
  ClipboardList,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  UserRoundCog,
  WalletCards,
} from "lucide-react";
import { AchievementHost } from "@/components/achievements/achievement-host";
import type { AchievementEvaluationScope } from "@/components/achievements/use-automatic-achievement-evaluation";
import { BrandLogo } from "@/components/brand-logo";
import { LogoutButton } from "@/components/logout-button";
import { PortfolioChatAssistant } from "@/components/portfolio-chat-assistant";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserProfileDialog } from "@/components/user-profile-dialog";
import { AdminSupportViewControl } from "@/components/admin-support-view-control";
import { AdminSupportViewBanner } from "@/components/admin-support-view-banner";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type ShellUser = {
  id?: string;
  name: string;
  email: string;
  phone?: string | null;
  role: "USER" | "ADMIN";
  plannerEnabled?: boolean;
  betaExpiresAt?: string | null;
  authenticatorEnabled?: boolean;
};

const ShellUserContext = createContext<{
  user: ShellUser;
  authenticatorEnabled: boolean | undefined;
  supportWhatsAppUrl: string | null;
  achievementsEnabled: boolean;
  achievementDelivery: React.RefObject<string | null>;
  achievementEvaluation: React.RefObject<AchievementEvaluationScope | null>;
  updateName: (name: string) => void;
  updatePhone: (phone: string | null) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
} | null>(null);

const AdminSupportViewContext = createContext<boolean | null | "error">(null);

export function useShellAuthenticatedUserId() {
  return useContext(ShellUserContext)?.user.id;
}

export function useAdminSupportView() {
  return useContext(AdminSupportViewContext);
}

export function ShellUserProvider({
  user,
  children,
  supportWhatsAppUrl = null,
  achievementsEnabled = false,
}: {
  user: ShellUser;
  children: ReactNode;
  supportWhatsAppUrl?: string | null;
  achievementsEnabled?: boolean;
}) {
  const achievementDelivery = useRef<string | null>(null);
  const achievementEvaluation = useRef<AchievementEvaluationScope | null>(null);
  const [currentUser, setCurrentUser] = useState(user);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  return (
    <ShellUserContext.Provider
      value={{
        user: currentUser,
        authenticatorEnabled: user.authenticatorEnabled,
        supportWhatsAppUrl,
        achievementsEnabled,
        achievementDelivery,
        achievementEvaluation,
        sidebarCollapsed,
        setSidebarCollapsed,
        updateName: (name) =>
          setCurrentUser((previous) => ({ ...previous, name })),
        updatePhone: (phone) =>
          setCurrentUser((previous) => ({ ...previous, phone })),
      }}
    >
      {children}
    </ShellUserContext.Provider>
  );
}

const navigation = [
  { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/financas", label: "Finanças", Icon: CalendarClock },
  { href: "/carteira", label: "Carteira", Icon: WalletCards },
  { href: "/planejamento", label: "Planejamento", Icon: Calculator },
  {
    href: "/mesa-do-planejador",
    label: "Área do Planejador",
    Icon: ClipboardList,
  },
  { href: "/estrategia", label: "Estratégia", Icon: Compass },
  { href: "/aprender", label: "Aprender", Icon: BookOpen },
  { href: "/analises", label: "Análises", Icon: BarChart3 },
];

const adminNavigation = [
  { href: "/admin", label: "Visão geral" },
  { href: "/admin/usuarios", label: "Pessoas e acessos" },
  { href: "/admin/auditoria", label: "Auditoria" },
  { href: "/configuracoes", label: "Fontes de dados" },
  { href: "/apresentacao", label: "Landing page" },
];

function Brand({
  compact = false,
  closeOnNavigate = false,
}: {
  compact?: boolean;
  closeOnNavigate?: boolean;
}) {
  const link = (
    <Link
      href={closeOnNavigate ? "/dashboard" : "/"}
      aria-label="InvestLab, página inicial"
      className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <BrandLogo symbolOnly={compact} />
    </Link>
  );
  return closeOnNavigate ? <SheetClose asChild>{link}</SheetClose> : link;
}

function RailTooltip({
  label,
  compact,
  children,
}: {
  label: string;
  compact: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      {compact && <TooltipContent side="right">{label}</TooltipContent>}
    </Tooltip>
  );
}

function Navigation({
  pathname,
  user,
  closeOnSelect = false,
  compact = false,
  onExpandSidebar,
}: {
  pathname: string;
  user: ShellUser;
  closeOnSelect?: boolean;
  compact?: boolean;
  onExpandSidebar?: () => void;
}) {
  const isAdmin = user.role === "ADMIN";
  const visibleNavigation = navigation.filter(
    (item) =>
      item.href !== "/mesa-do-planejador" || user.plannerEnabled === true,
  );
  const primaryNavigation = visibleNavigation.filter(
    (item) => item.href === "/dashboard" || item.href === "/financas",
  );
  const investmentNavigation = visibleNavigation.filter((item) =>
    [
      "/carteira",
      "/planejamento",
      "/mesa-do-planejador",
      "/estrategia",
      "/analises",
    ].includes(item.href),
  );
  const learningNavigation = visibleNavigation.filter(
    (item) => item.href === "/aprender",
  );
  const isAdministrationRoute =
    pathname.startsWith("/admin") ||
    pathname === "/apresentacao" ||
    pathname === "/configuracoes";
  const [adminDisclosure, setAdminDisclosure] = useState({
    pathname,
    open: false,
  });
  if (adminDisclosure.pathname !== pathname) {
    setAdminDisclosure({ pathname, open: false });
  }
  const adminActiveInRail = compact && isAdministrationRoute;
  const adminOpen =
    !compact &&
    (isAdministrationRoute ||
      (adminDisclosure.pathname === pathname && adminDisclosure.open));

  const renderLinks = (items: typeof navigation) =>
    items.map(({ href, label, Icon }) => {
      const active = pathname === href || pathname.startsWith(`${href}/`);
      const link = (
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-xl py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring ${compact ? "justify-center px-0" : "px-3"} ${active ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm" : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"}`}
        >
          <Icon aria-hidden="true" className={compact ? "size-5" : "size-4"} />
          <span className={compact ? "sr-only" : undefined}>{label}</span>
        </Link>
      );
      return closeOnSelect ? (
        <SheetClose key={href} asChild>
          {link}
        </SheetClose>
      ) : (
        <RailTooltip key={href} label={label} compact={compact}>
          {link}
        </RailTooltip>
      );
    });

  return (
    <TooltipProvider delayDuration={250}>
      <nav className="flex flex-col gap-1.5" aria-label="Navegação principal">
        {renderLinks(primaryNavigation)}
        <div
          role="group"
          aria-label="Investimentos"
          className={
            compact
              ? "mt-1 space-y-1 border-t border-sidebar-border pt-2"
              : "mt-2 space-y-1 pt-1"
          }
        >
          {renderLinks(investmentNavigation)}
        </div>
        {renderLinks(learningNavigation)}
        {isAdmin && (
          <Collapsible
            open={adminOpen}
            onOpenChange={(open) => {
              if (open && compact) onExpandSidebar?.();
              setAdminDisclosure({ pathname, open });
            }}
            className="mt-1"
          >
            <RailTooltip label="Administração" compact={compact}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={
                    compact
                      ? "Expandir menu e abrir Administração"
                      : "Administração"
                  }
                  aria-current={adminActiveInRail ? "location" : undefined}
                  className={`flex min-h-11 w-full rounded-xl text-sm font-medium focus-visible:ring-sidebar-ring ${compact ? "justify-center px-0" : "justify-between px-3"} ${adminActiveInRail ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm" : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"}`}
                >
                  <span className="flex items-center gap-3">
                    <UserRoundCog
                      aria-hidden="true"
                      className={compact ? "size-5" : "size-4"}
                    />
                    <span className={compact ? "sr-only" : undefined}>
                      Administração
                    </span>
                  </span>
                  {!compact && (
                    <ChevronDown
                      aria-hidden="true"
                      className={`size-4 transition-transform motion-reduce:transition-none ${adminOpen ? "rotate-180" : ""}`}
                    />
                  )}
                </Button>
              </CollapsibleTrigger>
            </RailTooltip>
            <CollapsibleContent className="mt-1 space-y-1 pl-4">
              {adminNavigation.map(({ href, label }) => {
                const active =
                  href === "/admin"
                    ? pathname === href
                    : pathname === href || pathname.startsWith(`${href}/`);
                const link = (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring ${active ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm" : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"}`}
                  >
                    {label}
                  </Link>
                );
                return closeOnSelect ? (
                  <SheetClose key={href} asChild>
                    {link}
                  </SheetClose>
                ) : (
                  link
                );
              })}
            </CollapsibleContent>
          </Collapsible>
        )}
      </nav>
    </TooltipProvider>
  );
}

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const userContext = useContext(ShellUserContext);
  if (!userContext) {
    throw new Error(
      "AppShell precisa ser renderizado dentro de ShellUserProvider.",
    );
  }
  const {
    user,
    authenticatorEnabled,
    supportWhatsAppUrl,
    achievementsEnabled,
    achievementDelivery,
    achievementEvaluation,
    updateName,
    updatePhone,
    sidebarCollapsed,
    setSidebarCollapsed,
  } = userContext;
  const sidebarId = useId();
  const [betaAccessExpired, setBetaAccessExpired] = useState(false);
  useEffect(() => {
    if (user.role === "ADMIN" || !user.betaExpiresAt) {
      return;
    }
    const expiryTime = new Date(user.betaExpiresAt).getTime();
    let timeout: number;
    const scheduleExpiryCheck = () => {
      const timeUntilExpiry = expiryTime - Date.now();
      timeout = window.setTimeout(
        () => {
          if (expiryTime <= Date.now()) setBetaAccessExpired(true);
          else scheduleExpiryCheck();
        },
        Math.min(Math.max(timeUntilExpiry, 0), 2_147_483_647),
      );
    };
    scheduleExpiryCheck();
    return () => window.clearTimeout(timeout);
  }, [user.betaExpiresAt, user.role]);
  const [supportViewActive, setSupportViewActive] = useState<
    boolean | null | "error"
  >(user.role === "ADMIN" ? null : false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const ownSupportUrl = supportViewActive === false ? supportWhatsAppUrl : null;
  const canShowAchievements = Boolean(
    user.id && achievementsEnabled && supportViewActive === false,
  );

  return (
    <div className="min-h-screen bg-background lg:flex">
      <aside
        id={sidebarId}
        className={`hidden shrink-0 overflow-y-auto border-r border-sidebar-border bg-sidebar-background text-sidebar-foreground lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col [&_.text-brand]:text-sidebar-brand [&_.text-foreground]:text-sidebar-foreground ${sidebarCollapsed ? "w-[4.5rem] px-3 py-5" : "w-64 p-5"}`}
      >
        <div
          className={`flex items-center gap-2 ${sidebarCollapsed ? "flex-col" : "justify-between"}`}
        >
          <Brand compact={sidebarCollapsed} />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              sidebarCollapsed
                ? "Expandir menu lateral"
                : "Recolher menu lateral"
            }
            aria-expanded={!sidebarCollapsed}
            aria-controls={sidebarId}
            title={
              sidebarCollapsed
                ? "Expandir menu lateral"
                : "Recolher menu lateral"
            }
            className="size-11 shrink-0 border border-sidebar-border text-sidebar-foreground focus-visible:ring-sidebar-ring"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen aria-hidden="true" className="size-5" />
            ) : (
              <PanelLeftClose aria-hidden="true" className="size-5" />
            )}
          </Button>
        </div>
        <div className="mt-8 pb-5">
          <Navigation
            pathname={pathname}
            user={user}
            compact={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
          />
        </div>
        <div className="mt-auto border-t border-sidebar-border pt-5 [&>button]:text-sidebar-muted [&>button]:hover:text-sidebar-foreground [&>button]:focus-visible:ring-sidebar-ring">
          <p
            className={
              sidebarCollapsed
                ? "sr-only"
                : "mb-3 px-3 text-xs font-medium text-sidebar-muted"
            }
          >
            CONTA
          </p>
          <LogoutButton compact={sidebarCollapsed} />
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  aria-label="Abrir menu"
                >
                  <Menu aria-hidden="true" className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent className="overflow-y-auto bg-sidebar-background text-sidebar-foreground [&_.text-brand]:text-sidebar-brand [&_.text-foreground]:text-sidebar-foreground">
                <SheetTitle className="sr-only">Menu principal</SheetTitle>
                <SheetDescription className="sr-only">
                  Acesse as áreas do InvestLab.
                </SheetDescription>
                <Brand closeOnNavigate />
                <div className="mt-9">
                  <Navigation pathname={pathname} user={user} closeOnSelect />
                </div>
                <div className="mt-8 border-t border-sidebar-border pt-4 [&>button]:text-sidebar-muted [&>button]:hover:text-sidebar-foreground [&>button]:focus-visible:ring-sidebar-ring">
                  <LogoutButton />
                </div>
              </SheetContent>
            </Sheet>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                InvestLab
              </p>
              <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-3">
            <ThemeToggle />
            {user.role === "ADMIN" && <AdminSupportViewControl />}
            <UserProfileDialog
              name={user.name}
              email={user.email}
              phone={user.phone ?? null}
              role={user.role}
              authenticatorEnabled={
                supportViewActive === false ? authenticatorEnabled : undefined
              }
              showAchievements={canShowAchievements}
              onNameUpdated={updateName}
              onPhoneUpdated={updatePhone}
            />
          </div>
        </header>
        {user.role === "ADMIN" && (
          <AdminSupportViewBanner onSupportViewChange={setSupportViewActive} />
        )}
        <AdminSupportViewContext.Provider value={supportViewActive}>
          <AchievementHost
            accountId={user.id ?? ""}
            enabled={canShowAchievements}
            deliveryRef={achievementDelivery}
            evaluationSession={achievementEvaluation}
            mobileMenuOpen={mobileMenuOpen}
          >
            <main
              className={
                ownSupportUrl
                  ? "w-full p-4 pb-36 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8"
                  : "w-full p-4 sm:p-6 lg:p-8"
              }
            >
              {betaAccessExpired && (
                <div
                  role="status"
                  className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-foreground"
                >
                  <CircleAlert
                    aria-hidden="true"
                    className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400"
                  />
                  <p className="text-sm leading-relaxed">
                    Seu período de teste terminou. Seus dados continuam salvos
                    para consulta; as alterações estão pausadas. Fale com a
                    administração se precisar de mais tempo.
                  </p>
                </div>
              )}
              {children}
            </main>
          </AchievementHost>
        </AdminSupportViewContext.Provider>
      </div>
      {!mobileMenuOpen && <PortfolioChatAssistant supportUrl={ownSupportUrl} />}
    </div>
  );
}
