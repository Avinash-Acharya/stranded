import type { InputHTMLAttributes, LabelHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "w-full border-2 border-black bg-white px-3 py-2 font-mono text-sm outline-none",
        "focus-visible:ring-2 focus-visible:ring-black/60 focus-visible:ring-offset-2",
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
        "w-full border-2 border-black bg-white px-3 py-2 font-mono text-sm outline-none",
        "focus-visible:ring-2 focus-visible:ring-black/60 focus-visible:ring-offset-2",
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
      <span className="mb-1 block font-mono text-[10px] uppercase tracking-widest text-gray-500">
        {label}
      </span>
      {children}
    </label>
  );
}
