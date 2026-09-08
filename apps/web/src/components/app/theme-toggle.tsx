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

// Light is the default (ThemeScript sets the class before first paint) -
// this button only ever flips a class that's already there, it doesn't own
// the initial decision. Starts rendered as "light" to match the server-sent
// markup and ThemeScript's own default; the effect below corrects it to
// whatever ThemeScript actually landed on (a returning visitor who picked
// dark) before the user can see or interact with it.
export function ThemeToggle({ className }: { className?: string }) {
  const [isDark, setIsDark] = useState(false);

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
        "flex w-full items-center justify-between gap-2 rounded-md border-2 border-foreground px-3 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors hover:bg-foreground hover:text-background",
        className,
      )}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span>{isDark ? "Dark mode" : "Light mode"}</span>
      {isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
    </button>
  );
}

/**
 * The same switch, as a bare icon.
 *
 * The sidebar's labelled version needs a sidebar to live in; the landing
 * page, the auth screens and the feedback board have no sidebar, and were
 * the pages left with no way to change theme at all. Deliberately unstyled
 * for color: it inherits `currentColor`, so it works inside the navbar's
 * `mix-blend-difference` layer (where any explicit color would be wrong for
 * half the page) as readily as on a plain background.
 */
export function ThemeToggleIcon({ className }: { className?: string }) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        const next = !isDark;
        setIsDark(next);
        applyTheme(next);
      }}
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-md transition-opacity duration-200 hover:opacity-60",
        className,
      )}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {isDark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </button>
  );
}
