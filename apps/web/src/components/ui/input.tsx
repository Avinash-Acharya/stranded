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
// Now: the same 2px rule, but drawn in --input (a dimmed foreground) rather
// than at full strength, on --sunken - a surface a step *below* the card it
// sits in, which is what makes a field read as something you type into
// rather than as another panel. Focus takes the border to full foreground,
// so the loud state is the one that means something.
const field = [
  "w-full rounded-md border-2 border-input bg-sunken px-3 py-2",
  "font-mono text-[13px] text-foreground placeholder:text-muted-foreground/70",
  "outline-none transition-colors duration-150",
  "hover:border-foreground/70 focus:border-foreground",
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
      <span className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      {children}
      {hint && (
        <span className="mt-1.5 block font-mono text-[11px] leading-relaxed text-muted-foreground">
          {hint}
        </span>
      )}
    </label>
  );
}
