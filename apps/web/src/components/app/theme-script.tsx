const THEME_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem("stranded-theme");
    var dark = stored ? stored === "dark" : true;
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) {}
})();
`;

// Runs synchronously, before the app hydrates, so the .dark class (dark is
// the default - see ThemeToggle) is already on <html> before first paint.
// Without this, the page would flash light for one frame on every load,
// then snap to dark once React mounts and reads localStorage itself.
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
