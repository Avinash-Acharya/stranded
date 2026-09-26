// ONE LAYOUT FOR EVERY EMAIL WE SEND (26 Sep 2026). Until this, each sender
// wrote its own two-line <p> and the mail arrived as a bare link with no
// mark, no button and no word on why it was sent.
//
// HEX COLOURS, INLINE, ON PURPOSE. Mail clients strip <style> blocks and know
// nothing of the app's CSS tokens, so the design system's "tokens only" rule
// cannot apply here. Table layout for the same reason: Outlook still renders
// with Word. The logo is a PNG (`public/email-logo.png`, drawn from
// `public/logo.svg`) because Gmail and Outlook do not show SVG. It sits on its
// own white tile, so it stays visible when a client darkens the message.
//
// NO UNSUBSCRIBE LINK, and that is correct rather than missing. Everything
// sent through here is transactional: the verify and reset links, and the two
// CRITICAL notifications (lib/notifications.ts). Unsubscribe rules (CAN-SPAM,
// Gmail and Yahoo's bulk-sender one-click rule) are for commercial mail. Each
// email instead says why it was sent. The day a newsletter or any promotional
// mail goes out, it needs a List-Unsubscribe header and a link in the same
// commit.

export type EmailContent = {
  heading: string;
  lines: string[];
  action?: { label: string; url: string };
  /** Why this person got it, in one sentence. Shown in the footer. */
  reason: string;
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** `siteUrl` is this deployment's origin (BETTER_AUTH_URL), so a preview mail
 *  loads preview's logo. */
export function renderEmail(siteUrl: string, content: EmailContent): { html: string; text: string } {
  const { heading, lines, action, reason } = content;
  const home = siteUrl.replace(/^https?:\/\//, "");
  const cell = (style: string, inner: string) => `<tr><td style="${style}">${inner}</td></tr>`;
  const body = lines
    .filter((l) => l.trim().length > 0)
    .map((l) => cell(`padding:12px 32px 0;font-family:${FONT};font-size:15px;line-height:24px;color:#3f3f46;`, esc(l)))
    .join("");
  const button = action
    ? cell(
        "padding:24px 32px 0;",
        `<a href="${esc(action.url)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-family:${FONT};font-size:14px;font-weight:600;line-height:20px;padding:12px 20px;border-radius:6px;">${esc(action.label)}</a>`,
      ) +
      cell(
        `padding:16px 32px 0;font-family:${FONT};font-size:12px;line-height:18px;color:#71717a;word-break:break-all;`,
        `Or paste this link into your browser:<br><a href="${esc(action.url)}" style="color:#71717a;">${esc(action.url)}</a>`,
      )
    : "";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(heading)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f4f5;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;">
${cell("padding:32px 32px 0;", `<img src="${esc(siteUrl)}/email-logo.png" width="48" height="48" alt="Stranded" style="display:block;border:0;border-radius:8px;">`)}
${cell(`padding:24px 32px 0;font-family:${FONT};font-size:20px;line-height:28px;font-weight:600;color:#18181b;`, esc(heading))}
${body}
${button}
${cell(`padding:32px 32px 32px;font-family:${FONT};font-size:12px;line-height:18px;color:#71717a;`, `${esc(reason)}<br><a href="${esc(siteUrl)}" style="color:#71717a;">Stranded</a> &middot; ${esc(home)}`)}
</table>
</td></tr></table>
</body></html>`;

  const text = [
    heading,
    ...lines.filter((l) => l.trim().length > 0),
    ...(action ? [`${action.label}: ${action.url}`] : []),
    `--\n${reason}\nStranded - ${siteUrl}`,
  ].join("\n\n");

  return { html, text };
}
