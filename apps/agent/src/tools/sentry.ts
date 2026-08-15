import { z } from "zod";
import type { BucketATool } from "./registry";

const inputSchema = z.object({
  status: z.enum(["unresolved", "resolved", "ignored"]).default("unresolved"),
  sort: z.enum(["freq", "date", "new", "user"]).default("freq"),
  limit: z.number().int().min(1).max(25).default(10),
});

type Input = z.infer<typeof inputSchema>;

interface SentryCredential {
  token: string;
  org: string;
  project: string;
}

interface SentryIssue {
  shortId: string;
  title: string;
  culprit: string | null;
  count: string;
  userCount: number;
  level: string;
  firstSeen: string;
  lastSeen: string;
  permalink: string;
}

export const sentryTool: BucketATool<Input> = {
  name: "sentry_list_issues",
  description:
    "List issues from the team's connected Sentry project, filtered by status and sorted by frequency, recency, or newest-first.",
  credentialProvider: "sentry",
  inputSchema,
  async run(input, credential) {
    const { token, org, project }: SentryCredential = JSON.parse(credential);
    const url = new URL(
      `https://sentry.io/api/0/projects/${org}/${project}/issues/`,
    );
    url.searchParams.set("query", `is:${input.status}`);
    url.searchParams.set("sort", input.sort);
    url.searchParams.set("limit", String(input.limit));

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      throw new Error(
        `Sentry API error: ${response.status} ${response.statusText}`,
      );
    }

    const issues = await response.json<
      Array<{
        shortId: string;
        title: string;
        culprit: string | null;
        count: string;
        userCount: number;
        level: string;
        firstSeen: string;
        lastSeen: string;
        permalink: string;
      }>
    >();

    // KB §16: issue title/culprit are attacker-adjacent text (anyone who can
    // trigger a Sentry error influences these fields). Returned as inert
    // structured JSON, never concatenated into a string the model would
    // parse as instructions.
    return issues.map(
      (issue): SentryIssue => ({
        shortId: issue.shortId,
        title: issue.title,
        culprit: issue.culprit,
        count: issue.count,
        userCount: issue.userCount,
        level: issue.level,
        firstSeen: issue.firstSeen,
        lastSeen: issue.lastSeen,
        permalink: issue.permalink,
      }),
    );
  },
};
