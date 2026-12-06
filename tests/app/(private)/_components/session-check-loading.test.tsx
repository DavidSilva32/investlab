// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SessionCheckLoading } from "@/app/(private)/_components/session-check-loading";

afterEach(cleanup);

describe("SessionCheckLoading", () => {
  it("announces initial session verification with a larger InvestLab mark and no route placeholder", () => {
    render(<SessionCheckLoading />);

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("InvestLabVerificando sua sessão…");
    expect(
      screen.getByTestId("investlab-symbol").getAttribute("aria-hidden"),
    ).toBe("true");
    expect(
      screen.getByTestId("investlab-symbol").parentElement?.className,
    ).toContain("[&>svg]:size-14");
    expect(screen.queryByText(/dashboard|finanças|carteira/i)).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(
      status
        .querySelector(".motion-safe\\:animate-spin")
        ?.getAttribute("aria-hidden"),
    ).toBe("true");
  });
});
