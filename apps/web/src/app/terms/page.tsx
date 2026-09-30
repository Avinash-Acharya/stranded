import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import { FREE_PRO } from "@/lib/free-pro";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import { OPERATOR_RUNS_PER_DAY } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Terms of Service — Stranded",
  description: "The terms that govern your use of Stranded.",
  alternates: { canonical: "/terms" },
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
      updated="September 29, 2026"
    >
      <p>
        <strong>This is a template, not legal advice.</strong> It has not been reviewed by a
        lawyer. Have counsel review it — and fill in the bracketed placeholders in{" "}
        <code>src/lib/legal-config.ts</code>, including {governingLaw} — before relying on it
        for a live product or a paid account.
      </p>

      {/* The beta notice is a box rather than a paragraph, and it is up
          here rather than in section 8, because a person who reads one
          thing on this page reads the top of it. It uses the warn tokens,
          which is what they are for - this is a caution, not an error and
          not decoration - and it says the same thing sections 8 and 10 say
          in the language a lawyer wants. Both still say it: the callout is
          the plain-English copy of a disclaimer, never a replacement for
          one. */}
      <div className="legal-callout">
        <p className="legal-callout-label">
          <span />
          {productName} is in open beta
        </p>
        <p>
          It is new software under active development, it changes often, and{" "}
          <strong>it will not always work as you expect</strong>. A scheduled run can be
          late or missed, a connection to an outside service can drop, a trigger can be
          rate-limited, and an agent can simply get something wrong. Features can change
          or be withdrawn. Do not put {productName} in the path of anything that would
          harm you, your customers or your business if it failed, ran twice, or did the
          wrong thing — and keep your own copy of anything you could not afford to lose.
        </p>
      </div>

      <p>
        These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and use of{" "}
        <Link href={siteUrl}>{siteUrl}</Link> and the connected agent infrastructure (the
        &ldquo;Service&rdquo;), operated by {legalEntityName} (&ldquo;{productName}&rdquo;,
        &ldquo;we&rdquo;, &ldquo;us&rdquo;). By creating an account or using the Service, you
        agree to these Terms.
      </p>

      <h2>1. The Service</h2>
      <p>
        {productName} is a hosting and orchestration service for AI agents. You supply the model
        API key, the instructions, the knowledge and the connections; we provide the
        infrastructure that runs them — scheduled runs, work that continues over hours or days,
        checkpoints that pause for a person&rsquo;s approval, sign-in for the people who use your
        agent, and the handling of tokens for the services you connect. It is currently in{" "}
        <strong>open beta</strong> — anyone can sign up, and the Service is early software
        that may be incomplete, may change, and may fail in ways described in sections 8
        and 10.
      </p>
      <p>
        There are two ways to be here, and these Terms cover both. As a{" "}
        <strong>builder</strong>, you sign in, create an org
        (&ldquo;organization&rdquo;), and build, configure and run agents within it; everything
        below about your agents, your keys and your content is addressed to you. As an{" "}
        <strong>end user</strong>, you sign in to use an agent someone else built and
        published — you do not need an org, and the agent&rsquo;s behaviour, purpose and output
        are that builder&rsquo;s responsibility rather than ours (see sections 4 and 7).
      </p>
      <p>
        As an end user you also get a dashboard of your own, at <code>{siteUrl}/dashboard</code>:
        the agents you use, a record of what each has run for you, and the accounts you have
        connected. <strong>Where an agent needs access to a service of your own, we store the
        resulting credential on your behalf</strong> — encrypted, scoped to you and to that one
        agent, never visible to the builder who published it and never usable by another
        customer — so that the agent can act for you between conversations. You may disconnect
        any of them at any time, which deletes the access we stored; doing so may stop that
        agent working. What the agent then does with that access is the builder&rsquo;s
        responsibility, not ours.
      </p>
      <p>
        A published agent is reachable at a URL on this domain of the form{" "}
        <code>{siteUrl}/&lt;team&gt;/&lt;agent&gt;</code>. Being hosted here is not an
        endorsement by us, and we do not review or vet what a builder&rsquo;s agent does before
        it is published.
      </p>
      <p>
        <strong>Agents you build here are listed publicly.</strong> At the end of setting one
        up you are shown a draft of its listing &mdash; its category, a description of what it
        does, and what you say it costs &mdash; which you may edit in full before you submit
        it. Submitting it publishes the agent to our public directory at{" "}
        <code>{siteUrl}/directory</code> and to its own page, together with the tools and
        services it is able to reach, so that someone deciding whether to trust it can see
        what it connects to. The instructions you give it are not published and are not shown
        to your customers. <strong>Nothing belonging to your customers is ever
        part of a listing</strong> &mdash; not their conversations, not their identities and
        not their connected accounts. A demo conversation appears on a listing only where you
        have chosen specific messages from a conversation you had yourself. You may edit a
        listing or unlist the agent at any time from its Listing tab; unlisting removes it
        from the directory and from search, and the agent keeps working for anyone already
        using it.
      </p>
      <p>
        <strong>An agent must go live within 7 days of being made, or it is deleted.</strong>{" "}
        We email the owners of the org two days before. An org&rsquo;s first agent can only
        be removed with the org, so if it is not live by then the org is deleted with it,
        unless another of its agents is live or its Stranded wallet holds money. Once an
        agent has gone live, unlisting it later deletes nothing. The agent&rsquo;s own chat
        in your dashboard is for configuring it; to use it, you use it as a customer does.
        Your org&rsquo;s own use of its agents, as the builder or as a member trying one, is
        free of Stranded&rsquo;s charges and is limited to {OPERATOR_RUNS_PER_DAY} runs a day
        per org; setting up an agent does not count.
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

      <h2>3. Plans and Payment</h2>
      <p>
        <strong>
          The Service is provided free of charge, and will remain free at least through{" "}
          {FREE_PRO.until}.
        </strong>{" "}
        Every account is created on our {FREE_PRO.tier} tier and comped while the product is
        early. The plan limits are enforced — {FREE_PRO.maxAgents} active agents per team and{" "}
        {FREE_PRO.maxMembers} people per team, counting accepted members and open invitations
        alike — but no account is billed and we collect no payment details. Because nothing is
        charged, nothing is refundable.
      </p>
      <p>
        We may introduce paid plans after that date. If we do, we will publish the pricing and
        give you notice before any charge, and you will be free to stop using the Service
        instead. Nothing you did before {FREE_PRO.until} becomes chargeable afterwards.
        Payments, once they exist, will be processed by Dodo Payments; we will not store your
        full payment card details ourselves. Except where required by law, fees will be
        non-refundable.
      </p>
      <p>
        Note that the Service is free but not costless to you: you bring your own model API
        keys, and the provider you connect bills you directly for everything your agents do.
        We have no visibility into and no responsibility for that spend.
      </p>

      <h2>4. What Your Agents Can Do Is Your Decision</h2>
      <p>
        This is the most important section in these Terms. Read it before you connect anything.
      </p>
      <p>
        An agent takes actions using the instructions, memory, model, and tools{" "}
        <strong>you</strong> give it. We do not choose them, and we cannot evaluate whether a
        given action is one you wanted.
      </p>
      <ul>
        <li>
          <strong>Agents run unattended, by design.</strong> That is the product. An agent can
          be woken by a schedule, an inbound webhook, an email, a Slack message, or a call from
          your coding agent — and it will act with no person watching at that moment. Do not
          configure an agent to do anything you would not be willing to have happen while you
          are asleep.
        </li>
        <li>
          <strong>The permission you grant is the permission it has.</strong> When you paste an
          API key or authorize an OAuth app, that credential carries whatever scope{" "}
          <em>you</em> selected at the provider. We pass your agent&rsquo;s calls through with
          that credential; we cannot narrow a token you granted broadly. A key that can
          transfer money, delete a repository, mail your customers, or change production
          configuration will let an agent do exactly those things. Grant the narrowest scope
          the job needs, and prefer a token you can revoke.
        </li>
        <li>
          <strong>Approvals cover one specific thing, and you should know which.</strong> The
          Service&rsquo;s approval flow requires an owner or admin to approve a{" "}
          <em>team member&rsquo;s request to run an agent</em> before it runs.{" "}
          <strong>It does not put a human in front of individual tool calls.</strong> Once an
          agent is running, it uses its connected tools without pausing for confirmation. If a
          particular action must never happen without a person, the place to enforce that is the
          permissions on the credential you connect — not an expectation of a prompt from us.
        </li>
        <li>
          <strong>Model output is probabilistic and can be wrong.</strong> An agent may
          misread an instruction, call the wrong tool, or act on a mistaken conclusion. It may
          also be misled by content it reads: we treat text an agent fetches from the web,
          issues, emails, webhooks, or Slack as data rather than as commands, but no such
          defence is complete, and a determined attacker who can put text in front of your
          agent may be able to influence it.
        </li>
        <li>
          <strong>We do not reverse what an agent did elsewhere.</strong> Once a call has
          reached a third-party service — a payment, a deletion, a message sent, a record
          changed — that action belongs to that service and to your account with them. We have
          no ability to undo it.
        </li>
      </ul>
      <p>
        <strong>
          You are responsible for what your agents are authorized to do, and for the
          consequences of actions taken with credentials you connected.
        </strong>{" "}
        Where an agent causes loss because it was granted access it should not have been
        granted, that is a configuration you chose, and the responsibility for it is yours. We
        strongly recommend that you do not connect credentials capable of moving money or
        making irreversible changes.
      </p>

      <h2>5. Acceptable Use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Use the Service for anything illegal, or to violate another party&rsquo;s rights.</li>
        <li>Attempt to access another team&rsquo;s data, bypass isolation between teams, or
          probe, scan, or test the security of the Service without authorization.</li>
        <li>Use an agent to send spam, distribute malware, or abuse a connected third-party
          service&rsquo;s own terms.</li>
        <li>Publish an agent that impersonates {productName}, another business, or another
          person, or that solicits passwords, payment details or other credentials from the
          people who use it. Agents are hosted on a shared domain, so a page that misleads its
          visitors puts every other builder&rsquo;s agent at risk as well as your own.</li>
        <li>Point an agent at content you have no right to send us or to send to your chosen
          model provider.</li>
        <li>Reverse engineer, decompile, or resell the Service except as we expressly permit.</li>
        <li>Interfere with or disrupt the integrity or performance of the Service, including by
          deliberately driving trigger volume beyond the published limits.</li>
      </ul>

      <h2>6. Your Content</h2>
      <p>
        You retain ownership of the data, memory, and content your team stores in the Service.
        You grant us a limited license to host, process, and transmit that content solely to
        provide the Service to you. You are responsible for having the right to submit any
        content and credentials you provide — including content that reaches an agent through
        an email address, webhook, or Slack workspace you connected, and including any document
        you load into an agent&rsquo;s knowledge base by pasting it, uploading it, or pointing
        us at a URL.
      </p>
      <p>
        Knowledge-base material deserves its own sentence, because of who ends up reading it.
        An agent can search that material while answering <em>anyone</em> it talks to, including
        a stranger on its public page — so do not load anything you would not be willing to
        show them, and do not load material you do not have the right to reproduce. We build a
        search index over it using Cloudflare&rsquo;s AI platform; passages from it are then
        sent to whichever model provider you configured, whenever the agent searches it.
      </p>

      <h2>7. Third-Party Services</h2>
      <p>
        The Service integrates with third parties you choose to connect — Google for sign-in,
        the model provider whose API key you supply, and any vendors&rsquo; tools or MCP servers
        you add. Your use of those services is governed by their own terms and privacy policies,
        not ours. We are not a party to your agreement with them, do not control their
        availability or pricing, and are not responsible for what they do with data your agent
        sends them. Our <Link href="/privacy">Privacy Policy</Link> lists who processes what.
      </p>

      <h2>8. Availability and Beta Status</h2>
      <p>
        The Service is in <strong>open beta</strong>. We do not promise any particular uptime,
        and it is early software under active development. Scheduled work may be delayed or
        missed, a trigger may be rate-limited, a connection to a third-party service may stop
        working until you reconnect it, and features may change or be withdrawn without
        notice. Do not build a process that would cause you harm if an agent did not run on
        time, ran more than once, or produced the wrong result.
      </p>

      <h2>9. Termination</h2>
      <p>
        You may stop using the Service and delete your account or team at any time. We may
        suspend or terminate access if you violate these Terms, if required by law, or if
        continuing to provide the Service to you would create a legal or security risk. We will
        try to give notice where practical.
      </p>
      <p>
        That includes <strong>suspending an individual agent</strong> — stopping it from running
        and making it unreachable to the people who use it — without suspending your account or
        your other agents. Because agents share one domain, we may do this immediately and
        without prior notice where an agent appears to be phishing, impersonating someone, or
        otherwise putting the Service or its other users at risk, and tell you afterwards. A
        suspension does not delete your agent or its configuration.
      </p>

      <h2>10. Disclaimers</h2>
      <p>
        The Service is provided &ldquo;as is&rdquo; and &ldquo;as available,&rdquo; without
        warranties of any kind, express or implied, including fitness for a particular purpose,
        merchantability, and non-infringement. We do not warrant that agent output will be
        accurate, complete, or error-free, or that an agent will act as you intended.
      </p>

      <h2>11. Limitation of Liability</h2>
      <p>
        To the maximum extent permitted by law, {productName} will not be liable for any
        indirect, incidental, special, consequential, or punitive damages, or for any loss of
        data, revenue, or profits, arising from your use of the Service — including actions
        taken by agents you configured, using credentials you connected, and including model
        API charges billed to you by your own provider. Our total liability for any claim will
        not exceed the greater of the amount you paid us in the twelve months before the claim
        arose or USD 100. While the Service is provided free of charge, that first amount is
        zero.
      </p>

      <h2>12. Indemnification</h2>
      <p>
        You agree to indemnify and hold {productName} harmless from any claim, demand, loss, or
        expense (including reasonable legal fees) brought by a third party and arising from
        content you or your agents sent, credentials or permissions you granted, actions your
        agents took in a third-party service, or your breach of these Terms or of another
        provider&rsquo;s terms.
      </p>

      <h2>13. Changes to These Terms</h2>
      <p>
        We may update these Terms as the Service changes. We will update the &ldquo;Last
        updated&rdquo; date above and, for material changes, provide additional notice.
        Continued use of the Service after changes take effect means you accept the updated
        Terms.
      </p>

      <h2>14. Governing Law</h2>
      <p>These Terms are governed by the laws of {governingLaw}, without regard to its
        conflict-of-law principles.</p>

      <h2>15. Contact Us</h2>
      <p>
        Questions about these Terms? Email <a href={`mailto:${legalEmail}`}>{legalEmail}</a> or
        visit <Link href="/contact">the contact page</Link>.
      </p>
    </LegalShell>
  );
}
