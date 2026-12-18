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
        name: "Veja o que mudou nas finanças. Combine o próximo passo.",
      }),
    ).toBeTruthy();
    expect(
      screen
        .getAllByRole("link", { name: "Ver demonstração" })
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/demonstracao#mesa-do-planejador"]);
  });
});
