// OAuth from inside a chat (23 Sep 2026). A redirect would throw away the
// conversation, so the consent screen opens in a popup and the card polls for
// the connection instead. The popup is opened SYNCHRONOUSLY in the click and
// pointed at the vendor once the server hands back the URL - opening it after
// an await is what popup blockers refuse.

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
    if (popup.closed) return isConnected().catch(() => false);
  }
  return false;
}
