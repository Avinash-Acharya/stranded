"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { Caveat } from "next/font/google";
import { CalendarDays } from "lucide-react";
import { getCalApi } from "@calcom/embed-react";

// The one handwritten face on the page (26 Sep 2026), for the pencil notes:
// "stranded" inserted into the hero's headline and "all yours" on the price.
// Two notes and no more - a page annotated everywhere is annotated nowhere.
export const hand = Caveat({ subsets: ["latin"], weight: "700", display: "swap" });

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
  atLoad = false,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  /** Above the fold: the same rise, played by CSS from the first paint.
   *  The observer version renders at opacity 0 until the page's JavaScript
   *  has loaded and run, which held the hero's headline - the page's largest
   *  paint - back to 6.7s on a throttled phone (Lighthouse, 28 Sep 2026). */
  atLoad?: boolean;
}) {
  const [ref, isVisible] = useReveal();
  if (atLoad) {
    return (
      <div
        className={`lp-rise ${className}`}
        style={{ animationDuration: `${duration}ms`, animationDelay: `${delay}ms` }}
      >
        {children}
      </div>
    );
  }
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
 * ONE STEP OF THE STORY (26 Sep 2026, replacing SectionHead).
 *
 * The page below the press is told as four steps down one vertical rail:
 * what your customers get, how you build it, what you bring, what it costs.
 * The rail is the owner's pick from the "follow one customer" direction, and
 * the dates that direction carried are what was wrong with it - so each dot
 * is labelled with the step's name instead. Below lg there is no room for a
 * left column, so the label becomes an eyebrow over the headline and the
 * rail (drawn once, in `page.tsx`) is hidden.
 *
 * The headline is sentence case, light, with the second half italic and
 * semibold - the storefront direction's type, which replaced the thin
 * uppercase display on this date.
 */
export function StoryStep({
  id,
  n,
  label,
  headline,
  lead,
  children,
}: {
  id: string;
  n: string;
  label: string;
  /** Two halves, the second in an <em> - pass it as a fragment. */
  headline: ReactNode;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="relative scroll-mt-24 lg:grid lg:grid-cols-[176px_40px_minmax(0,1fr)]">
      <div className="flex items-baseline gap-3 lg:block lg:pt-3">
        <span className="font-mono text-[11px] tracking-[0.16em] text-ink/55">{n}</span>
        <p className="font-mono text-[11px] font-semibold uppercase leading-[1.7] tracking-[0.16em] text-[var(--accent)] lg:mt-1 lg:max-w-[150px]">
          {label}
        </p>
      </div>
      <div aria-hidden className="hidden justify-center pt-4 lg:flex">
        <span className="h-[11px] w-[11px] rounded-full bg-[var(--accent)] ring-[6px] ring-[var(--page-bg)]" />
      </div>
      <div className="mt-4 min-w-0 lg:mt-0 lg:pl-10">
        <Reveal>
          <h2 className="text-4xl font-light leading-[1.04] tracking-[-0.03em] md:text-[56px] [&_em]:font-semibold">
            {headline}
          </h2>
          {lead && (
            <p className="mt-4 max-w-[620px] text-base leading-relaxed text-muted-foreground md:text-lg">
              {lead}
            </p>
          )}
        </Reveal>
        {children}
      </div>
    </section>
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

// The owner's Cal.com booking page (30 Sep 2026), beside every call to action
// on the page (owner: "next to all CTA buttons, even in the hero"). A MODAL on
// click, not the inline month view Cal's snippet draws: an iframe calendar
// would load cal.com for every visitor. getCalApi fetches Cal's embed.js the
// first time somebody asks for it. The caller passes the colours for its
// ground; the shape matches the secondary button beside it.
const CAL = { namespace: "30min", link: "avinash-acharya-tdnitp/30min" };

async function bookCall() {
  const cal = await getCalApi({ namespace: CAL.namespace });
  cal("ui", { hideEventTypeDetails: false, layout: "month_view" });
  cal("modal", { calLink: CAL.link, config: { layout: "month_view", useSlotsViewOnSmallScreen: "true" } });
}

export function BookCallButton({
  className = "",
  label = "Book a free setup call",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={bookCall}
      className={`inline-flex items-center justify-center gap-2 rounded-md border px-6 text-[15px] transition-colors ${className}`}
    >
      <CalendarDays className="h-4 w-4" strokeWidth={1.75} />
      {label}
    </button>
  );
}
