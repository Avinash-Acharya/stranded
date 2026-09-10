"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";

// Generic in the element so a <span> can observe itself too - Mark below
// needs that, and every existing caller keeps the HTMLDivElement default.
export function useReveal<T extends HTMLElement = HTMLDivElement>() {
  const [isVisible, setIsVisible] = useState(false);
  const ref = useRef<T>(null);

  useEffect(() => {
    const currentRef = ref.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.1 },
    );
    if (currentRef) observer.observe(currentRef);
    return () => {
      if (currentRef) observer.unobserve(currentRef);
    };
  }, []);

  return [ref, isVisible] as const;
}

export function Reveal({
  children,
  className = "",
  delay = 0,
  duration = 1000,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
}) {
  const [ref, isVisible] = useReveal();
  return (
    <div
      ref={ref}
      className={`transform transition-[opacity,transform] ease-out ${className}`}
      style={{
        transitionDuration: `${duration}ms`,
        transitionDelay: `${delay}ms`,
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? "translateY(0)" : "translateY(2rem)",
      }}
    >
      {children}
    </div>
  );
}

/**
 * A highlighter swipe under a phrase, drawn when the phrase scrolls into
 * view. The page is monochrome by design and the reader was skimming past
 * the nouns that are the actual product - "your team", "one memory", "a
 * fleet of agents" - because a light 13px sentence gives the eye nothing to
 * catch on (Sep 2026).
 *
 * Three things keep it inside the design system rather than turning the page
 * into a rainbow:
 *
 *   - It is the accent and only the accent. --accent-line is the same
 *     ultramarine that ArtNote and ThreeLinesSection's conclusion already
 *     spend, at the alpha the tokens already define for a rule, so it
 *     follows the theme with no dark variant and adds no fifth hue.
 *   - The weight is in the bar UNDER the text, not behind it. The
 *     full-height layer is --accent-soft (8% light, 14% dark), which
 *     gives the phrase a shape at 13px without moving its contrast
 *     anywhere a checker would notice; --accent-line does the actual
 *     marking, 0.45em tall and parked on the baseline. A full-strength
 *     fill behind the glyphs is the usual way a highlighter fails WCAG.
 *   - It is rationed. A mark on every other phrase marks nothing; the rule
 *     is at most two per section, on the words a visitor would use to
 *     describe this product to someone else.
 *
 * box-decoration-clone so a phrase that wraps gets a full bar on both lines
 * instead of one bar stretched across the whole inline box.
 */
export function Mark({ children, className = "" }: { children: ReactNode; className?: string }) {
  const [ref, isVisible] = useReveal<HTMLSpanElement>();
  const reducedMotion = useReducedMotion();
  // Reduced motion gets the finished state immediately rather than no state:
  // the swipe is decoration, the emphasis is content.
  const drawn = isVisible || Boolean(reducedMotion);

  return (
    <span
      ref={ref}
      className={"box-decoration-clone font-normal text-ink " + className}
      style={{
        backgroundImage:
          "linear-gradient(var(--accent-line), var(--accent-line)), linear-gradient(var(--accent-soft), var(--accent-soft))",
        backgroundRepeat: "no-repeat",
        backgroundPosition: "0 92%, 0 0",
        backgroundSize: drawn ? "100% 0.45em, 100% 100%" : "0% 0.45em, 0% 100%",
        transition: reducedMotion ? undefined : "background-size 650ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
    >
      {children}
    </span>
  );
}

/**
 * Three concentric rippling rings behind hero content.
 * `tone` picks which token the ring color comes from: "onLight" for the page
 * canvas (--ink), "onDark" for the inverted closing band
 * (--band-foreground). It names the surface the rings sit on in *light*
 * theme, not the theme itself — the page canvas is `onLight` even when the
 * theme is dark, which is exactly where the alphas below stop being symmetric.
 */
export function GeometricBg({ tone = "onLight" }: { tone?: "onLight" | "onDark" }) {
  // A fourth thing that does not invert 1:1, for the same family of reasons
  // §14d gives for --band and --brut-shadow. These alphas were picked against
  // a #f4f4f4 canvas, where 10/8/5% of black composites to #dbdbdb/#e0e0e0/
  // #e7e7e7 - mid-range values every display resolves. Carried unchanged into
  // dark they become #1e1e1e/#1a1a1a/#141414 on a #0a0a0a page: deltas of 20,
  // 16 and 10 sRGB steps sitting in the near-black crush zone, where ordinary
  // panels and any screen below full brightness render them as flat black. The
  // rings were reported invisible in dark mode and measured out at a 1.19:1
  // contrast ratio for the outer one.
  //
  // The dark values are therefore deliberately *more* than the inverse, not
  // the mirror of it: they clear the crush zone rather than match the light
  // ratio, which is the only way a hairline this faint survives on near-black.
  // Still a whisper - they must never compete with the headline sitting on top.
  const rings =
    tone === "onDark"
      ? ["border-band-foreground/[0.14]", "border-band-foreground/[0.10]", "border-band-foreground/[0.07]"]
      : [
          "border-ink/10 dark:border-ink/[0.22]",
          "border-ink/[0.08] dark:border-ink/[0.18]",
          "border-ink/5 dark:border-ink/[0.13]",
        ];

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
      <div
        className={`absolute h-[150vw] w-[150vw] rounded-full border animate-ripple md:h-[80vw] md:w-[80vw] ${rings[0]}`}
        style={{ animationDelay: "3s" }}
      />
      <div
        className={`absolute h-[120vw] w-[120vw] rounded-full border animate-ripple md:h-[60vw] md:w-[60vw] ${rings[1]}`}
        style={{ animationDelay: "2s" }}
      />
      <div
        className={`absolute h-[90vw] w-[90vw] rounded-full border animate-ripple md:h-[40vw] md:w-[40vw] ${rings[2]}`}
        style={{ animationDelay: "1s" }}
      />
    </div>
  );
}
