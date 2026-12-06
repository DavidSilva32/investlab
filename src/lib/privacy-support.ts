const messages = {
  privacy: "Olá, preciso de ajuda com privacidade e dados no InvestLab.",
  beta: "Olá, gostaria de falar com a equipe sobre o InvestLab.",
} as const;

export function getPrivacySupportWhatsAppUrl(
  number: string | undefined,
  purpose: keyof typeof messages = "privacy",
) {
  if (
    !number ||
    number.trim() !== number ||
    !/^[1-9][0-9]{11,14}$/.test(number)
  )
    return null;

  return `https://wa.me/${number}?text=${encodeURIComponent(messages[purpose])}`;
}
