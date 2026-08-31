import { getCloudflareContext } from "@opennextjs/cloudflare";
import { FeedbackBoard } from "./feedback-board";

// The board lives on its own hostname (feedback.stranded.page) - this path is
// what next.config.ts's host rewrite points that host at, and is not meant
// to be
// linked directly (on the app's host, /feedback redirects out to the
// subdomain). It stays a real path so `next dev`, which has no such
// subdomain, can still reach it.
//
// A server component only so it can read the app's base URL out of the
// binding: every link back into the product has to be absolute, because from
// this hostname a bare "/login" would resolve to feedback.stranded.page/login.
export default async function FeedbackPage() {
  const { env } = await getCloudflareContext({ async: true });
  return <FeedbackBoard appUrl={env.BETTER_AUTH_URL ?? ""} />;
}
