import Image from "next/image";

// Original white RGB glyph from the Meta WhatsApp Brand Resource Center logo pack.
export function WhatsAppMark({ size = 26 }: { size?: number }) {
  return (
    <Image
      src="/brands/whatsapp-glyph-white.svg"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      unoptimized
      className="shrink-0 object-contain"
    />
  );
}
