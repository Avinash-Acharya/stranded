import { Suspense } from "react";
import ChatClient from "./chat-client";

// useSearchParams() requires a Suspense boundary for static prerendering
// (https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout) - the
// same split accept-invite/page.tsx already uses. Needed here since Task 9
// of the onboarding redesign added `?agent=<name>` (open decision #19).
export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatClient />
    </Suspense>
  );
}
