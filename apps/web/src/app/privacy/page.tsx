import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Privacy Policy — Stranded",
  description: "How Stranded collects, uses, and protects your data.",
};

export default function PrivacyPolicyPage() {
  const { productName, siteUrl, supportEmail, legalEmail, legalEntityName } = LEGAL_CONFIG;

  return (
    <LegalShell eyebrow="Legal" title="Privacy Policy" updated="August 27, 2026">
      <p>
        <strong>This is a template, not legal advice.</strong> It was drafted to describe how{" "}
        {productName} actually works today; it has not been reviewed by a lawyer. Have counsel
        review it — and fill in the bracketed placeholders in{" "}
        <code>src/lib/legal-config.ts</code> — before relying on it for a live product.
      </p>

      <p>
        {legalEntityName} (&ldquo;{productName}&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) operates{" "}
        <Link href={siteUrl}>{siteUrl}</Link> and the connected agent infrastructure
        (together, the &ldquo;Service&rdquo;). This policy explains what personal information
        we collect, why, and the choices you have.
      </p>

      <h2>1. Information We Collect</h2>
      <p>We collect information in three ways:</p>
      <ul>
        <li>
          <strong>Account information.</strong> Sign-in is Google-only. When you sign in we
          receive your name, email address, and profile picture from Google. Creating or
          joining a team also creates organization membership records (role, team name).
        </li>
        <li>
          <strong>Content you provide.</strong> Chat messages, agent configuration, memory
          entries your team saves, and any third-party API keys or OAuth tokens you connect so
          your agents can use your own tools. Connected credentials are encrypted at rest with
          per-team envelope encryption and are never shared across teams.
        </li>
        <li>
          <strong>Usage data.</strong> We use{" "}
          <Link href="https://posthog.com/privacy" target="_blank" rel="noreferrer">
            PostHog
          </Link>{" "}
          for product analytics — page views, feature usage, device and browser information —
          to understand how the Service is used and to fix problems.
        </li>
      </ul>

      <h2>2. How We Use Information</h2>
      <ul>
        <li>To operate, maintain, and secure the Service, including your team&rsquo;s shared
          memory and background agent execution.</li>
        <li>To send transactional email (e.g. team invitations) through Cloudflare&rsquo;s
          email infrastructure.</li>
        <li>To process subscription payments through Dodo Payments, our payment processor.</li>
        <li>To understand product usage and improve the Service, via PostHog analytics.</li>
        <li>To communicate with you about your account or respond to support requests.</li>
      </ul>

      <h2>3. How We Share Information</h2>
      <p>
        We do not sell or rent your personal information. We share information only with:
      </p>
      <ul>
        <li>
          <strong>Service providers</strong> who process data on our behalf: Cloudflare
          (hosting, storage, email delivery), Google (authentication), PostHog (analytics), and
          Dodo Payments (billing).
        </li>
        <li>
          <strong>Third parties you connect yourself</strong> — if you paste an API key or
          authorize an OAuth app so an agent can use an outside tool, that tool provider
          receives the data you send through it. That is your instruction to us, not something
          we initiate.
        </li>
        <li>If required by law, or to protect the rights, safety, or property of {productName}
          or our users.</li>
      </ul>

      <h2>4. Where Data Is Stored</h2>
      <p>
        The Service runs on Cloudflare&rsquo;s network. Account and billing records live in a
        control-plane database; your team&rsquo;s chat history, memory, and agent state live in
        storage isolated per team; skill documents and archives live in object storage. Data
        belonging to one team is never readable by another team.
      </p>

      <h2>5. Data Retention</h2>
      <p>
        We retain your information for as long as your account or team is active. If you delete
        your account or your team is offboarded, we delete or anonymize your data within a
        reasonable period, except where we must retain records to comply with law or resolve
        disputes.
      </p>

      <h2>6. Your Rights</h2>
      <p>
        Depending on where you live, you may have the right to access, correct, export, or
        delete your personal information, or to object to or restrict certain processing. To
        exercise any of these rights, contact us at{" "}
        <a href={`mailto:${legalEmail}`}>{legalEmail}</a> or visit{" "}
        <Link href="/contact">our contact page</Link>.
      </p>

      <h2>7. GDPR — European Users</h2>
      <p>
        If you are located in the European Economic Area, our legal bases for processing are:
        performance of a contract (running the Service you signed up for), our legitimate
        interests (security, product improvement), and consent (analytics, where required). You
        additionally have the right to data portability and to lodge a complaint with your
        local data protection authority. Where we transfer data outside the EEA, we rely on
        Cloudflare&rsquo;s and our other providers&rsquo; standard contractual safeguards.
      </p>

      <h2>8. CCPA / CPRA — California Residents</h2>
      <p>
        If you are a California resident, you have the right to know what personal information
        we collect, to request deletion or correction of it, and to opt out of the
        &ldquo;sale&rdquo; or &ldquo;sharing&rdquo; of personal information. We do not sell or
        share your personal information for cross-context behavioral advertising. We will not
        discriminate against you for exercising any of these rights.
      </p>

      <h2>9. Children&rsquo;s Privacy</h2>
      <p>
        The Service is intended for business use and is not directed at children. We do not
        knowingly collect personal information from anyone under 13. If you believe a child has
        provided us with personal information, contact us and we will delete it.
      </p>

      <h2>10. Cookies</h2>
      <p>
        We use a session cookie to keep you signed in and, where analytics are enabled, cookies
        or local storage set by PostHog to distinguish visitors. You can control cookies through
        your browser settings; disabling them may affect sign-in.
      </p>

      <h2>11. Changes to This Policy</h2>
      <p>
        We may update this policy as the Service changes. We will update the &ldquo;Last
        updated&rdquo; date above and, for material changes, provide additional notice.
      </p>

      <h2>12. Contact Us</h2>
      <p>
        Questions about this policy? Email{" "}
        <a href={`mailto:${legalEmail}`}>{legalEmail}</a> or use{" "}
        <Link href="/contact">the contact page</Link>.
      </p>
      <p className="text-sm text-muted-foreground">
        General support: <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
      </p>
    </LegalShell>
  );
}
