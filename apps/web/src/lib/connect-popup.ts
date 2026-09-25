// OAuth from inside a chat (23 Sep 2026). A redirect would throw away the
// conversation, so the consent screen opens in a popup and the card polls for
// the connection instead. The popup is opened SYNCHRONOUSLY in the click and
// pointed at the vendor once the server hands back the URL - opening it after
// an await is what popup blockers refuse.

/**
 * Closes the popup the moment the vendor's callback lands in it (25 Sep 2026).
 * The callback redirects to one of our pages with `?connected=1` or `?error=`,
 * and until the card's next poll noticed, that page rendered inside the small
 * window - or stayed there, whenever the poll never saw the connection. An
 * inline script in <head>, so the page never paints in the popup. Keyed on the
 * window NAME, which survives the trip through the vendor: a blocked popup
 * falls back to the whole tab, which has no name and is left alone.
 */
export const POPUP_CLOSE_SCRIPT = `(function(){try{if(window.name==="stranded-connect"&&/[?&](connected|error)=/.test(location.search))window.close();}catch(e){}})();`;

/** Open an empty popup now, while we are still inside the click. */
export function openBlankPopup(): Window | null {
  const w = 520;
  const h = 680;
  const left = Math.max(0, (window.screenX ?? 0) + (window.outerWidth - w) / 2);
  const top = Math.max(0, (window.screenY ?? 0) + (window.outerHeight - h) / 2);
  return window.open("about:blank", "stranded-connect", `width=${w},height=${h},left=${left},top=${top}`);
}

/**
 * Send the popup to `authUrl` (or the whole tab, if the popup was blocked),
 * then poll `isConnected` until it says yes, the popup closes, or ten minutes
 * pass. Resolves true when connected.
 */
export async function runOAuthPopup(
  popup: Window | null,
  authUrl: string,
  isConnected: () => Promise<boolean>,
): Promise<boolean> {
  if (!popup || popup.closed) {
    window.location.href = authUrl;
    return false;
  }
  popup.location.href = authUrl;
  const started = Date.now();
  while (Date.now() - started < 10 * 60_000) {
    await new Promise((r) => setTimeout(r, 2500));
    if (await isConnected().catch(() => false)) {
      try {
        popup.close();
      } catch {}
      return true;
    }
    // One last look after the person closes it themselves - the callback
    // may have landed a moment before they did.
    // A few looks, not one: the popup now closes itself on landing
    // (POPUP_CLOSE_SCRIPT), which can be before the connection reads as live.
    if (popup.closed) {
      for (let i = 0; i < 4; i++) {
        if (await isConnected().catch(() => false)) return true;
        await new Promise((r) => setTimeout(r, 2500));
      }
      return false;
    }
  }
  return false;
}
