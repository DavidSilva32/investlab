// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";

const supportState = vi.hoisted(() => ({
  value: false as boolean | null | "error",
  onOpenChange: null as ((open: boolean) => void) | null,
}));

vi.mock("@/components/app-shell", () => ({
  useAdminSupportView: () => supportState.value,
}));
vi.mock("@/components/portfolio-import", () => ({
  PortfolioImport: () => <p>Prévia da importação da carteira</p>,
}));

vi.mock("@/components/ui/sheet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui/sheet")>();

  return {
    ...actual,
    Sheet: (props: ComponentProps<typeof actual.Sheet>) => {
      supportState.onOpenChange = props.onOpenChange ?? null;
      return <actual.Sheet {...props} />;
    },
  };
});

import { PortfolioNavigation } from "@/app/(private)/portfolio/_components/portfolio-navigation";

afterEach(() => {
  cleanup();
  supportState.value = false;
  vi.restoreAllMocks();
});

describe("PortfolioNavigation", () => {
  it("links the three portfolio views and marks the current one", () => {
    const html = renderToStaticMarkup(
      <PortfolioNavigation activeView="movements" />,
    );
    expect(html).toContain('href="/carteira"');
    expect(html).toContain('href="/carteira?view=positions"');
    expect(html).toContain('href="/carteira?view=movements"');
    expect(html).toContain('href="/portfolio/proventos"');
    expect(html).toContain("Proventos");
    expect(html).toContain("Movimentações");
    expect(html).toContain("border-primary text-primary");
    expect(html).toContain('aria-current="page"');
  });

  it("groups one add action with import in the overview and restores focus after the real dialog", async () => {
    const user = userEvent.setup();
    render(<PortfolioNavigation activeView="overview" />);
    const add = screen.getByRole("button", { name: "Adicionar posição" });
    const importer = screen.getByRole("button", { name: "Importar dados" });
    expect(
      screen.getAllByRole("button", { name: "Adicionar posição" }),
    ).toHaveLength(1);
    expect(add.parentElement).toBe(importer.parentElement);
    add.focus();
    await user.keyboard("{Enter}");
    expect(
      await screen.findByRole("dialog", { name: "Adicionar posição manual" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Nome do investimento")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(add));
  });

  it("opens the existing import drawer without leaving the portfolio", async () => {
    render(<PortfolioNavigation activeView="positions" />);
    expect(
      screen.queryByRole("button", { name: "Adicionar posição" }),
    ).toBeNull();

    const importButton = screen.getByRole("button", { name: "Importar dados" });
    expect(importButton.getAttribute("aria-haspopup")).toBe("dialog");
    expect(importButton.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(importButton);

    expect(
      await screen.findByText("Prévia da importação da carteira"),
    ).toBeTruthy();
    expect(importButton.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getByRole("region", { name: "Importação e conciliação" }),
    ).toBeTruthy();
    expect(
      document
        .querySelector('a[href="/carteira?view=positions"]')
        ?.getAttribute("aria-current"),
    ).toBe("page");
  });

  it("hides import while support view is checking, read-only, or unavailable", () => {
    const { rerender } = render(<PortfolioNavigation activeView="overview" />);
    expect(screen.getByRole("button", { name: "Importar dados" })).toBeTruthy();

    supportState.value = null;
    rerender(<PortfolioNavigation activeView="overview" />);
    expect(screen.queryByRole("button", { name: "Importar dados" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Adicionar posição" }),
    ).toBeNull();
    window.dispatchEvent(new Event("portfolio:manual-position:create"));
    expect(
      screen.queryByRole("dialog", { name: "Adicionar posição manual" }),
    ).toBeNull();

    supportState.value = true;
    rerender(<PortfolioNavigation activeView="overview" />);
    expect(screen.queryByRole("button", { name: "Importar dados" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Adicionar posição" }),
    ).toBeNull();
    window.dispatchEvent(new Event("portfolio:manual-position:create"));
    expect(
      screen.queryByRole("dialog", { name: "Adicionar posição manual" }),
    ).toBeNull();

    supportState.value = "error";
    rerender(<PortfolioNavigation activeView="overview" />);
    expect(screen.queryByRole("button", { name: "Importar dados" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Adicionar posição" }),
    ).toBeNull();
    window.dispatchEvent(new Event("portfolio:manual-position:create"));
    expect(
      screen.queryByRole("dialog", { name: "Adicionar posição manual" }),
    ).toBeNull();
  });

  it("ignores a delayed open request while support view is read-only", () => {
    const { rerender } = render(<PortfolioNavigation activeView="overview" />);

    supportState.value = true;
    rerender(<PortfolioNavigation activeView="overview" />);
    supportState.onOpenChange?.(true);

    supportState.value = false;
    rerender(<PortfolioNavigation activeView="overview" />);

    const importButton = screen.getByRole("button", { name: "Importar dados" });
    expect(importButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region")).toBeNull();
  });
});
