// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LandingChartMotion } from "@/app/(public)/_components/landing-chart-motion";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup({
  native = false,
  reduced = false,
  observer = true,
}: { native?: boolean; reduced?: boolean; observer?: boolean } = {}) {
  const preference = { matches: reduced };
  const observe = vi.fn();
  const unobserve = vi.fn();
  const disconnect = vi.fn();
  const cancel = vi.fn();
  const animate = vi.fn().mockReturnValue({ cancel });
  let onEntry: IntersectionObserverCallback;
  const makeObserver = vi.fn(function (callback: IntersectionObserverCallback) {
    onEntry = callback;
    return { observe, unobserve, disconnect };
  });
  vi.stubGlobal("IntersectionObserver", observer ? makeObserver : undefined);
  vi.stubGlobal("CSS", native ? { supports: () => true } : undefined);
  vi.stubGlobal("matchMedia", () => preference);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return {
        top: this.hasAttribute("data-visible") ? 1 : window.innerHeight + 20,
      } as DOMRect;
    },
  );
  render(
    <LandingChartMotion>
      <span data-testid="bar" data-landing-motion="bar" />
      <span
        data-testid="curve"
        data-landing-motion="curve"
        data-motion-delay="100"
      />
      <span data-testid="visible" data-landing-motion="bar" data-visible />
    </LandingChartMotion>,
  );
  const bar = screen.getByTestId("bar");
  const curve = screen.getByTestId("curve");
  Object.assign(bar, { animate });
  Object.assign(curve, { animate });
  return {
    preference,
    makeObserver,
    observe,
    unobserve,
    disconnect,
    cancel,
    animate,
    bar,
    curve,
    entry: (target: Element, isIntersecting = true) =>
      onEntry(
        [{ target, isIntersecting } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      ),
  };
}

it.each([{ native: true }, { reduced: true }, { observer: false }])(
  "leaves charts static without a fallback observer for %j",
  (opts) => {
    const scene = setup(opts);
    expect(scene.makeObserver).not.toHaveBeenCalled();
    expect(scene.bar.getAttribute("style")).toBeNull();
  },
);

it("animates only offscreen charts once they enter, with separate bar and curve effects", () => {
  const scene = setup();
  expect(scene.observe.mock.calls).toEqual([[scene.bar], [scene.curve]]);
  scene.entry(scene.bar, false);
  expect(scene.animate).not.toHaveBeenCalled();
  scene.entry(scene.bar);
  scene.entry(scene.curve);
  expect(scene.unobserve).toHaveBeenCalledTimes(2);
  expect(scene.animate).toHaveBeenNthCalledWith(
    1,
    [{ transform: "scaleY(0.08)" }, { transform: "scaleY(1)" }],
    expect.objectContaining({ delay: 0, fill: "backwards" }),
  );
  expect(scene.animate).toHaveBeenNthCalledWith(
    2,
    [{ clipPath: "inset(0 96% 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
    expect.objectContaining({ delay: 100 }),
  );
  cleanup();
  expect(scene.disconnect).toHaveBeenCalledOnce();
  expect(scene.cancel).toHaveBeenCalledTimes(1);
});

it("does not hide data when preference changes, animation is missing or an animation throws", () => {
  const scene = setup();
  scene.preference.matches = true;
  scene.entry(scene.bar);
  scene.preference.matches = false;
  Object.assign(scene.bar, { animate: undefined });
  scene.entry(scene.bar);
  expect(scene.animate).not.toHaveBeenCalled();
  scene.animate.mockImplementationOnce(() => {
    throw Error("Animation unavailable");
  });
  expect(() => scene.entry(scene.curve)).not.toThrow();
  expect(scene.curve.getAttribute("style")).toBeNull();
});
