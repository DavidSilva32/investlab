"use client";

import { useEffect, useRef, type ReactNode } from "react";

const barFrames = [{ transform: "scaleY(0.08)" }, { transform: "scaleY(1)" }];
const curveFrames = [
  { clipPath: "inset(0 96% 0 0)" },
  { clipPath: "inset(0 0 0 0)" },
];

export function LandingChartMotion({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (
      typeof window.IntersectionObserver !== "function" ||
      window.CSS?.supports("animation-timeline: view()")
    ) {
      return;
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const active = new Set<Animation>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const target = entry.target;
          observer.unobserve(target);
          if (reducedMotion.matches || typeof target.animate !== "function") {
            continue;
          }

          try {
            active.add(
              target.animate(
                target.getAttribute("data-landing-motion") === "curve"
                  ? curveFrames
                  : barFrames,
                {
                  duration: 650,
                  delay: Number(target.getAttribute("data-motion-delay")),
                  easing: "cubic-bezier(.2,.65,.3,1)",
                  fill: "backwards",
                },
              ),
            );
          } catch {
            // Static graphics are already visible and never use a hidden JS state.
          }
        }
      },
      { threshold: 0.12 },
    );

    for (const target of root.current!.querySelectorAll(
      "[data-landing-motion]",
    )) {
      // A visitor navigating directly to a lower section shouldn't see it flash.
      if (target.getBoundingClientRect().top >= window.innerHeight) {
        observer.observe(target);
      }
    }

    return () => {
      observer.disconnect();
      active.forEach((animation) => animation.cancel());
    };
  }, []);

  return (
    <div id="beneficios" ref={root}>
      {children}
    </div>
  );
}
