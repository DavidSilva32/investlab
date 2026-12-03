// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LandingPlansSection } from "@/app/(public)/_components/landing-plans-section";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

describe("LandingPlansSection", () => {
  it("shows the available beta and does not advertise a provisional price", () => {
    render(<LandingPlansSection />);

    expect(screen.getByText("Beta gratuito")).toBeTruthy();
    expect(screen.getByText("R$ 0")).toBeTruthy();
    expect(screen.getByText(/30 dias após criar a conta/)).toBeTruthy();
    expect(screen.getByText(/somente para consulta/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Criar conta beta gratuita/ })
        .getAttribute("href"),
    ).toBe("/cadastro");
    expect(screen.queryByText("R$ 19,90")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Pro" })).toBeNull();
    expect(
      screen.getByText("A assinatura paga ainda não está disponível."),
    ).toBeTruthy();
  });
});
