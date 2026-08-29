"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "stranded-theme";

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem(STORAGE_KEY, dark ? "dark" : "light");
  } catch {
    // Best-effort - a blocked/full localStorage just means the choice
    // doesn't persist across reloads, same tradeoff every other page here
    // already accepts for its own best-effort writes.
  }
}

// Dark is the default (ThemeScript sets the class before first paint) -
// this button only ever flips a class that's already there, it doesn't own
// the initial decision. Starts rendered as "dark" to match the server-sent
// markup and ThemeScript's own default; the effect below corrects it to
// whatever ThemeScript actually landed on (a returning visitor who picked
// light) before the user can see or interact with it.
export function ThemeToggle({ className }: { className?: string }) {
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = !isDark;
    setIsDark(next);
    applyTheme(next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(
        "flex w-full items-center justify-between gap-2 border-2 border-foreground px-3 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors hover:bg-foreground hover:text-background",
        className,
      )}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span>{isDark ? "Dark mode" : "Light mode"}</span>
      {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
    </button>
  );
}
