import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Tone = "ok" | "wait" | "err" | "neutral";

const tones: Record<Tone, string> = {
  ok: "border-green-700 text-green-700",
  wait: "border-amber-600 text-amber-600",
  err: "border-red-700 text-red-700",
  neutral: "border-black text-black",
};

export function Badge({
  tone = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-block border-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
