// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PresentationPage from "@/app/(public)/apresentacao/page";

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

describe("public presentation route", () => {
  it("reuses the public landing content and keeps the direct demo link", () => {
    render(<PresentationPage />);

    expect(
      screen.getByRole("heading", {
        name: "Entenda para onde foi seu dinheiro e quanto sobrou no mês.",
      }),
    ).toBeTruthy();
    expect(
      screen
        .getAllByRole("link", { name: /Testar sem cadastro/ })
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/demonstracao"]);
  });
});
