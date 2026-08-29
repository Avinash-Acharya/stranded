import type {
  InputHTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "w-full border-2 border-input bg-card px-3 py-2 font-mono text-sm text-foreground outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

// Task 6 of the onboarding redesign: the agent edit page's first multi-line
// field (instructions/prompt) - same border/font/focus treatment as Input
// above, just a `<textarea>` element. Not a new visual pattern, the same one
// applied to a taller field.
export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full border-2 border-input bg-card px-3 py-2 font-mono text-sm text-foreground outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "w-full border-2 border-input bg-card px-3 py-2 font-mono text-sm text-foreground outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2",
        className,
      )}
      {...props}
    />
  );
}

export function Field({
  label,
  children,
  className,
  ...props
}: LabelHTMLAttributes<HTMLLabelElement> & { label: ReactNode; children: ReactNode }) {
  return (
    <label className={cn("block", className)} {...props}>
      <span className="mb-1 block font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}
