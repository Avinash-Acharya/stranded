import type { Metadata } from "next";
import { Suspense } from "react";
import SignupClient from "./signup-client";

export const metadata: Metadata = {
  title: "Sign up — Stranded",
  description:
    "Create a Stranded account and build your first vertical AI agent: your model key, your tools, your pricing.",
  alternates: { canonical: "/signup" },
};

// useSearchParams() requires a Suspense boundary for static prerendering
// (https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout).
export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupClient />
    </Suspense>
  );
}
