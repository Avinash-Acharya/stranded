const THEME_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem("stranded-theme");
    var dark = stored === "dark";
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) {}
})();
`;

// Runs synchronously, before the app hydrates, so the .dark class is
// already correct on <html> before first paint. Without this, a visitor who
// picked dark would see one frame of light, then snap to dark once React
// mounts and reads localStorage itself.
//
// Light is the default (owner, 27 Sep 2026; dark was the default from
// 21 Sep 2026 until then): only an explicit stored "dark" opts in, so a first
// visit - which stores nothing at all - lands on light.
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
