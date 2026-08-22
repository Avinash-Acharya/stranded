import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // See src/testing/cloudflare-sockets-stub.ts for why this exists.
      "cloudflare:sockets": path.resolve(__dirname, "src/testing/cloudflare-sockets-stub.ts"),
    },
  },
});
