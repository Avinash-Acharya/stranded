import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Privacy Policy — Stranded",
  description: "How Stranded collects, uses, and protects your data.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPolicyPage() {
  const { productName, siteUrl, supportEmail, legalEmail, legalEntityName } = LEGAL_CONFIG;

  return (
    <LegalShell eyebrow="Legal" title="Privacy Policy" updated="September 27, 2026">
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
      <p>We collect information in seven ways:</p>
      <ul>
        <li>
          <strong>Account information.</strong> You sign in with Google or with an email
          and password. With Google we receive your name, email address, and profile picture;
          with a password we store your name, email address, and a one-way hash of the
          password, never the password itself. Creating an org also creates membership
          records (role, org name).
        </li>
        <li>
          <strong>Content you provide.</strong> Chat messages, agent configuration and
          instructions, memory entries your team saves, scheduled tasks, and any third-party
          API keys or OAuth tokens you connect so your agents can use your own tools.
          Connected credentials are encrypted at rest with per-team envelope encryption and
          are never shared across teams.
        </li>
        <li>
          <strong>Content that arrives at your agents.</strong> An agent can be given an email
          address, a webhook URL, or a connection to a Slack workspace. When it is, we receive
          and process whatever is sent to it — including messages written by people who are not{" "}
          {productName} users and have never agreed to this policy. That content is stored with
          your team&rsquo;s agent and is sent to the model provider you chose, exactly like
          anything you type yourself. <strong>You decide what to point at an agent, and telling
          those senders is your responsibility, not ours.</strong>
        </li>
        <li>
          <strong>Conversations with an agent someone else published.</strong> You can sign in
          with Google to use an agent built by another {productName} customer, without having a
          team of your own. If you do, we receive your name, email address and profile picture
          from Google, and we store your conversation with that agent so it is there when you
          come back. <strong>Your messages are sent to the model provider that builder chose,
          under that builder&rsquo;s own API key</strong> — so that provider sees what you write,
          and it is billed to the builder&rsquo;s account.{" "}
          <strong>
            {productName} does not show the builder what you said.
          </strong>{" "}
          Their own activity log records that a run happened, on which agent and whether it
          worked, and no message text at all; your conversation stays on your own copy of the
          agent, which no screen of theirs can open. What they can see is the shape of the usage:
          how many runs, how many errors, how many distinct people — never which person did what.
          They cannot export you as a contact, and the identifier we give them for you is specific
          to their team, so two builders cannot compare notes and work out that you are the same
          person. None of that is a promise about the agent itself: it is a program someone else
          wrote, it can be told to do things with what you tell it, and it answers using the
          builder&rsquo;s model account. Treat an agent the way you would treat any website run by
          a stranger, and do not send it passwords, card numbers, or anything you would not want
          its author to read.
        </li>
        <li>
          <strong>Accounts you connect so an agent can work on your behalf.</strong> An agent
          you use may ask you to sign in to a service of your own — a mailbox, a calendar, a
          code host. If you do, <strong>we store the access token that sign-in produces</strong>,
          encrypted at rest, so the agent can keep acting for you between conversations. It is
          scoped to you and to that one agent: the builder who published it never sees it, no
          other customer of the same agent can use it, and no other agent can either. We use it
          only to make the calls that agent makes while working for you. You can disconnect any
          of them from your dashboard, which deletes the access we stored — and because that
          only removes <em>our</em> copy, revoking {productName} from inside the service itself
          is always worth doing too.
        </li>
        <li>
          <strong>Which tools an agent used while working for you.</strong> When an agent uses a
          connected account on your behalf, we record the name of the tool it used, which agent
          used it, when, and whether it worked &mdash; and none of what it was given or what came
          back. You can read this on your own Activity page. It is kept for 30 days and then
          deleted. The builder does not get a per-person version of it.
        </li>
        <li>
          <strong>
            Accounts you connect to a builder&rsquo;s own connector, which we never hold.
          </strong>{" "}
          An agent can also reach a service through an MCP server its builder set up. There the
          sign-in happens between you and that server rather than between you and us:{" "}
          <strong>we never receive that access token</strong>, and we can neither see nor limit
          what the server does with it. Where the builder runs that server themselves, they hold
          a live grant to your account for as long as you leave it in place. Disconnecting inside
          {" "}{productName} stops us calling that server; it does not revoke what the server
          holds. Only the service&rsquo;s own settings page does that.
        </li>
        <li>
          <strong>Documents you load into an agent&rsquo;s knowledge base.</strong> You can give
          an agent reference material by pasting text, uploading a file, or pointing us at a
          URL, so it can search that material while it works. We store the text, and we send it
          to Cloudflare&rsquo;s AI platform to build a search index over it — that step runs on
          our own account, not on your model provider&rsquo;s. The material is then readable by
          everyone who can talk to that agent, <strong>including visitors on its public
          page</strong>, and passages from it are sent to the model provider you chose whenever
          the agent searches it. Load only material you have the right to use and are content
          for those people to see. Deleting a document removes both the text and its search
          index.
        </li>
        <li>
          <strong>Files you attach to a message.</strong> Where an operator has switched
          attachments on, you can add an image or a document to what you send an agent. An
          image is resized in your browser and travels inside the conversation. A document
          — a PDF, a spreadsheet, a Word file — is <strong>converted to text on our side
          before the agent reads it</strong>, which means the file itself passes through
          Cloudflare&rsquo;s AI platform on our own account, not on your model
          provider&rsquo;s. The text it produced is then part of that conversation and is
          sent to the model provider the operator chose, on every later turn it stays in
          view. We do not keep the original file, we do not add it to anyone&rsquo;s
          knowledge base, and no other customer of that operator can reach it. It is deleted
          with the conversation it is part of.
        </li>
        <li>
          <strong>Usage data.</strong> Product analytics — page views, feature usage, device
          and browser information — to understand how the Service is used and to fix problems.
        </li>
      </ul>
      <p>
        Two smaller collections sit outside any team. If you enter your email address on our
        landing page before signing up, we store that address (and your company name, if you
        give one) so we can contact you about the product. If you post on our feedback board,
        your post and your account&rsquo;s display name are visible to other signed-in users.
      </p>

      <h2>2. How We Use Information</h2>
      <ul>
        <li>To operate, maintain, and secure the Service, including background agent
          execution.</li>
        <li>To send a small number of critical emails through Cloudflare&rsquo;s email
          infrastructure - for example, that a team&rsquo;s agents have stopped because it ran
          out of credit. Everything else is shown only inside the Service. Renewals and receipts
          for an agent you pay for come from its operator&rsquo;s own payment processor, not
          from us.</li>
        <li>To measure model calls. Calls made on an operator&rsquo;s own model key pass through
          Cloudflare AI Gateway, which records their timing, token counts and cost against the
          team and agent - never the content of the conversation and never who you are.</li>
        <li>To understand product usage and improve the Service, via analytics.</li>
        <li>To communicate with you about your account or respond to support requests.</li>
        <li>To process payments, if and when you subscribe to a paid plan. No account is
          charged today — see section 4.</li>
      </ul>
      <p>
        We do not use your team&rsquo;s content to train any model. We hold no model of our own,
        and the provider you connect is governed by your agreement with them — see below.
      </p>

      <h2>3. Who Else Processes Your Data</h2>
      <p>
        We do not sell or rent your personal information. Running the Service does mean a small
        number of other companies handle some of it on our behalf. Each is limited to the
        purpose in the table, and each publishes its own privacy policy:
      </p>
      <div className="legal-table-scroll">
        <table>
          <thead>
            <tr>
              <th>Provider</th>
              <th>What it handles</th>
              <th>Their policy</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Cloudflare</td>
              <td>
                Hosting, and all storage — chat history, agent state and archives. Also inbound
                and outbound email, and AI Gateway metrics for model calls (no message content).
              </td>
              <td>
                <Link
                  href="https://www.cloudflare.com/privacypolicy/"
                  target="_blank"
                  rel="noreferrer"
                >
                  cloudflare.com/privacypolicy
                </Link>
              </td>
            </tr>
            <tr>
              <td>Google</td>
              <td>
                Authentication. We receive your name, email address and profile picture when
                you sign in.
              </td>
              <td>
                <Link
                  href="https://policies.google.com/privacy"
                  target="_blank"
                  rel="noreferrer"
                >
                  policies.google.com/privacy
                </Link>
              </td>
            </tr>
            <tr>
              <td>PostHog</td>
              <td>
                Product analytics — page views, feature usage, device and browser information.
                Page addresses are stripped before they are sent: invitation links, sign-in
                redirects and agent names never leave your browser. Our servers do tell PostHog
                which org and agent an event concerns, by its public address (the{" "}
                <code>/org/agent</code> part of a listing URL), and identify a customer only by
                an opaque id - never by email or name.{" "}
                <strong>Session recording runs only on our public pages</strong> (the home page
                and these legal pages) and is switched off on every screen inside the product,
                so no recording of your chats, memory or agent configuration is ever made. We
                do not send your email address or display name to PostHog.
              </td>
              <td>
                <Link href="https://posthog.com/privacy" target="_blank" rel="noreferrer">
                  posthog.com/privacy
                </Link>
              </td>
            </tr>
            <tr>
              <td>Google Analytics</td>
              <td>
                Visitor analytics <strong>on our public pages only</strong> — the home page, the
                blog, the docs, the FAQ, the directory and agent listings — to see which
                searches and links bring people here. It never reports anything from inside the
                product or your dashboard. Page addresses are sent without their query string. Google
                signals and ad personalisation are switched off.
              </td>
              <td>
                <Link
                  href="https://policies.google.com/privacy"
                  target="_blank"
                  rel="noreferrer"
                >
                  policies.google.com/privacy
                </Link>
              </td>
            </tr>
            <tr>
              <td>Dodo Payments</td>
              <td>
                Payment processing, if and when paid plans begin.{" "}
                <strong>Not active today</strong> — no account is charged, no payment details
                are collected, and nothing is currently sent to them.
              </td>
              <td>
                <Link
                  href="https://dodopayments.com/privacy-policy"
                  target="_blank"
                  rel="noreferrer"
                >
                  dodopayments.com/privacy-policy
                </Link>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>The model provider is your choice, and it sees the most</h3>
      <p>
        {productName} does not resell model usage and holds no model API key of its own. You
        connect your own account with one of the providers below, and from that point{" "}
        <strong>
          your prompts, your agent&rsquo;s instructions, the knowledge-base passages it
          retrieves, and the content of anything it reads are sent to that provider
        </strong>{" "}
        every time an agent runs. That is the single largest flow of your data anywhere in this
        product. It is governed by your agreement with them, including whatever they say about
        retention and training, and you can change or disconnect it at any time.
      </p>
      <div className="legal-table-scroll">
        <table>
          <thead>
            <tr>
              <th>If you connect</th>
              <th>Their policy</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Anthropic</td>
              <td>
                <Link
                  href="https://www.anthropic.com/legal/privacy"
                  target="_blank"
                  rel="noreferrer"
                >
                  anthropic.com/legal/privacy
                </Link>
              </td>
            </tr>
            <tr>
              <td>OpenAI</td>
              <td>
                <Link
                  href="https://openai.com/policies/privacy-policy/"
                  target="_blank"
                  rel="noreferrer"
                >
                  openai.com/policies/privacy-policy
                </Link>
              </td>
            </tr>
            <tr>
              <td>OpenRouter</td>
              <td>
                <Link href="https://openrouter.ai/privacy" target="_blank" rel="noreferrer">
                  openrouter.ai/privacy
                </Link>
              </td>
            </tr>
            <tr>
              <td>Google (Gemini)</td>
              <td>
                <Link href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer">
                  ai.google.dev/gemini-api/terms
                </Link>
              </td>
            </tr>
            <tr>
              <td>Groq</td>
              <td>
                <Link href="https://groq.com/privacy-policy/" target="_blank" rel="noreferrer">
                  groq.com/privacy-policy
                </Link>
              </td>
            </tr>
            <tr>
              <td>A custom endpoint you supply</td>
              <td>
                Whatever that endpoint&rsquo;s operator publishes. We do not vet it and cannot
                see it.
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Tools you connect yourself</h3>
      <p>
        The same applies to every tool you connect. If you paste an API key or authorize an
        OAuth app so an agent can use an outside service — a code host, a Slack workspace, a
        vendor&rsquo;s MCP server — that provider receives the data your agent sends it, under
        their terms and their privacy policy rather than ours. That is your instruction to us,
        not something we initiate, and the scope you grant is the limit of what we can use.
      </p>

      <p>
        Beyond the above, we disclose information only where required by law, or to protect the
        rights, safety, or property of {productName} or our users.
      </p>

      <h2>4. Plans and Payment</h2>
      <p>
        <strong>No account is charged today.</strong> Every account is created on our Pro tier
        and comped while the product is early — the plan limits are enforced, the billing is
        simply not switched on. We therefore collect no payment card details and send nothing
        to a payment processor. If that changes, this policy and our{" "}
        <Link href="/terms">Terms of Service</Link> will be updated first and you will be told
        before any charge.
      </p>

      <h2>5. Where Data Is Stored</h2>
      <p>
        The Service runs on Cloudflare&rsquo;s network. Account and billing records live in a
        control-plane database; your team&rsquo;s chat history, memory, and agent state live in
        storage isolated per team; skill documents and archives live in object storage. Data
        belonging to one team is never readable by another team.
      </p>

      <h2>6. Data Retention</h2>
      <p>
        We retain your information for as long as your account or team is active. If you delete
        your account or your team is offboarded, we delete or anonymize your data within a
        reasonable period, except where we must retain records to comply with law or resolve
        disputes.
      </p>
      <p>Two categories have a fixed window that applies to every account:</p>
      <ul>
        <li>
          <strong>Chat transcripts are deleted after 7 days.</strong> Messages older than that
          are removed from the agent automatically, and the agent stops seeing them as context.
          The sweep runs daily, so the window is a minimum rather than an exact expiry.
        </li>
        <li>
          <strong>Activity records are deleted after 30 days.</strong> That is the log of what
          your agents did — which agent, what woke it, and whether it succeeded. It holds no
          message text: a run started by one of your customers is recorded as a run, with nothing
          about what was said and nothing identifying which customer it was.
        </li>
      </ul>
      <p>
        Neither is configurable, and shortening or extending them is not something an agent or
        an API call can do. Your team&rsquo;s <strong>memory</strong> is deliberately not on
        that list: it is the durable record you asked us to keep, and it lives until you or
        your team removes it. The same is true of the documents you load into an agent&rsquo;s
        knowledge base — they are kept until you delete them or the agent, and deleting either
        removes the search index built from them.
      </p>
      <p>
        One more specific worth stating plainly.{" "}
        <strong>Deleting an agent also writes a small operational snapshot to our archive
        storage</strong>, which we keep as a safeguard against a faulty teardown; it holds
        agent metadata and the approval record, never your connected credentials — an agent&rsquo;s
        deletion also destroys every access token its customers connected to it. Ask us at{" "}
        <a href={`mailto:${legalEmail}`}>{legalEmail}</a> if you want that snapshot removed too.
      </p>

      <h2>7. Your Rights</h2>
      <p>
        Depending on where you live, you may have the right to access, correct, export, or
        delete your personal information, or to object to or restrict certain processing. To
        exercise any of these rights, contact us at{" "}
        <a href={`mailto:${legalEmail}`}>{legalEmail}</a> or visit{" "}
        <Link href="/contact">our contact page</Link>.
      </p>

      <h2>8. GDPR — European Users</h2>
      <p>
        If you are located in the European Economic Area, our legal bases for processing are:
        performance of a contract (running the Service you signed up for), our legitimate
        interests (security, product improvement), and consent (analytics, where required). You
        additionally have the right to data portability and to lodge a complaint with your
        local data protection authority. Where we transfer data outside the EEA, we rely on
        Cloudflare&rsquo;s and our other providers&rsquo; standard contractual safeguards.
      </p>
      <p>
        If you point an agent at an email address, a webhook, or a Slack workspace, you are the
        controller of the personal data that arrives there and we process it on your behalf.
        Deciding whether you may send it to us, and to the model provider you chose, is your
        call to make.
      </p>

      <h2>9. CCPA / CPRA — California Residents</h2>
      <p>
        If you are a California resident, you have the right to know what personal information
        we collect, to request deletion or correction of it, and to opt out of the
        &ldquo;sale&rdquo; or &ldquo;sharing&rdquo; of personal information. We do not sell or
        share your personal information for cross-context behavioral advertising. We will not
        discriminate against you for exercising any of these rights.
      </p>

      <h2>10. Children&rsquo;s Privacy</h2>
      <p>
        The Service is intended for business use and is not directed at children. We do not
        knowingly collect personal information from anyone under 13. If you believe a child has
        provided us with personal information, contact us and we will delete it.
      </p>

      <h2>11. Cookies</h2>
      <p>
        We use a session cookie to keep you signed in. PostHog, our product analytics, sets
        no cookie at all — it keeps its visitor id in your browser&rsquo;s session storage,
        which your browser discards when you close the tab. On our public pages only (the home
        page, blog, docs, FAQ, directory and agent listings), Google Analytics sets its own
        first-party cookies (<code>_ga</code> and <code>_ga_*</code>) to count returning
        visitors and see which searches bring people here. It never reports anything from inside the
        product or your dashboard, and it is not used for advertising. You can control cookies
        and site data through your browser settings, or block Google Analytics with
        Google&rsquo;s opt-out add-on; blocking it changes nothing about the Service, while
        disabling cookies entirely may affect sign-in.
      </p>

      <h2>12. Changes to This Policy</h2>
      <p>
        We may update this policy as the Service changes. We will update the &ldquo;Last
        updated&rdquo; date above and, for material changes, provide additional notice.
      </p>

      <h2>13. Contact Us</h2>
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
