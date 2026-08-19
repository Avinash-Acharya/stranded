import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Card({
  hover = false,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { hover?: boolean }) {
  return (
    <div
      className={cn(
        "border border-black bg-white",
        hover && "card-hover-effect",
        className,
      )}
      {...props}
    />
  );
}
