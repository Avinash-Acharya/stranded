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
//   outline   a secondary action: a card-surfaced button with a hairline
//             edge. It was the hollowed-out version of the primary slab
//             (2px --foreground, inverting on hover) until 19 Sep 2026, which
//             at form density put a heavy black outline on every Cancel in
//             the product and made the secondary action as loud as the one it
//             sat beside.
//   subtle    a tertiary action that still needs to look like a control
//   ghost     inline/toolbar actions with no chrome until hover
//   danger    destructive, and never the default variant of anything
const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap",
    // Sans, sentence case, at a size a person reads rather than decodes.
    // This was mono uppercase at 14px with 32px of horizontal padding, which
    // is a landing-page CTA - and it is what "Save changes" rendered as on
    // every settings form in the app.
    "rounded-md border text-[13px] font-medium",
    "transition-colors duration-200 active:translate-y-px",
    "disabled:pointer-events-none disabled:opacity-50",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground border-primary shadow-raise hover:opacity-85",
        outline:
          "border-border bg-card text-foreground shadow-raise hover:bg-muted",
        subtle: "border-border bg-muted text-foreground hover:bg-elevated",
        ghost: "border-transparent bg-transparent text-muted-foreground hover:text-foreground",
        danger:
          "border-err-line bg-err-soft text-err hover:bg-destructive hover:border-destructive hover:text-white",
      },
      size: {
        default: "px-3.5 py-2",
        sm: "px-3 py-1.5 text-[12px]",
        icon: "h-8 w-8 p-0",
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
