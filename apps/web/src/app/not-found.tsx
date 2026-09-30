import { AuthShell } from "@/components/app/auth-shell";
import { LinkButton } from "@/components/ui/button";
import { DIRECTORY_LINKED } from "@/lib/features";

// Next's own 404 carries an inline `body{background:#fff}`, so without this
// file every unknown address and every `notFound()` - a mistyped agent URL,
// a deleted listing - rendered as a bare white page in a dark-by-default app.
export default function NotFound() {
  return (
    <AuthShell
      crossLinkHref={DIRECTORY_LINKED ? "/directory" : "/"}
      crossLinkLabel={DIRECTORY_LINKED ? "Find agents" : "Home"}
    >
      <h1 className="text-[20px] font-semibold tracking-tight">Nothing here</h1>
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
        This address does not lead to a page or an agent. It may have been mistyped, or the agent
        behind it was taken down.
      </p>
      <div className="mt-6 flex gap-2">
        <LinkButton href="/">Go home</LinkButton>
        {DIRECTORY_LINKED && (
          <LinkButton href="/directory" variant="outline">
            Find agents
          </LinkButton>
        )}
      </div>
    </AuthShell>
  );
}
