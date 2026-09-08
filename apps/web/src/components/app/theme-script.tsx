const THEME_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem("stranded-theme");
    var dark = stored === "dark";
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) {}
})();
`;

// Runs synchronously, before the app hydrates, so the .dark class (light is
// the default - see ThemeToggle) is already correct on <html> before first
// paint. Without this, a returning visitor who chose dark would see one
// frame of light, then snap to dark once React mounts and reads
// localStorage itself.
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
