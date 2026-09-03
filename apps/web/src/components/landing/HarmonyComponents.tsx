"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export function useReveal() {
  const [isVisible, setIsVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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
 * Three concentric rippling rings behind hero content.
 * `tone` picks the ring color: "onLight" for the page canvas, "onDark" for the
 * inverted closing band.
 */
export function GeometricBg({ tone = "onLight" }: { tone?: "onLight" | "onDark" }) {
  const rings =
    tone === "onDark"
      ? ["border-band-foreground/[0.14]", "border-band-foreground/[0.10]", "border-band-foreground/[0.07]"]
      : ["border-ink/10", "border-ink/[0.08]", "border-ink/5"];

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
