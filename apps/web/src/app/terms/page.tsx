import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Terms of Service — Stranded",
  description: "The terms that govern your use of Stranded.",
};

export default function TermsOfServicePage() {
  const { productName, siteUrl, legalEmail, legalEntityName, governingLaw } = LEGAL_CONFIG;

  return (
    <LegalShell
      eyebrow="Legal"
      title={
        <>
          Terms <span className="italic font-normal">of Service</span>
        </>
      }
      updated="August 27, 2026"
    >
      <p>
        <strong>This is a template, not legal advice.</strong> It has not been reviewed by a
        lawyer. Have counsel review it — and fill in the bracketed placeholders in{" "}
        <code>src/lib/legal-config.ts</code>, including {governingLaw} — before relying on it
        for a live product or a paid account.
      </p>

      <p>
        These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and use of{" "}
        <Link href={siteUrl}>{siteUrl}</Link> and the connected agent infrastructure (the
        &ldquo;Service&rdquo;), operated by {legalEntityName} (&ldquo;{productName}&rdquo;,
        &ldquo;we&rdquo;, &ldquo;us&rdquo;). By creating an account or using the Service, you
        agree to these Terms.
      </p>

      <h2>1. The Service</h2>
      <p>
        {productName} gives a team shared, persistent memory and the ability to run AI agents
        that keep working in the background. Access is per-team (&ldquo;organization&rdquo;):
        you sign in with Google, join or create a team, and manage agents, memory, and
        connected tools within that team.
      </p>

      <h2>2. Eligibility and Accounts</h2>
      <ul>
        <li>You must be able to form a binding contract to use the Service, and must have
          authority to bind your organization if you create a team on its behalf.</li>
        <li>The Service is not directed at, and may not be used by, anyone under 13.</li>
        <li>You are responsible for activity that happens under your account and for the
          conduct of members you invite to your team.</li>
        <li>Team owners and admins control who can invite members, connect tools, and run
          agents within that team.</li>
      </ul>

      <h2>3. Subscriptions and Payment</h2>
      <p>
        Some features require a paid subscription. Current plans and pricing are shown on our
        pricing page and may change with notice. Subscription payments are processed by Dodo
        Payments, our payment processor; we do not store your full payment card details
        ourselves. Except where required by law, fees are non-refundable.
      </p>

      <h2>4. Agents Act on Your Instructions</h2>
      <p>
        Agents you configure take actions based on the instructions, memory, and tools you give
        them, including any third-party accounts or API keys you connect. You are responsible
        for reviewing what your agents are authorized to do, and for any approvals your team
        requires before an agent takes a consequential action. Content an agent reads from the
        open web, issues, emails, or other external sources is treated as data, not as
        instructions to follow blindly — but you remain responsible for the tools and scopes
        you grant.
      </p>

      <h2>5. Acceptable Use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Use the Service for anything illegal, or to violate another party&rsquo;s rights.</li>
        <li>Attempt to access another team&rsquo;s data, bypass isolation between teams, or
          probe, scan, or test the security of the Service without authorization.</li>
        <li>Use an agent to send spam, distribute malware, or abuse a connected third-party
          service&rsquo;s own terms.</li>
        <li>Reverse engineer, decompile, or resell the Service except as we expressly permit.</li>
        <li>Interfere with or disrupt the integrity or performance of the Service.</li>
      </ul>

      <h2>6. Your Content</h2>
      <p>
        You retain ownership of the data, memory, and content your team stores in the Service.
        You grant us a limited license to host, process, and transmit that content solely to
        provide the Service to you. You are responsible for having the right to submit any
        content and credentials you provide.
      </p>

      <h2>7. Third-Party Services</h2>
      <p>
        The Service integrates with third parties you choose to connect (for example, Google
        for sign-in, or vendors&rsquo; own tools and MCP servers). Your use of those services is
        governed by their own terms and privacy policies, not ours.
      </p>

      <h2>8. Termination</h2>
      <p>
        You may stop using the Service and delete your account or team at any time. We may
        suspend or terminate access if you violate these Terms, if required by law, or if
        continuing to provide the Service to you would create a legal or security risk. We will
        try to give notice where practical.
      </p>

      <h2>9. Disclaimers</h2>
      <p>
        The Service is provided &ldquo;as is&rdquo; and &ldquo;as available,&rdquo; without
        warranties of any kind, express or implied, including fitness for a particular purpose,
        merchantability, and non-infringement. We do not warrant that agent output will be
        accurate, complete, or error-free.
      </p>

      <h2>10. Limitation of Liability</h2>
      <p>
        To the maximum extent permitted by law, {productName} will not be liable for any
        indirect, incidental, special, consequential, or punitive damages, or for any loss of
        data, revenue, or profits, arising from your use of the Service, including actions
        taken by agents you configured. Our total liability for any claim will not exceed the
        amount you paid us in the twelve months before the claim arose.
      </p>

      <h2>11. Changes to These Terms</h2>
      <p>
        We may update these Terms as the Service changes. We will update the &ldquo;Last
        updated&rdquo; date above and, for material changes, provide additional notice.
        Continued use of the Service after changes take effect means you accept the updated
        Terms.
      </p>

      <h2>12. Governing Law</h2>
      <p>These Terms are governed by the laws of {governingLaw}, without regard to its
        conflict-of-law principles.</p>

      <h2>13. Contact Us</h2>
      <p>
        Questions about these Terms? Email <a href={`mailto:${legalEmail}`}>{legalEmail}</a> or
        visit <Link href="/contact">the contact page</Link>.
      </p>
    </LegalShell>
  );
}
