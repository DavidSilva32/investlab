"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  ChevronDown,
  Send,
  Target,
  Wallet,
  X,
} from "lucide-react";
import { WhatsAppMark } from "@/components/whatsapp-mark";
import {
  resolvePortfolioChatInsight,
  type PortfolioChatInsightMatch,
} from "@/lib/portfolio-chat-insight";
import { resolvePortfolioChatNavigation } from "@/lib/portfolio-chat-navigation";
import { isPortfolioChatHelpIntent } from "@/lib/portfolio-chat-help-intent";
import { usePortfolioObjectives } from "@/lib/queries/portfolio";
import {
  recognizePortfolioChatMessage,
  isPortfolioChatManualPositionRequest,
  isPortfolioChatManualPositionRequestAmbiguous,
  parsePortfolioChatManualPositionRequest,
  rankPortfolioChatIntentSuggestions,
  normalizePortfolioChatText,
  resolvePortfolioChatFinanceFollowup,
  type PortfolioChatFinanceContext,
  resolvePortfolioChatSuggestionReply,
  resolvePortfolioChatDomainFromSuggestion,
  type PortfolioChatManualPositionRequest,
  type PortfolioChatIntent,
  type PortfolioChatMatch,
} from "@/lib/portfolio-chat-intent";
import {
  resolvePortfolioChatLeftover,
  type PortfolioChatLeftoverContext,
  type PortfolioChatLeftoverView,
} from "@/lib/portfolio-chat-leftover";
import { parsePortfolioChatReserveCdiReply } from "@/lib/portfolio-chat-reserve-cdi-reply";
import { PortfolioChatManualPosition } from "@/components/portfolio-chat-manual-position";
import {
  PortfolioChatWealthChart,
  type PortfolioDestinationValue,
} from "@/components/portfolio-chat-wealth-chart";
import {
  PortfolioChatMicrophone,
  type PortfolioChatMicrophoneHandle,
} from "@/components/portfolio-chat-microphone";
import { ReserveYieldResult } from "@/components/reserve-yield-result";
import type { ReserveYieldDisplay } from "@/lib/reserve-yield-display";
import { formatCurrency } from "@/lib/utils";
import { formatCurrencyCents } from "@/lib/portfolio-money";
import {
  PortfolioChatAssetList,
  PortfolioChatThinkingIndicator,
  type PortfolioChatListedPosition,
} from "@/components/portfolio-chat-query-result";
import { Button } from "@/components/ui/button";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import {
  Message,
  MessageAvatar,
  MessageContent,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

type ObjectiveSummary = {
  id: string;
  name: string;
  kind?: string;
  purpose?: string | null;
  targetAmount: number | null;
  currentValue: number | null;
  balanceTracking?: { observedOn: string } | null;
  remainingAmount: number | null;
  monthlyPlannedAmount?: number | null;
};
type ObjectivesResponse = {
  objectives?: ObjectiveSummary[];
  destinationSummary?: {
    knownTotal?: number | null;
    missingPositionCount?: number | null;
    unvaluedPositionCount?: number | null;
    categories?: PortfolioDestinationValue[];
  } | null;
};
type AssetChoice = {
  id: string;
  label: string;
  detail: string;
  valueCents: string | null;
};
type PortfolioChatQueryResponse = {
  message: string;
  items?: PortfolioChatListedPosition[];
  clarification?: "cdi_percentage";
  financeContext?: PortfolioChatFinanceContext;
  reserveYield?: ReserveYieldDisplay;
  leftoverContext?: PortfolioChatLeftoverContext;
};
type PortfolioChatQueryMatch = PortfolioChatMatch & {
  intent:
    | "asset-value"
    | "asset-class-value"
    | "asset-list"
    | "reserve-yield"
    | "finance-compare"
    | "objective-review"
    | "portfolio-concentration"
    | "reconciliation-status";
};
type PortfolioChatLeftoverMatch = Omit<PortfolioChatMatch, "intent"> & {
  intent: "finance-leftover";
  leftoverView: PortfolioChatLeftoverView;
  accountScope?: string;
};

function isRemotePortfolioChatMatch(
  match: PortfolioChatMatch,
): match is PortfolioChatQueryMatch {
  return (
    match.intent === "asset-value" ||
    match.intent === "asset-class-value" ||
    match.intent === "asset-list" ||
    match.intent === "reserve-yield" ||
    match.intent === "finance-compare" ||
    match.intent === "objective-review" ||
    match.intent === "portfolio-concentration" ||
    match.intent === "reconciliation-status"
  );
}

type ReadQueryMatch =
  | PortfolioChatQueryMatch
  | PortfolioChatLeftoverMatch
  | PortfolioChatInsightMatch;

type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  destinationBreakdown?: PortfolioDestinationValue[];
  portfolioTotal?: number;
  reserveYield?: ReserveYieldDisplay;
  helpLink?: true;
  navigation?: NonNullable<ReturnType<typeof resolvePortfolioChatNavigation>>;
};
const emptyObjectives: ObjectiveSummary[] = [];

type ObjectiveCategory =
  "RESERVE" | "PERSONAL_GOAL" | "LONG_TERM_INVESTMENT" | "LEGACY_UNCATEGORIZED";

const objectiveCategoryLabels: Record<ObjectiveCategory, string> = {
  RESERVE: "Reserva",
  PERSONAL_GOAL: "Objetivos pessoais",
  LONG_TERM_INVESTMENT: "Investimentos de longo prazo",
  LEGACY_UNCATEGORIZED: "Objetivos legados sem categoria",
};

function getObjectiveCategory(
  objective: ObjectiveSummary,
): ObjectiveCategory | null {
  if (objective.kind === "RESERVE") return "RESERVE";
  if (objective.purpose === "PERSONAL_GOAL") return "PERSONAL_GOAL";
  if (objective.purpose === "LONG_TERM_INVESTMENT")
    return "LONG_TERM_INVESTMENT";
  if (objective.purpose == null) return "LEGACY_UNCATEGORIZED";
  return null;
}

const objectiveCategoryOrder: ObjectiveCategory[] = [
  "RESERVE",
  "PERSONAL_GOAL",
  "LONG_TERM_INVESTMENT",
  "LEGACY_UNCATEGORIZED",
];

function isPlanningObjective(objective: ObjectiveSummary) {
  return getObjectiveCategory(objective) !== "RESERVE";
}

const openingPrompts = {
  reserve: {
    id: "reserve-yield",
    label: "Quanto rende minha reserva de emergência?",
    shortcut: "Rendimento da reserva",
    Icon: Wallet,
  },
  spending: {
    id: "finance-compare",
    label: "Comparar meus gastos deste mês com o anterior",
    shortcut: "Comparar gastos",
    Icon: ChartNoAxesCombined,
  },
  reconciliation: {
    id: "reconciliation-status",
    label: "Quais compras ainda não bateram com a B3?",
    shortcut: "Pendências na B3",
    Icon: Target,
  },
} as const;

const prompts = [
  {
    id: "objective-value",
    label: "Quanto tenho em um objetivo?",
    Icon: Wallet,
  },
  {
    id: "objective-gap",
    label: "Quanto falta para minha meta?",
    Icon: Target,
  },
  {
    id: "monthly-planned-contribution",
    label: "Quanto planejei aportar por mês?",
    Icon: Wallet,
  },
  {
    id: "portfolio-total",
    label: "Quanto tenho de patrimônio conhecido?",
    Icon: Wallet,
  },
  openingPrompts.reserve,
  openingPrompts.spending,
  {
    id: "objective-review",
    label: "Quais metas estão sem saldo informado?",
    Icon: Target,
  },
  {
    id: "portfolio-concentration",
    label: "Onde meu dinheiro está mais concentrado na carteira?",
    Icon: ChartNoAxesCombined,
  },
  openingPrompts.reconciliation,
] as const;
const allPromptSuggestions: PortfolioChatIntent[] = [
  ...prompts.map(({ id }) => id),
  "planning",
];

type StrategyClassId =
  "fixed_income" | "brazilian_equities" | "international_etfs" | "fiis";
const classPromptLabels: Record<StrategyClassId, string> = {
  fixed_income: "Renda fixa",
  brazilian_equities: "Ações e BDRs",
  international_etfs: "ETFs internacionais",
  fiis: "Fundos imobiliários (FIIs)",
};
const classPromptEntries = Object.entries(classPromptLabels) as [
  StrategyClassId,
  string,
][];
const quickPromptButtonClass =
  "h-auto min-h-11 max-w-full justify-start rounded-xl border-primary/20 px-3 py-2 text-left text-xs break-words whitespace-normal hover:bg-accent focus-visible:ring-2";

function getPortfolioTotalMessage(data: ObjectivesResponse) {
  const summary = data.destinationSummary;
  const knownTotal = summary?.knownTotal;
  if (typeof knownTotal !== "number" || !Number.isFinite(knownTotal)) {
    return "Não encontrei um valor de patrimônio conhecido para consultar agora.";
  }

  const missingPositionCount = summary?.missingPositionCount ?? 0;
  const unvaluedPositionCount = summary?.unvaluedPositionCount ?? 0;
  const incompleteCount =
    (Number.isFinite(missingPositionCount) ? missingPositionCount : 0) +
    (Number.isFinite(unvaluedPositionCount) ? unvaluedPositionCount : 0);
  const incompletePositions =
    incompleteCount === 1
      ? "1 posição sem valor confirmado"
      : `${incompleteCount} posições sem valor confirmado`;
  const extra =
    incompleteCount > 0
      ? `Há ${incompletePositions}; o total pode mudar.`
      : "Valores acompanhados na plataforma.";
  return extra;
}

function getPortfolioTotalValue(data: ObjectivesResponse) {
  const value = data.destinationSummary?.knownTotal;
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function getPortfolioDestinationBreakdown(data: ObjectivesResponse) {
  return data.destinationSummary?.categories?.filter(
    (category) =>
      Number.isFinite(category.value) &&
      category.value > 0 &&
      Number.isFinite(category.percentage),
  );
}

function getMonthlyPlannedContributionMessage(objective: ObjectiveSummary) {
  const amount = objective.monthlyPlannedAmount;
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    return `Não há aporte mensal planejado registrado para ${objective.name}. Esse valor é opcional e representa uma intenção pessoal, não um aporte realizado nem uma obrigação.`;
  }
  return `Você informou um aporte mensal planejado de ${formatCurrency(amount)} para ${objective.name}. É uma intenção pessoal, não um aporte realizado nem uma obrigação.`;
}

function readObservedObjectiveValue(objective: ObjectiveSummary) {
  return typeof objective.currentValue === "number" &&
    Number.isFinite(objective.currentValue)
    ? objective.currentValue
    : null;
}

function getObjectiveValueMessage(objective: ObjectiveSummary) {
  const currentValue = readObservedObjectiveValue(objective);
  if (currentValue === null) {
    return `Não há saldo informado para ${objective.name}. Você pode atualizá-lo na Carteira.`;
  }

  const date = objective.balanceTracking?.observedOn;
  const dateMessage = date ? ` em ${date.split("-").reverse().join("/")}` : "";
  return `Saldo informado para ${objective.name}: ${formatCurrency(currentValue)}${dateMessage}.`;
}

function getObjectiveGapMessage(objective: ObjectiveSummary) {
  if (
    typeof objective.targetAmount !== "number" ||
    !Number.isFinite(objective.targetAmount)
  ) {
    return `${objective.name} ainda não tem uma meta definida na plataforma.`;
  }

  const currentValue = readObservedObjectiveValue(objective);
  if (currentValue === null) {
    return `Ainda não consigo calcular quanto falta para ${objective.name}. Informe o saldo na Carteira.`;
  }

  if (
    typeof objective.remainingAmount !== "number" ||
    !Number.isFinite(objective.remainingAmount)
  ) {
    return `Ainda não consigo calcular quanto falta para ${objective.name}. Saldo informado: ${formatCurrency(currentValue)}.`;
  }

  if (objective.remainingAmount === 0) {
    return `${objective.name} já atingiu a meta de ${formatCurrency(objective.targetAmount)} com o saldo informado.`;
  }

  return `Com o saldo informado, faltam ${formatCurrency(objective.remainingAmount)} para a meta de ${formatCurrency(objective.targetAmount)} em ${objective.name}.`;
}

export function PortfolioChatAssistant({
  supportUrl = null,
}: {
  supportUrl?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [manualPositionFlow, setManualPositionFlow] = useState(false);
  const [manualPositionRequest, setManualPositionRequest] =
    useState<PortfolioChatManualPositionRequest | null>(null);
  const supportShortcut = useRef<HTMLAnchorElement>(null);
  const focusSupportOnClose = useRef(false);

  function closeAssistant() {
    setOpen(false);
    setManualPositionFlow(false);
    setManualPositionRequest(null);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div
        data-chat-open={open}
        className="app-assistant-launchers fixed right-5 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2"
      >
        {supportUrl && !open && (
          <a
            ref={supportShortcut}
            href={supportUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Ajuda e feedback pelo WhatsApp"
            aria-label="Falar com suporte pelo WhatsApp"
            className="grid size-12 place-items-center rounded-full border border-white/25 bg-[#006d5b] shadow-lg hover:bg-[#005748] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <WhatsAppMark />
          </a>
        )}
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="icon"
            aria-hidden={open}
            tabIndex={open ? -1 : 0}
            aria-label={
              open
                ? "Fechar assistente da carteira"
                : "Abrir assistente da carteira"
            }
            className={`size-14 rounded-full shadow-lg transition-opacity ${open ? "pointer-events-none opacity-0" : "opacity-100"}`}
          >
            <Image
              src="/images/investlab-assistant-robot.svg"
              alt=""
              aria-hidden="true"
              width={44}
              height={44}
              className="size-11 rounded-full object-cover"
            />
          </Button>
        </PopoverTrigger>
      </div>
      {open && (
        <PopoverContent
          side="top"
          align="end"
          sideOffset={-56}
          collisionPadding={12}
          aria-label="Assistente da carteira"
          onCloseAutoFocus={(event) => {
            if (!focusSupportOnClose.current) return;
            focusSupportOnClose.current = false;
            const target = supportShortcut.current;
            if (!target) return;
            event.preventDefault();
            target.focus();
          }}
          className="w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border-border bg-card p-0 shadow-2xl sm:w-[25rem]"
        >
          <AssistantConversation
            onClose={closeAssistant}
            hasSupportShortcut={Boolean(supportUrl)}
            onShowSupportShortcut={() => {
              focusSupportOnClose.current = true;
              closeAssistant();
            }}
            manualPositionFlow={manualPositionFlow}
            manualPositionRequest={manualPositionRequest}
            onStartManualPosition={(request) => {
              setManualPositionRequest(request ?? null);
              setManualPositionFlow(true);
            }}
            onExitManualPosition={() => {
              setManualPositionFlow(false);
              setManualPositionRequest(null);
            }}
          />
        </PopoverContent>
      )}
    </Popover>
  );
}

function AssistantConversation({
  onClose,
  hasSupportShortcut,
  onShowSupportShortcut,
  manualPositionFlow,
  manualPositionRequest,
  onStartManualPosition,
  onExitManualPosition,
}: {
  onClose: () => void;
  hasSupportShortcut: boolean;
  onShowSupportShortcut: () => void;
  manualPositionFlow: boolean;
  manualPositionRequest: PortfolioChatManualPositionRequest | null;
  onStartManualPosition: (
    request?: PortfolioChatManualPositionRequest | null,
  ) => void;
  onExitManualPosition: () => void;
}) {
  const objectivesQuery = usePortfolioObjectives<ObjectivesResponse>();
  const [intent, setIntent] = useState<PortfolioChatIntent | null>(null);
  const [selectedObjective, setSelectedObjective] =
    useState<ObjectiveSummary | null>(null);
  const [planningHref, setPlanningHref] = useState<string | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);
  const [suggestionSource, setSuggestionSource] = useState("");
  const [promptSuggestions, setPromptSuggestions] = useState<
    PortfolioChatIntent[]
  >([]);
  const pendingCdiMatch = useRef<PortfolioChatQueryMatch | null>(null);
  const financeContext = useRef<PortfolioChatFinanceContext | null>(null);
  const leftoverContext = useRef<PortfolioChatLeftoverContext | null>(null);
  const [assetChoices, setAssetChoices] = useState<AssetChoice[]>([]);
  const [assetList, setAssetList] = useState<PortfolioChatListedPosition[]>([]);
  const [assetChoiceLimit, setAssetChoiceLimit] = useState(8);
  const [isPortfolioQueryPending, setIsPortfolioQueryPending] = useState(false);
  const runningRead = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      runningRead.current?.abort();
      runningRead.current = null;
    },
    [],
  );
  const [failedRead, setFailedRead] = useState<{
    messageId: number;
    match: ReadQueryMatch;
  } | null>(null);
  const [draft, setDraft] = useState("");
  const draftRef = useRef("");
  const microphoneRef = useRef<PortfolioChatMicrophoneHandle>(null);
  const voiceSessionActiveRef = useRef(false);
  const [isVoiceSessionActive, setIsVoiceSessionActive] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const messageSequence = useRef(0);

  const addMessage = useCallback(
    (
      role: ChatMessage["role"],
      content: string,
      destinationBreakdown?: PortfolioDestinationValue[],
      portfolioTotal?: number,
      reserveYield?: ReserveYieldDisplay,
      helpLink?: true,
      navigation?: ChatMessage["navigation"],
    ) => {
      if (role === "user") {
        setFailedRead(null);
        financeContext.current = null;
        leftoverContext.current = null;
        pendingCdiMatch.current = null;
      }
      const id = messageSequence.current + 1;
      messageSequence.current = id;
      setMessages((current) => [
        ...current,
        {
          id,
          role,
          content,
          ...(destinationBreakdown?.length ? { destinationBreakdown } : {}),
          ...(portfolioTotal !== undefined ? { portfolioTotal } : {}),
          ...(reserveYield ? { reserveYield } : {}),
          ...(helpLink ? { helpLink } : {}),
          ...(navigation ? { navigation } : {}),
        },
      ]);
      return id;
    },
    [],
  );

  const objectives = Array.isArray(objectivesQuery.data?.objectives)
    ? objectivesQuery.data.objectives
    : emptyObjectives;

  const queryPortfolio = useCallback(
    async (match: ReadQueryMatch) => {
      if (runningRead.current !== null) return;
      const request = new AbortController();
      runningRead.current = request;
      setFailedRead(null);
      setIsPortfolioQueryPending(true);
      pendingCdiMatch.current = null;
      setIntent(null);
      setAssetChoices([]);
      setAssetList([]);
      if (
        (match.intent === "reconciliation-status" &&
          match.reconciliationClarification) ||
        (match.intent === "portfolio-concentration" &&
          match.requiresHistoricalConcentration)
      ) {
        const message =
          match.intent === "portfolio-concentration"
            ? "Só consigo detalhar a concentração da carteira atual. Para consultar um fechamento anterior, abra a Revisão mensal da carteira."
            : match.reconciliationClarification === "multiple_assets"
              ? "Consigo consultar um ativo por vez. Qual ticker da B3 você quer verificar primeiro?"
              : "Só consigo consultar o estado atual da conciliação de negociações da B3, não de um período passado. Quer ver as pendências atuais?";
        addMessage("assistant", message);
        runningRead.current = null;
        setIsPortfolioQueryPending(false);
        return;
      }
      const fallback = "Não foi possível consultar a carteira agora.";
      function fail(message: string, temporary: boolean) {
        const messageId = addMessage("assistant", message);
        if (temporary) setFailedRead({ messageId, match });
      }
      try {
        const response = await fetch("/api/portfolio/chat/query", {
          method: "POST",
          signal: request.signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            intent: match.intent,
            query: match.assetQuery,
            assetClassId: match.assetClassId,
            cdiPercentage: match.cdiPercentage,
            month: match.month,
            compareMonth: match.compareMonth,
            financeView: match.financeView,
            ...(match.intent === "finance-leftover"
              ? {
                  leftoverView: match.leftoverView,
                  accountScope: match.accountScope,
                }
              : {}),
            review: match.review,
            dimension: match.dimension,
            limit: match.limit,
            mode: match.reconciliationMode,
            side: match.reconciliationSide,
          }),
        });
        const data = (await response
          .json()
          .catch(() => null)) as PortfolioChatQueryResponse | null;
        if (runningRead.current !== request) return;
        if (!response.ok) {
          fail(
            typeof data?.message === "string" && data.message.trim()
              ? data.message
              : fallback,
            response.status === 408 || response.status >= 500,
          );
          return;
        }
        if (!data) {
          fail(fallback, true);
          return;
        }
        addMessage(
          "assistant",
          data.message,
          undefined,
          undefined,
          data.reserveYield,
        );
        if (match.intent === "finance-leftover") {
          leftoverContext.current = data.leftoverContext ?? null;
        }
        if (match.intent === "finance-compare") {
          financeContext.current = data.financeContext ?? null;
        }
        if (match.intent === "reserve-yield") {
          pendingCdiMatch.current = data.reserveYield
            ? { ...match, month: data.reserveYield.month }
            : match;
        }
        if (match.intent === "asset-list") {
          setAssetList(data.items ?? []);
        } else if ((data.items?.length ?? 0) > 1) {
          setAssetChoices(
            data.items!.map((item) => ({
              id: item.id,
              label: item.product,
              detail: [item.assetCode, item.issuer ?? item.institution]
                .filter(Boolean)
                .join(" · "),
              valueCents: item.valueCents,
            })),
          );
          setAssetChoiceLimit(8);
        }
      } catch {
        if (runningRead.current === request) fail(fallback, true);
      } finally {
        if (runningRead.current === request) {
          runningRead.current = null;
          setIsPortfolioQueryPending(false);
        }
      }
    },
    [addMessage],
  );

  function chooseIntent(
    nextIntent: PortfolioChatIntent,
    label: string,
    originalReply?: string,
  ) {
    setPromptSuggestions([]);
    addMessage("user", originalReply ?? label);
    const domain =
      resolvePortfolioChatDomainFromSuggestion(suggestionSource, nextIntent) ??
      recognizePortfolioChatMessage(label, objectives);
    if (domain && isRemotePortfolioChatMatch(domain)) {
      void queryPortfolio(domain);
      return;
    }
    setIntent(nextIntent);
    setSelectedObjective(null);
    setPlanningHref(null);
    if (nextIntent === "portfolio-total") {
      if (objectivesQuery.isSuccess) {
        setIntent(null);
        addMessage(
          "assistant",
          getPortfolioTotalMessage(objectivesQuery.data),
          getPortfolioDestinationBreakdown(objectivesQuery.data),
          getPortfolioTotalValue(objectivesQuery.data),
        );
      } else {
        setPendingMessage(label);
        void resolvePendingMessage(label);
      }
    }
  }

  function chooseObjective(objective: ObjectiveSummary) {
    addMessage("user", objective.name);
    setIntent(null);
    setPlanningHref(null);
    if (intent === "planning") {
      setSelectedObjective(null);
      setPlanningHref(
        `/planejamento?objective=${encodeURIComponent(objective.id)}`,
      );
      addMessage(
        "assistant",
        `Posso abrir o planejamento com ${objective.name} selecionado.`,
      );
      return;
    }

    setSelectedObjective(objective);
    addMessage(
      "assistant",
      intent === "objective-gap"
        ? getObjectiveGapMessage(objective)
        : intent === "monthly-planned-contribution"
          ? getMonthlyPlannedContributionMessage(objective)
          : getObjectiveValueMessage(objective),
    );
  }

  function askQuickQuestion(message: string) {
    addMessage("user", message);
    setPromptSuggestions([]);
    setAssetChoices([]);
    setAssetList([]);
    const match = recognizePortfolioChatMessage(message, objectives)!;
    if (isRemotePortfolioChatMatch(match)) {
      resolveTextMessage(message, objectives, objectivesQuery.data ?? {});
      return;
    }
    if (!objectivesQuery.isSuccess) {
      setPendingMessage(message);
      setIntent(match.intent);
      void resolvePendingMessage(message);
      return;
    }
    resolveTextMessage(message);
  }

  const resolveTextMessage = useCallback(
    (
      message: string,
      availableObjectives: ObjectiveSummary[] = objectives,
      response: ObjectivesResponse = objectivesQuery.data ?? {},
    ) => {
      const match = recognizePortfolioChatMessage(message, availableObjectives);
      if (!match) {
        setIntent(null);
        const suggestions = rankPortfolioChatIntentSuggestions(message);
        setSuggestionSource(message);
        setPromptSuggestions(
          suggestions.length > 0 ? suggestions : allPromptSuggestions,
        );
        addMessage(
          "assistant",
          suggestions.length > 0
            ? "Posso ter entendido uma destas possibilidades. Escolha a mais próxima ou reformule sua pergunta."
            : "Ainda não consegui identificar o que você quer consultar. Escolha uma opção ou tente perguntar de outro jeito.",
        );
        return;
      }

      setPromptSuggestions([]);
      setAssetChoices([]);
      const objective = availableObjectives.find(
        ({ id }) => id === match.objectiveId,
      );
      if (isRemotePortfolioChatMatch(match)) {
        void queryPortfolio(match);
        return;
      }
      if (match.intent === "portfolio-total") {
        setIntent(null);
        setSelectedObjective(null);
        addMessage(
          "assistant",
          getPortfolioTotalMessage(response),
          getPortfolioDestinationBreakdown(response),
          getPortfolioTotalValue(response),
        );
        return;
      }
      if (match.intent === "planning") {
        setSelectedObjective(null);
        if (objective && !isPlanningObjective(objective)) {
          setIntent(null);
          setPlanningHref("/planejamento");
          addMessage(
            "assistant",
            "A reserva não pode ser simulada como objetivo individual. Posso abrir o planejamento do patrimônio total.",
          );
          return;
        }
        if (objective) {
          setIntent(null);
          setPlanningHref(
            `/planejamento?objective=${encodeURIComponent(objective.id)}`,
          );
          addMessage(
            "assistant",
            `Posso abrir o planejamento com ${objective.name} selecionado.`,
          );
          return;
        }
        if (match.objectiveAmbiguous) {
          setIntent("planning");
          addMessage("assistant", "Qual objetivo você quer planejar?");
          return;
        }

        setIntent(null);
        setPlanningHref("/planejamento");
        addMessage(
          "assistant",
          "Posso abrir o planejamento para você explorar um cenário.",
        );
        return;
      }

      setPlanningHref(null);
      if (objective) {
        setIntent(null);
        setSelectedObjective(objective);
        addMessage(
          "assistant",
          match.intent === "objective-gap"
            ? getObjectiveGapMessage(objective)
            : match.intent === "monthly-planned-contribution"
              ? getMonthlyPlannedContributionMessage(objective)
              : getObjectiveValueMessage(objective),
        );
        return;
      }

      setIntent(match.intent);
      setSelectedObjective(null);
      addMessage("assistant", "Qual objetivo você quer consultar?");
    },
    [addMessage, objectives, objectivesQuery.data, queryPortfolio],
  );

  function chooseAsset(choice: AssetChoice) {
    setAssetChoices([]);
    setAssetChoiceLimit(8);
    addMessage("user", choice.label);
    addMessage(
      "assistant",
      choice.valueCents === null
        ? `Não há valor atual confirmado para ${choice.label}.`
        : `O valor atual acompanhado de ${choice.label}${choice.detail ? ` (${choice.detail})` : ""} é ${formatCurrencyCents(BigInt(choice.valueCents))}.`,
    );
  }
  async function resolvePendingMessage(message: string) {
    const result = await objectivesQuery.refetch();
    if (!result.isSuccess) return;
    setPendingMessage(null);
    resolveTextMessage(
      message,
      Array.isArray(result.data.objectives)
        ? result.data.objectives
        : emptyObjectives,
      result.data,
    );
  }

  function submitMessageText(rawMessage: string) {
    const message = rawMessage.trim();
    if (!message || pendingMessage || isPortfolioQueryPending) return false;

    if (isPortfolioChatHelpIntent(message)) {
      addMessage("user", message);
      setDraft("");
      setPromptSuggestions([]);
      addMessage(
        "assistant",
        hasSupportShortcut
          ? "Use o ícone do WhatsApp logo acima do Assistente para falar com a equipe. Não envie senhas, tokens, extratos ou outros dados financeiros."
          : "O atalho de suporte não está disponível nesta visualização.",
        undefined,
        undefined,
        undefined,
        hasSupportShortcut ? true : undefined,
      );
      return true;
    }

    const navigation = resolvePortfolioChatNavigation(message);
    if (navigation) {
      addMessage("user", message);
      setDraft("");
      setIntent(null);
      setPromptSuggestions([]);
      setAssetChoices([]);
      setAssetList([]);
      setSelectedObjective(null);
      setPlanningHref(null);
      addMessage(
        "assistant",
        navigation.content,
        undefined,
        undefined,
        undefined,
        undefined,
        navigation,
      );
      return true;
    }

    const insight = resolvePortfolioChatInsight(message);
    if (insight) {
      addMessage("user", message);
      setDraft("");
      setPromptSuggestions([]);
      if ("match" in insight) {
        void queryPortfolio(insight.match);
      } else {
        setIntent(null);
        setAssetChoices([]);
        setAssetList([]);
        setSelectedObjective(null);
        setPlanningHref(null);
        addMessage("assistant", insight.clarification);
      }
      return true;
    }

    const clarified = resolvePortfolioChatSuggestionReply(
      message,
      promptSuggestions,
    );
    const candidate = prompts.find(({ id }) => id === clarified);
    if (clarified === "planning") {
      chooseIntent("planning", "Quero simular um plano", message);
      setDraft("");
      return true;
    }
    if (candidate) {
      chooseIntent(candidate.id, candidate.label, message);
      setDraft("");
      return true;
    }
    if (
      promptSuggestions.length > 1 &&
      /^(?:sim|isso|isso mesmo|pode ser|exato)$/.test(
        normalizePortfolioChatText(message),
      )
    ) {
      addMessage("user", message);
      setDraft("");
      addMessage(
        "assistant",
        "Qual dessas opções? Você pode escolher uma opção ou dizer o número.",
      );
      return true;
    }
    const reserveContext = pendingCdiMatch.current;
    if (reserveContext) {
      const reply = parsePortfolioChatReserveCdiReply(message);
      if (reply) {
        addMessage("user", message);
        setDraft("");
        if (reply.percentage === undefined) {
          pendingCdiMatch.current = reserveContext;
          addMessage(
            "assistant",
            "Informe um percentual do CDI maior que zero e de até 1.000%, por exemplo, 105% do CDI.",
          );
        } else {
          void queryPortfolio({
            ...reserveContext,
            cdiPercentage: reply.percentage,
          });
        }
        return true;
      }
    }

    const leftover = resolvePortfolioChatLeftover(
      message,
      leftoverContext.current,
    );
    const financeFollowup = resolvePortfolioChatFinanceFollowup(
      message,
      financeContext.current,
    );
    addMessage("user", message);
    setDraft("");
    setPromptSuggestions([]);
    setAssetList([]);
    setSelectedObjective(null);
    setPlanningHref(null);

    if (leftover) {
      if (leftover.unsupportedPeriod) {
        leftoverContext.current = {
          accountScope: leftover.accountScope,
          view: leftover.view,
        };
        addMessage(
          "assistant",
          "Consigo consultar a sobra por um mês de cada vez. Qual mês você quer usar?",
        );
      } else if (!leftover.view) {
        leftoverContext.current = leftover;
        addMessage(
          "assistant",
          "Quando você diz quanto sobrou, quer ver (1) o resultado registrado do mês, (2) o saldo da conta ou (3) a sobra projetada para planejar?",
        );
      } else {
        void queryPortfolio({
          intent: "finance-leftover",
          objectiveId: null,
          objectiveAmbiguous: false,
          month: leftover.month,
          accountScope: leftover.accountScope,
          leftoverView: leftover.view,
        });
      }
      return true;
    }

    if (financeFollowup && isRemotePortfolioChatMatch(financeFollowup)) {
      void queryPortfolio(financeFollowup);
      return true;
    }

    if (isPortfolioChatManualPositionRequestAmbiguous(message)) {
      addMessage(
        "assistant",
        "Entendi um possível cadastro de posição e também uma consulta. Qual dessas ações você quer fazer primeiro? Reformule a pergunta para eu continuar.",
      );
      return true;
    }

    if (isPortfolioChatManualPositionRequest(message)) {
      setIntent(null);
      setPromptSuggestions([]);
      onStartManualPosition(parsePortfolioChatManualPositionRequest(message));
      return true;
    }

    const initialMatch = recognizePortfolioChatMessage(message);
    if (!initialMatch) {
      resolveTextMessage(message);
      return true;
    }

    if (isRemotePortfolioChatMatch(initialMatch)) {
      resolveTextMessage(message);
      return true;
    }

    if (!objectivesQuery.isSuccess) {
      setPendingMessage(message);
      setIntent(initialMatch.intent);
      void resolvePendingMessage(message);
      return true;
    }

    resolveTextMessage(message);
    return true;
  }

  function submitVoiceTranscript(transcript: string) {
    const existingDraft = draftRef.current.trim();
    const message = existingDraft
      ? `${existingDraft} ${transcript}`
      : transcript;
    if (submitMessageText(message)) draftRef.current = "";
  }

  function submitMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (voiceSessionActiveRef.current) {
      microphoneRef.current?.finalizeAndSubmit();
      return;
    }
    if (submitMessageText(draft)) draftRef.current = "";
  }

  function restart() {
    runningRead.current?.abort();
    runningRead.current = null;
    setIsPortfolioQueryPending(false);
    setFailedRead(null);
    setMessages([]);
    setIntent(null);
    setSelectedObjective(null);
    setPlanningHref(null);
    setPendingMessage(null);
    pendingCdiMatch.current = null;
    financeContext.current = null;
    leftoverContext.current = null;
    setSuggestionSource("");
    setPromptSuggestions([]);
    setAssetChoices([]);
    setAssetList([]);
    draftRef.current = "";
    setDraft("");
  }

  const selectableObjectives =
    intent === "planning" ? objectives.filter(isPlanningObjective) : objectives;

  return (
    <section className="flex h-[calc(100dvh-2.25rem)] min-h-0 flex-col sm:h-[min(34rem,calc(100dvh-3rem))]">
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
        <Image
          src="/images/investlab-assistant-robot.svg"
          alt="Mascote do assistente"
          width={44}
          height={44}
          className="size-11 rounded-full border border-border bg-background object-cover"
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Assistente da carteira</h2>
          <p className="text-xs text-muted-foreground">
            Respostas com seus dados
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Fechar assistente"
          onClick={onClose}
          className="size-11 shrink-0 sm:size-8"
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </header>

      {manualPositionFlow ? (
        <PortfolioChatManualPosition
          initialRequest={manualPositionRequest}
          onBack={onExitManualPosition}
          onCancel={() => {
            onExitManualPosition();
            addMessage(
              "assistant",
              "Tudo bem. Não criei nem alterei nenhuma posição.",
            );
          }}
        />
      ) : (
        <>
          <MessageScrollerProvider autoScroll defaultScrollPosition="end">
            <MessageScroller className="min-h-0 flex-1">
              <MessageScrollerViewport
                aria-label="Conversa com o assistente"
                className="h-0 min-h-0 flex-1"
              >
                <MessageScrollerContent
                  aria-label="Conversa com o assistente"
                  className="gap-3 px-4 py-4"
                >
                  <MessageScrollerItem messageId="welcome">
                    <AssistantMessage>
                      <p>
                        Oi! Pergunte o que você quer entender sobre sua
                        carteira.
                      </p>
                    </AssistantMessage>
                  </MessageScrollerItem>
                  {messages.length === 0 && (
                    <MessageScrollerItem messageId="quick-prompts">
                      <Collapsible
                        role="group"
                        aria-label="Sugestões para começar"
                        className="w-full space-y-2 sm:pl-9"
                      >
                        <p className="text-xs font-medium text-muted-foreground">
                          Experimente uma pergunta
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {Object.values(openingPrompts).map(
                            ({ id, label, shortcut, Icon }) => (
                              <Button
                                key={id}
                                type="button"
                                size="sm"
                                variant="outline"
                                className={quickPromptButtonClass}
                                onClick={() => askQuickQuestion(label)}
                              >
                                <Icon
                                  aria-hidden="true"
                                  className="shrink-0 text-primary"
                                />
                                {shortcut}
                              </Button>
                            ),
                          )}
                        </div>
                        <CollapsibleTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="group min-h-11 gap-1 px-2 text-xs text-primary"
                          >
                            Mais consultas
                            <ChevronDown
                              aria-hidden="true"
                              className="transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                            />
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="flex flex-wrap gap-2">
                            {[
                              {
                                label: "Quantos meses minha reserva cobre?",
                                shortcut: "Cobertura da reserva",
                              },
                              {
                                label: "Resumo financeiro deste mês",
                                shortcut: "Finanças deste mês",
                              },
                            ].map(({ label, shortcut }) => (
                              <Button
                                key={label}
                                type="button"
                                size="sm"
                                variant="outline"
                                className={quickPromptButtonClass}
                                onClick={() => submitMessageText(label)}
                              >
                                {shortcut}
                              </Button>
                            ))}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className={quickPromptButtonClass}
                              onClick={() =>
                                askQuickQuestion(
                                  "Quanto tenho de patrimônio conhecido?",
                                )
                              }
                            >
                              <Wallet
                                aria-hidden="true"
                                className="shrink-0 text-primary"
                              />
                              Patrimônio
                            </Button>
                            {classPromptEntries.map(([id, label]) => (
                              <Button
                                key={id}
                                type="button"
                                size="sm"
                                variant="outline"
                                className={quickPromptButtonClass}
                                onClick={() =>
                                  askQuickQuestion(`Quanto tenho em ${label}?`)
                                }
                              >
                                {label === "Fundos imobiliários (FIIs)"
                                  ? "FIIs"
                                  : label}
                              </Button>
                            ))}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    </MessageScrollerItem>
                  )}
                  {messages.map((message) => (
                    <MessageScrollerItem
                      key={message.id}
                      messageId={String(message.id)}
                      scrollAnchor={message.role === "user"}
                    >
                      {message.role === "assistant" ? (
                        <AssistantMessage className="motion-content-reveal">
                          {message.reserveYield ? (
                            <ReserveYieldResult result={message.reserveYield} />
                          ) : (
                            message.content
                          )}
                          {message.navigation && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {message.navigation.links.map(
                                ({ href, label }) => (
                                  <Button
                                    key={href}
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="h-auto min-h-11 max-w-full whitespace-normal"
                                  >
                                    <Link href={href} onNavigate={onClose}>
                                      {label}
                                    </Link>
                                  </Button>
                                ),
                              )}
                            </div>
                          )}
                          {message.helpLink && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={onShowSupportShortcut}
                              className="mt-2 flex h-auto min-h-11 whitespace-normal"
                            >
                              Mostrar atalho do WhatsApp
                            </Button>
                          )}
                          {failedRead?.messageId === message.id && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="mt-2 flex"
                              disabled={isPortfolioQueryPending}
                              onClick={() =>
                                void queryPortfolio(failedRead.match)
                              }
                            >
                              Tentar novamente
                            </Button>
                          )}
                          {message.portfolioTotal !== undefined && (
                            <PortfolioChatWealthChart
                              categories={message.destinationBreakdown ?? []}
                              knownTotal={message.portfolioTotal}
                            />
                          )}
                        </AssistantMessage>
                      ) : (
                        <Message align="end">
                          <MessageContent className="w-fit max-w-[85%]">
                            <Bubble className="max-w-full">
                              <BubbleContent className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                {message.content}
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      )}
                    </MessageScrollerItem>
                  ))}
                  {assetList.length > 0 && (
                    <MessageScrollerItem messageId="asset-list">
                      <PortfolioChatAssetList items={assetList} />
                    </MessageScrollerItem>
                  )}
                  {assetChoices.length > 0 && (
                    <MessageScrollerItem messageId="asset-choices">
                      <div
                        className="ml-9 flex flex-wrap gap-2"
                        role="group"
                        aria-label="Escolha o ativo"
                      >
                        {assetChoices
                          .slice(0, assetChoiceLimit)
                          .map((choice) => (
                            <Button
                              key={choice.id}
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-auto min-h-9 max-w-full justify-start whitespace-normal text-left"
                              onClick={() => chooseAsset(choice)}
                            >
                              <span className="min-w-0">
                                <span className="block truncate">
                                  {choice.label}
                                </span>
                                {choice.detail && (
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {choice.detail}
                                  </span>
                                )}
                              </span>
                            </Button>
                          ))}
                        {assetChoices.length > assetChoiceLimit && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 rounded-full px-3 text-xs"
                            onClick={() =>
                              setAssetChoiceLimit((current) => current + 8)
                            }
                          >
                            Ver mais ativos (
                            {assetChoices.length - assetChoiceLimit})
                          </Button>
                        )}
                      </div>
                    </MessageScrollerItem>
                  )}
                  {promptSuggestions.length > 0 &&
                    !intent &&
                    !selectedObjective &&
                    !planningHref && (
                      <MessageScrollerItem messageId="quick-prompts">
                        <QuickPrompts
                          suggestions={promptSuggestions}
                          onChoose={chooseIntent}
                        />
                      </MessageScrollerItem>
                    )}
                  {isPortfolioQueryPending && (
                    <MessageScrollerItem messageId="portfolio-query-loading">
                      <PortfolioChatThinkingIndicator />
                    </MessageScrollerItem>
                  )}
                  {intent && objectivesQuery.isPending && (
                    <MessageScrollerItem messageId="loading-objectives">
                      <PortfolioChatThinkingIndicator message="Conferindo seus objetivos" />
                    </MessageScrollerItem>
                  )}
                  {intent && objectivesQuery.isError && (
                    <MessageScrollerItem messageId="objectives-error">
                      <div
                        role="alert"
                        className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm"
                      >
                        <p>Não foi possível carregar seus objetivos.</p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (pendingMessage) {
                              void resolvePendingMessage(pendingMessage);
                            } else {
                              void objectivesQuery.refetch();
                            }
                          }}
                        >
                          Tentar novamente
                        </Button>
                      </div>
                    </MessageScrollerItem>
                  )}
                  {intent &&
                    intent !== "portfolio-total" &&
                    objectivesQuery.isSuccess &&
                    objectives.length === 0 && (
                      <MessageScrollerItem messageId="no-objectives">
                        <AssistantMessage>
                          Você ainda não tem objetivos cadastrados.
                          <Link
                            href="/carteira?panel=objectives"
                            className="mt-2 inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Ver objetivos{" "}
                            <ArrowUpRight
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          </Link>
                        </AssistantMessage>
                      </MessageScrollerItem>
                    )}
                  {intent &&
                    intent !== "portfolio-total" &&
                    objectivesQuery.isSuccess &&
                    selectableObjectives.length === 0 &&
                    objectives.length > 0 && (
                      <MessageScrollerItem messageId="planning-total-action">
                        <AssistantMessage>
                          Não há objetivos disponíveis para esse planejamento.
                          Você ainda pode simular o patrimônio total.
                          <Link
                            href="/planejamento"
                            className="mt-2 inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Planejar patrimônio total{" "}
                            <ArrowUpRight
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          </Link>
                        </AssistantMessage>
                      </MessageScrollerItem>
                    )}
                  {intent &&
                    intent !== "portfolio-total" &&
                    objectivesQuery.isSuccess &&
                    selectableObjectives.length > 0 && (
                      <MessageScrollerItem messageId="objective-choices">
                        <ObjectiveChoices
                          objectives={selectableObjectives}
                          onChoose={chooseObjective}
                        />
                      </MessageScrollerItem>
                    )}
                  {planningHref && (
                    <MessageScrollerItem messageId="planning-action">
                      <Button asChild size="sm" className="ml-9">
                        <Link href={planningHref}>
                          <ChartNoAxesCombined
                            aria-hidden="true"
                            className="mr-1.5 size-4"
                          />
                          Abrir planejamento
                        </Link>
                      </Button>
                    </MessageScrollerItem>
                  )}
                  {selectedObjective && (
                    <MessageScrollerItem messageId="follow-up-actions">
                      <div className="ml-9 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={restart}
                        >
                          <ArrowLeft
                            aria-hidden="true"
                            className="mr-1.5 size-4"
                          />
                          Fazer outra pergunta
                        </Button>
                        {isPlanningObjective(selectedObjective) && (
                          <Button asChild size="sm">
                            <Link
                              href={`/planejamento?objective=${encodeURIComponent(selectedObjective.id)}`}
                            >
                              <ChartNoAxesCombined
                                aria-hidden="true"
                                className="mr-1.5 size-4"
                              />
                              Planejar esta meta
                            </Link>
                          </Button>
                        )}
                      </div>
                    </MessageScrollerItem>
                  )}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>

          <div className="shrink-0 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <form
              onSubmit={submitMessage}
              className="flex min-w-0 items-center gap-2"
            >
              {!isVoiceSessionActive && (
                <Input
                  value={draft}
                  onChange={(event) => {
                    draftRef.current = event.target.value;
                    setDraft(event.target.value);
                  }}
                  aria-label="Escreva uma pergunta para o assistente"
                  placeholder="Sua pergunta"
                  autoComplete="off"
                  disabled={Boolean(pendingMessage) || isPortfolioQueryPending}
                  className="min-w-0 flex-1"
                />
              )}
              <PortfolioChatMicrophone
                ref={microphoneRef}
                onRecordingChange={(recording) => {
                  voiceSessionActiveRef.current = recording;
                  setIsVoiceSessionActive(recording);
                }}
                onTranscript={(transcript) => {
                  const current = draftRef.current.trim();
                  const next = current
                    ? `${current} ${transcript}`
                    : transcript;
                  draftRef.current = next;
                  setDraft(next);
                }}
                onSubmitTranscript={submitVoiceTranscript}
              />
              <Button
                type="submit"
                size="icon"
                aria-label="Enviar mensagem"
                className="shrink-0"
                disabled={
                  (!draft.trim() && !isVoiceSessionActive) ||
                  Boolean(pendingMessage) ||
                  isPortfolioQueryPending
                }
              >
                <Send aria-hidden="true" className="size-4" />
              </Button>
            </form>
          </div>
        </>
      )}
    </section>
  );
}

function QuickPrompts({
  suggestions,
  onChoose,
}: {
  suggestions: PortfolioChatIntent[];
  onChoose: (intent: PortfolioChatIntent, label: string) => void;
}) {
  return (
    <div className="ml-9 space-y-2" role="group" aria-label="Perguntas rápidas">
      {suggestions
        .flatMap<(typeof prompts)[number] | { id: "planning" }>(
          (suggestion) => {
            if (suggestion === "planning") return [{ id: "planning" } as const];
            return prompts.filter(({ id }) => id === suggestion);
          },
        )
        .map((prompt) => {
          if (prompt.id === "planning") {
            return (
              <Button
                asChild
                key={prompt.id}
                variant="outline"
                className="h-auto min-h-10 w-full justify-start gap-2 whitespace-normal py-2 text-left"
              >
                <Link href="/planejamento">
                  <ChartNoAxesCombined
                    aria-hidden="true"
                    className="size-4 shrink-0 text-primary"
                  />
                  Quero simular um plano
                </Link>
              </Button>
            );
          }
          const { id, label, Icon } = prompt;
          return (
            <Button
              key={id}
              type="button"
              variant="outline"
              className="h-auto min-h-10 w-full justify-start gap-2 whitespace-normal py-2 text-left"
              onClick={() => onChoose(id, label)}
            >
              <Icon
                aria-hidden="true"
                className="size-4 shrink-0 text-primary"
              />
              {label}
            </Button>
          );
        })}
    </div>
  );
}

function ObjectiveChoices({
  objectives,
  onChoose,
}: {
  objectives: ObjectiveSummary[];
  onChoose: (objective: ObjectiveSummary) => void;
}) {
  const availableCategories = objectiveCategoryOrder.filter((category) =>
    objectives.some(
      (objective) => getObjectiveCategory(objective) === category,
    ),
  );

  return (
    <div
      className="ml-9 space-y-3"
      role="group"
      aria-label="Escolha uma categoria e um objetivo"
    >
      {availableCategories.map((category) => (
        <section
          key={category}
          aria-label={objectiveCategoryLabels[category]}
          className="space-y-1.5"
        >
          <p className="text-xs text-muted-foreground">
            {objectiveCategoryLabels[category]}
          </p>
          {objectives
            .filter((objective) => getObjectiveCategory(objective) === category)
            .map((objective) => (
              <Button
                key={objective.id}
                type="button"
                variant="outline"
                className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left"
                onClick={() => onChoose(objective)}
              >
                {objective.name}
              </Button>
            ))}
        </section>
      ))}
    </div>
  );
}

function AssistantMessage({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Message>
      <MessageAvatar className="size-6 min-w-6 bg-background">
        <Image
          src="/images/investlab-assistant-robot.svg"
          alt=""
          aria-hidden="true"
          width={24}
          height={24}
          className="size-6 rounded-full border border-border object-cover"
        />
      </MessageAvatar>
      <MessageContent className={`max-w-[90%] ${className ?? ""}`}>
        <Bubble variant="muted" className="max-w-full">
          <BubbleContent className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {children}
          </BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  );
}
