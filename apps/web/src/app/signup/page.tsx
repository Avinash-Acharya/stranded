import { Suspense } from "react";
import SignupClient from "./signup-client";

// useSearchParams() requires a Suspense boundary for static prerendering
// (https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout).
export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupClient />
    </Suspense>
  );
}
