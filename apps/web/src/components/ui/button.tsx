import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react";
import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// The inverted near-black/near-white slab is the primary action and stays
// that way - it is the loudest thing the design system owns, and handing
// that job to a coloured brand fill was tried and rejected.
//
// What changed: corners take the global 4px radius, the press gets a 1px
// nudge so a click feels like one, and two variants were added for jobs
// call sites were already doing by hand with a className override.
//
//   default   the one primary action on a view
//   outline   a secondary action, the hollowed-out version of the same slab
//   subtle    a tertiary action that still needs to look like a control
//   ghost     inline/toolbar actions with no chrome until hover
//   danger    destructive, and never the default variant of anything
const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap",
    "rounded-md border font-mono uppercase tracking-widest",
    "transition-colors duration-200 active:translate-y-px",
    "disabled:pointer-events-none disabled:opacity-50",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground border-primary hover:opacity-85",
        outline:
          "bg-transparent border-foreground text-foreground hover:bg-foreground hover:text-background",
        subtle: "border-border bg-muted text-foreground hover:bg-elevated",
        ghost: "border-transparent bg-transparent text-muted-foreground hover:text-foreground",
        danger:
          "border-err-line bg-err-soft text-err hover:bg-destructive hover:border-destructive hover:text-white",
      },
      size: {
        default: "px-8 py-4 text-sm",
        sm: "px-4 py-2 text-xs",
        icon: "h-9 w-9 p-0 text-xs",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type Props = VariantProps<typeof buttonVariants>;

export function Button({
  variant,
  size,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & Props) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function LinkButton({
  variant,
  size,
  className,
  href,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & Props & { href: string }) {
  return (
    <Link href={href} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

export { buttonVariants };
