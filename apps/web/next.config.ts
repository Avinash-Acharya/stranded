import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {};

// Resolves real bindings (D1, secrets) from wrangler.jsonc / .dev.vars during
// `next dev`, not just in the built `.open-next` worker — without this, any
// route touching env.DB would 500 locally.
initOpenNextCloudflareForDev();

export default nextConfig;
