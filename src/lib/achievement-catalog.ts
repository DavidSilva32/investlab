export const achievementCatalog = {
  "reserve-lighthouse": {
    badge: "Farol da Reserva",
    title: "Sua reserva chegou à meta",
    revealMs: 2200,
    durationMs: 3500,
    priority: 40,
  },
  "first-month-reviewed": {
    badge: "Primeiro mês conferido",
    title: "Primeiro mês conferido",
    revealMs: 1720,
    durationMs: 2500,
    priority: 10,
  },
  "wealth-10000": {
    badge: "Primeira base",
    title: "Primeira base",
    revealMs: 2260,
    durationMs: 3250,
    priority: 20,
  },
  "wealth-50000": {
    badge: "Novos horizontes",
    title: "Novos horizontes",
    revealMs: 2260,
    durationMs: 3500,
    priority: 25,
  },
  "wealth-100000": {
    badge: "A constelação",
    title: "A constelação",
    revealMs: 2260,
    durationMs: 3750,
    priority: 30,
  },
} as const;

export type AchievementCode = keyof typeof achievementCatalog;

export function isAchievementCode(code: string): code is AchievementCode {
  return Object.hasOwn(achievementCatalog, code);
}
