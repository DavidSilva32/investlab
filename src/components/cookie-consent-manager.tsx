"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  COOKIE_CONSENT_OPEN_EVENT,
  readCookieConsent,
  saveCookieConsent,
} from "@/lib/cookie-consent";
import type { CookieConsentChoice } from "@/lib/cookie-consent";

const consentChangeEvent = "investlab-cookie-consent-change";

function subscribeToCookieConsent(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(consentChangeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(consentChangeEvent, onChange);
  };
}

function getCookieConsentSnapshot() {
  try {
    return readCookieConsent(window.localStorage) ?? "none";
  } catch {
    return "error";
  }
}

function getServerCookieConsentSnapshot() {
  return "loading";
}

export function CookieConsentManager() {
  const consentSnapshot = useSyncExternalStore(
    subscribeToCookieConsent,
    getCookieConsentSnapshot,
    getServerCookieConsentSnapshot,
  );
  const [writeError, setWriteError] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const bannerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const openPreferences = () => setIsOpen(true);
    window.addEventListener(COOKIE_CONSENT_OPEN_EVENT, openPreferences);
    return () =>
      window.removeEventListener(COOKIE_CONSENT_OPEN_EVENT, openPreferences);
  }, []);

  useEffect(() => {
    if (isOpen) {
      bannerRef.current?.focus();
    }
  }, [isOpen]);

  if (consentSnapshot === "loading") return null;

  const choice: CookieConsentChoice | null =
    consentSnapshot === "accepted" || consentSnapshot === "rejected"
      ? consentSnapshot
      : null;
  const storageError = consentSnapshot === "error" || writeError;

  function saveChoice(nextChoice: CookieConsentChoice) {
    try {
      saveCookieConsent(window.localStorage, nextChoice);
      setWriteError(false);
      setIsOpen(false);
      window.dispatchEvent(new Event(consentChangeEvent));
    } catch {
      setWriteError(true);
    }
  }

  const showBanner = choice === null || isOpen;

  return showBanner ? (
    <section
      aria-describedby="cookie-consent-description"
      aria-label="Preferências de cookies"
      className="mx-auto my-3 w-[calc(100%-1.5rem)] max-w-5xl rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:my-4 sm:w-[calc(100%-3rem)] sm:p-4"
      ref={bannerRef}
      tabIndex={-1}
      role="region"
    >
      <div className="flex flex-col gap-2 md:flex-row md:gap-5 md:items-center md:justify-between">
        <div className="flex min-w-0 gap-3">
          <Cookie
            aria-hidden="true"
            className="mt-0.5 hidden size-5 shrink-0 text-primary sm:block"
          />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold sm:text-base">
              Sua escolha sobre cookies
            </h2>
            <p
              className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground sm:text-sm sm:leading-6"
              id="cookie-consent-description"
            >
              Os cookies necessários ficam ativos para manter a conta conectada.
              Não identificamos cookies opcionais em uso.
            </p>
            <Link
              className="mt-1 inline-flex text-xs font-medium sm:text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              href="/cookies"
            >
              Leia a Política de Cookies
            </Link>
            {storageError && (
              <p className="mt-2 text-sm text-destructive" role="alert">
                Não foi possível salvar sua escolha neste navegador. Tente
                novamente.
              </p>
            )}
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 md:flex md:justify-end">
          <Button
            className="min-h-11"
            onClick={() => saveChoice("rejected")}
            type="button"
            variant="outline"
          >
            Rejeitar
          </Button>
          <Button
            className="min-h-11"
            onClick={() => saveChoice("accepted")}
            type="button"
            variant="outline"
          >
            Aceitar cookies
          </Button>
        </div>
      </div>
    </section>
  ) : null;
}
