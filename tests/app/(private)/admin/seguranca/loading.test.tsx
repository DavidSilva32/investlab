// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const pageLoading = vi.hoisted(() => vi.fn(() => <div>loading</div>));
vi.mock("@/components/app-page-skeleton", () => ({
  AppPageSkeleton: pageLoading,
}));

import Loading from "@/app/(private)/admin/seguranca/loading";

it("keeps the security title during route loading", () => {
  renderToStaticMarkup(<Loading />);
  expect(pageLoading).toHaveBeenCalledWith(
    { title: "Segurança do acesso", variant: "form" },
    undefined,
  );
});
