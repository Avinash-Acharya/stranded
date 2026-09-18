import type {
  InputHTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

// Fields were a 2px hard border on a card-coloured background with square
// corners, which in dark mode meant a bright rectangle outline round every
// input on the page - loud when idle and no louder when focused, so nothing
// told you where the cursor was.
//
// Now: a hairline on --sunken, a surface a step *below* the card it sits in,
// which is what makes a field read as something you type into rather than as
// another panel. Focus takes the border to full foreground, so the loud state
// is the one that means something.
//
// TWO CHANGES ON 19 Sep 2026. The rule went 2px -> 1px, for the reason every
// other 2px rule in the app did (globals.css's header note). And the VALUE is
// sans now: a field was rendering what people type in JetBrains Mono, so a
// team name, an agent's instructions and a support email were all set in a
// typeface this system reserves for ids and codes. Where the value genuinely
// is a token - an API key, a webhook secret - the call site asks for mono.
const field = [
  "w-full rounded-md border border-border bg-sunken px-3 py-2",
  "text-[13px] text-foreground placeholder:text-muted-foreground/70",
  "outline-none transition-colors duration-150",
  "hover:border-input focus:border-foreground",
  "focus-visible:outline-none",
  "disabled:cursor-not-allowed disabled:opacity-50",
].join(" ");

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, className)} {...props} />;
}

// The agent edit page's multi-line fields (instructions/prompt). Not a new
// visual pattern, the same one applied to a taller field.
export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(field, "leading-relaxed", className)} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(field, "cursor-pointer", className)} {...props} />;
}

export function Field({
  label,
  hint,
  children,
  className,
  ...props
}: LabelHTMLAttributes<HTMLLabelElement> & {
  label: ReactNode;
  // Was: every form that needed a note under a field wrote its own <p>, at
  // whatever size that page happened to use. One place, one size.
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className={cn("block", className)} {...props}>
      <span className="mb-1.5 block text-[12px] font-medium text-foreground">
        {label}
      </span>
      {children}
      {hint && (
        <span className="mt-1.5 block text-[13px] leading-relaxed text-muted-foreground">
          {hint}
        </span>
      )}
    </label>
  );
}
