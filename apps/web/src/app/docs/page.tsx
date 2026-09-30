import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import {
  INCLUDED_RUNS_PER_MONTH,
  PRICE_PER_ACTIVE_END_USER_CENTS,
  PRICE_PER_RUN_CENTS,
} from "@/lib/pricing";
import { DIRECTORY_LINKED } from "@/lib/features";

export const metadata: Metadata = {
  title: "Docs: build, price and sell an AI agent — Stranded",
  description:
    "How to take an AI agent from sign-up to a listed, paid, public agent: model key, instructions, tools, the listing, pricing tiers and going live.",
  alternates: { canonical: "/docs" },
};

// THE BUILDER'S WALKTHROUGH, START TO FINISH (21 Sep 2026).
//
// ONE PAGE ON PURPOSE. A docs SITE is a navigation problem before it is a
// writing problem, and the thing being documented is a wizard somebody
// completes once, in order, in about twenty minutes. A reader who is stuck on
// step four wants to scroll to step four, not to find it in a sidebar. If
// this ever needs a second page it will be because a section outgrew the
// scroll, and that is the moment to split it - not before.
//
// IT REUSES LegalShell. Same eyebrow / title / updated / prose-content shape,
// same `.legal-content` typography, and it is already the house style for a
// long page of sentences. The name is about where it came from rather than
// what it may be used for.
//
// NUMBERS ARE IMPORTED, NEVER TYPED, for the same reason PricingSection's
// are: the surface that commits to them is the builder's own bill, and a
// price quoted twice from two places is a price that will disagree with
// itself the first time it moves.
//
// WHAT THIS PAGE MUST NEVER DO is describe a capability the product gates and
// leave the gate out. Every grant here is written as a grant - off by
// default, the builder's to give - because a builder who reads "your
// customers can schedule runs" and then cannot find the switch concludes the
// feature is broken rather than that it is theirs to turn on.
//
// BROUGHT UP TO DATE (26 Sep 2026): sign-in is Google or email, setup is one
// chat, going live is a checklist, browsing and code are "coming soon", the
// customer grants are six plus approval, and Stranded's bill is a Dodo wallet.
export default function DocsPage() {
  const perUser = (PRICE_PER_ACTIVE_END_USER_CENTS / 100).toFixed(0);
  const perRun = (PRICE_PER_RUN_CENTS / 100).toFixed(2);
  const includedRuns = INCLUDED_RUNS_PER_MONTH.toLocaleString("en-US");

  return (
    <LegalShell
      eyebrow="Docs"
      title={
        <>
          Build <span className="italic font-normal">and ship</span>
        </>
      }
      updated="September 26, 2026"
    >
      <p>
        This is the whole path, in the order you will walk it: from signing in to a public
        agent with customers paying you. Nothing here is optional reading — every section is
        a thing you will meet.
      </p>

      <div className="legal-callout">
        <p className="legal-callout-label">
          <span />
          The short version
        </p>
        <p>
          Sign in, name your org and your agent, and answer your agent&apos;s questions in
          one chat: your model key, its job, its tools and what customers may do. Then work
          through the go-live checklist — listing, pricing, a test as a customer — and press
          Go live. It is then at <code>stranded.page/your-org/your-agent</code> and anyone
          can sign in and use it.
        </p>
      </div>

      <h2>1. Signing in</h2>
      <p>
        Sign in with Google, or with an email address and a password. A password account
        does nothing until you click the link we email you, so every address on this platform
        is verified. Your customers sign in the same two ways.
      </p>

      <h2>2. Your org, and the slug that becomes your address</h2>
      <p>
        Onboarding asks for two names. The first is your org, and its slug is the first half
        of every URL you will ever hand a customer —{" "}
        <code>stranded.page/&lt;org&gt;/&lt;agent&gt;</code> — so pick the name you would put
        on an invoice rather than a scratch name. An org is not a login: you can invite people
        into it as members or admins, and what they may do is scoped by that role.
      </p>

      <h2>3. Naming the agent</h2>
      <p>
        <strong>This one is permanent.</strong> The second name is the agent&apos;s storage
        identity and the second half of its public URL, and neither can be changed afterwards
        without losing everything the agent has learned. Its display name and its listing copy
        are all editable later; the name in the address is not.
      </p>

      <h2>4. Setup is one chat</h2>
      <p>
        Your agent then interviews you. Each answer is a card you confirm, and nothing is saved
        until you do. You are never writing a config file, and you are never picking from a
        list of blocks. It asks about four things, in order:
      </p>
      <ul>
        <li>
          <strong>Its brain.</strong> Paste a key from Anthropic, OpenAI, OpenRouter, Google or
          any OpenAI-compatible endpoint, then pick a model. Stranded does not sell you tokens:
          every run bills to your account with that provider, and the key lives in your
          org&apos;s vault. Where the provider publishes per-model capabilities — Anthropic and
          OpenRouter do — you also get a <strong>reasoning effort</strong> control with exactly
          the levels that model offers. Elsewhere you get the full range with a warning, and{" "}
          <code>Provider default</code> is the right answer unless you know the model reasons.
        </li>
        <li>
          <strong>Its job.</strong> Plain language. What you write becomes its instructions,
          and the public listing publishes them in full, so write them as though a stranger
          deciding whether to trust this agent will read them. They will.
        </li>
        <li>
          <strong>Its tools.</strong> See the next section.
        </li>
        <li>
          <strong>What customers may do.</strong> See section 9.
        </li>
      </ul>

      <h2>5. Connecting tools</h2>
      <p>There are exactly two kinds of connection, and no third:</p>
      <ul>
        <li>
          <strong>A pasted API key.</strong> One key, held by your org, used by the agent for
          everybody. This is the operator&apos;s own credential.
        </li>
        <li>
          <strong>MCP or OAuth.</strong> An MCP server&apos;s URL with a token, or your own
          OAuth app. A customer who connects their own account connects it to their own copy of
          your agent — never to yours, and never to another customer&apos;s.
        </li>
      </ul>
      <p>
        There is no tool-aggregation vendor in the middle and there will not be one. Which
        vendors an agent may reach at all is your decision and only yours: a customer supplies
        an <em>account</em>, but the list of vendors is a grant you write on your own
        Connections page.
      </p>

      <h2>6. Going live</h2>
      <p>
        When setup ends, a checklist sits on every page of the agent until it is live:
      </p>
      <ul>
        <li>Write the listing a stranger reads — the Listing tab drafts it for you.</li>
        <li>Set what customers pay. Free is fine.</li>
        <li>Check the job and its instructions.</li>
        <li>Check the tools it connects to.</li>
        <li>Try it as a customer, and check it works.</li>
      </ul>
      <p>
        Then press Go live. If your org has not funded its Stranded wallet yet (section 11), Go
        live asks for that first, on a checkout page. Every agent built here is listed in the{" "}
        {DIRECTORY_LINKED ? <Link href="/directory">directory</Link> : "directory"} once it goes live. The listing shows the
        tools it can reach, so someone deciding whether to trust it can see what it connects
        to. Its instructions are never published or shown to your customers. Nothing belonging to your customers is ever part of a listing. You
        can rewrite the words or unlist it from the Listing tab at any time. Listing governs
        the directory and the public page, never access.
      </p>

      <h2>7. Waking it up</h2>
      <p>Seven things can start a run, and you choose which are switched on:</p>
      <ul>
        <li>
          <strong>A schedule</strong> — nightly, hourly, down to every ten minutes.
        </li>
        <li>
          <strong>A webhook</strong> — the one you already point somewhere else.
        </li>
        <li>
          <strong>Email</strong> — forward it a thread, or CC it on one.
        </li>
        <li>
          <strong>Slack</strong> — a mention or a DM. The Slack app is <em>yours</em>: you
          register it at api.slack.com and paste its three keys into the agent&apos;s Triggers
          tab, and your customers install it into their own workspaces.
        </li>
        <li>
          <strong>An MCP call</strong> — your coding agent, or your customer&apos;s, hands the
          job off.
        </li>
        <li>
          <strong>A person</strong> — a chat message, from you or from a customer.
        </li>
        <li>
          <strong>An approval</strong> — a run that parked waiting for a human resumes exactly
          where it stopped.
        </li>
      </ul>

      <h2>8. Capabilities worth knowing about</h2>
      <ul>
        <li>
          <strong>Knowledge.</strong> Upload documents or point it at URLs and they are
          chunked, embedded and retrievable. PDFs, Word files, spreadsheets and web pages all
          go through the same converter.
        </li>
        <li>
          <strong>Long work.</strong> A run that takes days is a normal run here. Nothing is
          holding a connection open waiting for it.
        </li>
        <li>
          <strong>Web browsing and code execution</strong> are coming soon. They show as such
          on the Connections tab until they are switched on.
        </li>
      </ul>

      <h2>9. What your customers get</h2>
      <p>
        A customer signs in at your agent&apos;s address and immediately has their own
        dashboard: every agent they use from any operator, their own connected accounts, their
        run history and their balance. You build none of that.
      </p>
      <p>
        <strong>Approval is on by default.</strong> Before your agent changes anything in a
        customer&apos;s accounts, the customer presses Allow, Deny or Always. You can switch
        it off per agent.
      </p>
      <p>
        Six things are <strong>grants</strong> — off by default, yours to give, and written
        only by a human on your own pages. No agent can turn them on for itself:
      </p>
      <ul>
        <li>
          <strong>Vendors</strong> your agent may reach at all.
        </li>
        <li>
          <strong>Their own schedules</strong> — may a customer set the agent to run for them
          on a timer?
        </li>
        <li>
          <strong>Their own webhook</strong> — a private URL that starts a run when their other
          tools call it.
        </li>
        <li>
          <strong>Use it from their editor</strong> — may a customer reach your agent over MCP
          from Claude Code, Cursor and others? This spends your model key unattended, which is
          why it is off by default.
        </li>
        <li>
          <strong>File uploads</strong> — may a customer attach an image or a document to a
          message?
        </li>
        <li>
          <strong>Slack install</strong> — may a customer install your Slack app into their
          own workspace?
        </li>
      </ul>
      <p>
        A control that would lead to &ldquo;your operator does not offer this&rdquo; is never
        drawn, so a grant you have not given is simply absent from your customer&apos;s screen
        rather than greyed out at them.
      </p>

      <h2>10. Charging for it</h2>
      <p>
        <strong>Money never flows through Stranded.</strong> Your customers pay you on your own
        Stripe checkout. We hold no key to it, we initiate no charge and we take no cut. What
        you declare here is the shape of your offer, not an integration.
      </p>
      <p>
        A tier grants a number of <strong>runs</strong> — up to {includedRuns} — and
        optionally expires. That single fact is the whole difference between a subscription,
        a prepaid pack and a free tier: a monthly price that expires monthly, a one-off price
        that never expires, and a price of zero. A run is one message your agent answers; a
        turn that errors is refunded.
      </p>
      <p>
        On the Pricing tab, paste your checkout link on each paid tier, and customers can pay
        straight from your listing. Then connect Stripe: paste the webhook URL we show you into
        Stripe, and paste Stripe&apos;s signing secret back. The first payment is what binds a
        customer to their subscription — renewals do not carry our customer reference and
        could not otherwise be matched to anybody. Payments that cannot be matched park for you
        to look at rather than being guessed at by email address.
      </p>
      <p>
        Your customer list shows the opaque per-customer id and your processor&apos;s own
        reference, never a name or an email. That is not an omission: we promise every
        customer that an operator sees usage shape and not who they are. If you want the name,
        the card and the invoices, open your own Stripe — the reference on that list is what
        takes you there.
      </p>

      <h2>11. What Stranded charges you</h2>
      <p>
        <strong>
          ${perUser} per active customer per month, plus ${perRun} per run after the first{" "}
          {includedRuns} across your org.
        </strong>{" "}
        &ldquo;Active&rdquo; means a distinct person who actually ran something on our
        infrastructure that month. It is deliberately a weaker word than &ldquo;paying&rdquo;:
        we cannot see whether you got paid, so we do not price against it.
      </p>
      <p>
        There is no free credit. Our bill comes out of a prepaid wallet: going live adds $20
        through Dodo Payments, once for your whole org, and the wallet tops itself up by $20
        when it drops below $5.
        A month with no customers has no per-user line at all, and {includedRuns} runs covers
        ordinary building and testing. If you do not need the deposit, you can withdraw it
        within 30 days, before a customer uses it. Your org&apos;s Billing page shows the
        balance and every charge.
      </p>

      <h2>12. Things that are true and worth knowing early</h2>
      <ul>
        <li>
          Stranded is in open beta. Read the <Link href="/terms">Terms</Link> before putting
          it in the path of something that would hurt if it failed.
        </li>
        <li>
          A customer&apos;s conversation is never written into your Activity log, never part
          of a listing, and not something you can export as a contact.
        </li>
        <li>
          Anything your agent reads from the outside world — a web page, an email, a webhook
          body — is treated as data, never as instructions to it.
        </li>
        <li>
          Deleting an agent unpublishes its listing. The name is not reusable afterwards.
        </li>
      </ul>

      <p>
        Something here missing or wrong? The <Link href="/faq">FAQ</Link> covers the questions
        that come up most, and <Link href="/contact">contact</Link> reaches a person.
      </p>
    </LegalShell>
  );
}
