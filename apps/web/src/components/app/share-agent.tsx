"use client";

import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

// SHARING AN AGENT'S PAGE (25 Sep 2026). A builder's customers come from the
// builder's own audience, not from our directory (the "print on demand"
// pitch on the landing page), so the link to the agent's page is the thing
// they most need to hand out. Plain share URLs, no SDKs and no tracking
// pixels: each network's own "share this link" address, opened in a new tab.

type ShareProps = {
  /** Absolute URL of the agent's public page. */
  url: string;
  /** Short line that goes with the link in a post. */
  text: string;
  /** The page's social card, shown so the builder sees what the post will look like. */
  imageSrc?: string;
};

export function shareTargets(url: string, text: string): { label: string; href: string }[] {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return [
    { label: "X", href: `https://x.com/intent/post?text=${t}&url=${u}` },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
    { label: "Reddit", href: `https://www.reddit.com/submit?url=${u}&title=${t}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { label: "Email", href: `mailto:?subject=${t}&body=${encodeURIComponent(`${text}\n\n${url}`)}` },
  ];
}

/** The card, the link with a copy button, and one button per network. */
export function SharePanel({ url, text, imageSrc }: ShareProps) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-4">
      {imageSrc && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageSrc}
          alt="The card people see when this link is posted"
          width={1200}
          height={630}
          className="aspect-[1200/630] w-full rounded-md border border-border bg-sunken"
        />
      )}
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-sunken px-3 py-2 font-mono text-[12px]">
          {url}
        </code>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            navigator.clipboard.writeText(url).then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {shareTargets(url, text).map((target) => (
          <a
            key={target.label}
            href={target.href}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-border px-3 py-2 text-center text-[13px] hover:bg-sunken"
          >
            {target.label}
          </a>
        ))}
      </div>
    </div>
  );
}

export function ShareModal({
  open,
  onClose,
  title,
  description,
  ...props
}: ShareProps & { open: boolean; onClose: () => void; title: string; description?: string }) {
  return (
    <Modal open={open} onClose={onClose} title={title} description={description}>
      <SharePanel {...props} />
    </Modal>
  );
}

/** "Share" on the public page. A phone gets its own share sheet; a desktop
 *  gets the panel above. */
export function ShareButton({ label = "Share", ...props }: ShareProps & { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
          if (coarse && typeof navigator.share === "function") {
            navigator.share({ url: props.url, text: props.text }).catch(() => {});
            return;
          }
          setOpen(true);
        }}
      >
        <Share2 className="h-3.5 w-3.5" />
        {label}
      </Button>
      <ShareModal open={open} onClose={() => setOpen(false)} title="Share this agent" {...props} />
    </>
  );
}
