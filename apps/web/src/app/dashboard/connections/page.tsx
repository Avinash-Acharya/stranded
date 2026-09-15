import { Suspense } from "react";
import ConnectionsClient from "./connections-client";

// useSearchParams() requires a Suspense boundary for static prerendering
// (https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout) - this
// page reads `?connected=1`, which is how the agent Worker's OAuth callback
// tells it somebody has just come back from a consent screen.
export default function DashboardConnectionsPage() {
  return (
    <Suspense fallback={null}>
      <ConnectionsClient />
    </Suspense>
  );
}
