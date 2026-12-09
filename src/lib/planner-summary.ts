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

export function plannerMeetingSummary(input: {
  name: string;
  current: ReviewPoint | null;
  previous: ReviewPoint | null;
  sources: string[];
  goals: { name: string }[];
}): string {
  const change = comparePlannerReview(input.current, input.previous);
  return [
    `Revisão de ${input.name}`,
    input.current
      ? `Dados de ${input.current.referenceDate.split("-").reverse().join("/")} • ${input.sources.join(", ") || "Fonte indisponível"}`
      : "Não há posição disponível para este período.",
    input.current
      ? `Saldo ${input.current.complete ? "observado" : "parcial"}: ${plannerCurrency(input.current.knownValueCents)}.`
      : null,
    change !== null
      ? `Variação observada desde a revisão anterior: ${plannerCurrency(change)}. Não separa aportes de rendimento.`
      : "Não há base comparável para calcular a variação.",
    input.goals.length
      ? `Metas para conversar: ${input.goals.map((goal) => goal.name).join(", ")}.`
      : "Ponto de conversa: confirmar as metas e os próximos passos do cliente.",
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
