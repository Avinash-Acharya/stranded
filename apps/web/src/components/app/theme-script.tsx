const THEME_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem("stranded-theme");
    var dark = stored !== "light";
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) {}
})();
`;

// Runs synchronously, before the app hydrates, so the .dark class (dark is
// the default as of 21 Sep 2026 - only an explicit "light" opts out) is
// already correct on <html> before first paint. Without this, every visitor
// would see one frame of light, then snap to dark once React mounts and
// reads localStorage itself.
//
// Note the polarity: the stored value is checked for "light", not for
// "dark". A first visit stores nothing at all, and treating an absent value
// as "not dark" is exactly what made light the default before.
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
