// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  MilestoneSceneArt,
  type MilestoneArtId,
  type MilestoneArtPhase,
} from "@/components/achievements/milestone-scene-art";

const scenes: Array<[MilestoneArtId, string[]]> = [
  ["first-month-reviewed", ["calendar", "calendar-stamp", "paper"]],
  ["wealth-10000", ["pedestal", "wealth-emblem"]],
  ["wealth-50000", ["horizon", "lookout", "wealth-emblem"]],
  ["wealth-100000", ["horizon", "lookout", "constellation", "wealth-emblem"]],
];

describe("MilestoneSceneArt", () => {
  it.each(scenes)(
    "preserves the decorative %s composition through all phases",
    (achievement, elements) => {
      const { container, rerender } = render(
        <MilestoneSceneArt achievement={achievement} phase="opening" />,
      );
      const svg = container.firstElementChild;
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
      expect(svg?.getAttribute("focusable")).toBe("false");
      expect(svg?.getAttribute("viewBox")).toBe("0 0 352 180");
      expect(svg?.textContent).toBe("");
      expect(svg?.querySelector("a,button,animate,image")).toBeNull();

      const phases: MilestoneArtPhase[] = ["opening", "revealed", "final"];
      for (const phase of phases) {
        rerender(<MilestoneSceneArt achievement={achievement} phase={phase} />);
        expect(container.firstElementChild).toBe(svg);
        expect(svg?.getAttribute("data-phase")).toBe(phase);
        expect(
          Array.from(svg?.querySelectorAll("[data-art]") ?? [], (node) =>
            node.getAttribute("data-art"),
          ),
        ).toEqual(elements);
      }
    },
  );
});
