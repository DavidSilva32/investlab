import { getPrivacySupportWhatsAppUrl } from "@/lib/privacy-support";

export function privateWhatsAppSupport(
  inSupportView: boolean,
  purpose: "privacy" | "beta",
) {
  if (process.env.VERCEL_ENV === "preview" || inSupportView) return null;

  return getPrivacySupportWhatsAppUrl(
    process.env.PRIVACY_SUPPORT_WHATSAPP_NUMBER,
    purpose,
  );
}
