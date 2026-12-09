export type PlannerGoalObservation = {
  id: string;
  progressCents: string | null;
  observedOn: string | null;
};

export function comparePlannerGoalProgress(
  current: PlannerGoalObservation,
  baseline: PlannerGoalObservation[] | undefined,
): string | null {
  const previous = baseline?.find(({ id }) => id === current.id);
  if (
    !previous?.observedOn ||
    !current.observedOn ||
    current.observedOn <= previous.observedOn ||
    !/^-?\d+$/.test(current.progressCents ?? "") ||
    !/^-?\d+$/.test(previous.progressCents ?? "")
  )
    return null;

  return (
    BigInt(current.progressCents!) - BigInt(previous.progressCents!)
  ).toString();
}

type ReviewPoint = {
  referenceDate: string;
  savedAt: string;
  knownValueCents: string | null;
  complete: boolean;
};

export function comparePlannerReview(
  current: ReviewPoint | null,
  previous: ReviewPoint | null,
): string | null {
  if (
    !current?.complete ||
    !previous?.complete ||
    !current.knownValueCents ||
    !previous.knownValueCents ||
    current.referenceDate < previous.referenceDate
  )
    return null;
  if (
    !/^-?\d+$/.test(current.knownValueCents) ||
    !/^-?\d+$/.test(previous.knownValueCents)
  )
    return null;
  return (
    BigInt(current.knownValueCents) - BigInt(previous.knownValueCents)
  ).toString();
}

export function plannerCurrency(cents: string | null): string {
  if (cents === null) return "Indisponível";
  const scaled = BigInt(cents);
  const abs = scaled < 0 ? -scaled : scaled;
  const units = abs / 100n;
  return `${scaled < 0 ? "−" : ""}R$ ${units.toLocaleString("pt-BR")},${(abs % 100n).toString().padStart(2, "0")}`;
}

const displayDate = (value: string) => value.split("-").reverse().join("/");

export function plannerMeetingSummary(input: {
  name: string;
  current: ReviewPoint | null;
  previous: ReviewPoint | null;
  sources: { source: string; referenceDate: string }[];
  goals: { name: string }[];
}): string {
  const change = comparePlannerReview(input.current, input.previous);
  const sources = input.sources.map(
    ({ source, referenceDate }) =>
      source + " (" + displayDate(referenceDate) + ")",
  );
  const period = input.current
    ? "Posição em " +
      displayDate(input.current.referenceDate) +
      (input.previous
        ? " | Base da última revisão: " +
          displayDate(input.previous.referenceDate)
        : "")
    : "Não há posição disponível para este período.";
  return [
    "Revisão de " + input.name,
    period,
    "Fontes da posição atual: " + (sources.join(", ") || "Não informadas"),
    input.current
      ? "Saldo " +
        (input.current.complete ? "observado" : "parcial") +
        ": " +
        plannerCurrency(input.current.knownValueCents) +
        "."
      : null,
    change !== null
      ? "Variação observada: " +
        plannerCurrency(change) +
        ". Não separa aportes de rendimento."
      : "Não há base comparável para calcular a variação.",
    input.goals.length
      ? "Metas cadastradas: " +
        input.goals.map((goal) => goal.name).join(", ") +
        "."
      : "Nenhuma meta cadastrada.",
    "Pontos de conversa: o que mudou desde a última reunião? Quais metas continuam prioritárias? Combine os próximos passos.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function plannerFollowUp(input: {
  meetingDate: string | null;
  referenceDate: string | null;
  today: string;
}): string[] {
  const daysSince = (date: string) =>
    (Date.parse(input.today) - Date.parse(date)) / 86_400_000;
  const reasons: string[] = [];
  if (
    input.meetingDate &&
    daysSince(input.meetingDate) <= 0 &&
    daysSince(input.meetingDate) >= -7
  )
    reasons.push("Reunião nos próximos 7 dias");
  if (input.referenceDate && daysSince(input.referenceDate) > 45)
    reasons.push("Posição com mais de 45 dias");
  return reasons;
}
