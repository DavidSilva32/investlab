// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import Loading from "@/app/(private)/loading";

afterEach(cleanup);

describe("PrivateLoading", () => {
  it("announces a neutral branded loading state without implying a page or session", () => {
    render(<Loading />);

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("InvestLabCarregando…");
    expect(
      screen.getByTestId("investlab-symbol").getAttribute("aria-hidden"),
    ).toBe("true");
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
