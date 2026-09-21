import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import {
  INCLUDED_RUNS_PER_MONTH,
  PRICE_PER_ACTIVE_END_USER_CENTS,
  PRICE_PER_RUN_CENTS,
  WELCOME_CREDIT_CENTS,
} from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Docs — Stranded",
  description:
    "Everything a builder needs to take an agent from a Google sign-in to a listed, paid, public agent: your model key, the name, the brief, tools, the listing, pricing tiers and the seven ways to wake it.",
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
export default function DocsPage() {
  const perUser = (PRICE_PER_ACTIVE_END_USER_CENTS / 100).toFixed(0);
  const perRun = (PRICE_PER_RUN_CENTS / 100).toFixed(2);
  const welcome = (WELCOME_CREDIT_CENTS / 100).toFixed(0);
  const includedRuns = INCLUDED_RUNS_PER_MONTH.toLocaleString("en-US");

  return (
    <LegalShell
      eyebrow="Docs"
      title={
        <>
          Build <span className="italic font-normal">and ship</span>
        </>
      }
      updated="September 21, 2026"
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
          Sign in, paste your model key, name your agent, tell it what its job is, connect
          the tools it needs, edit the listing it writes about itself, and press publish. It
          is then live at <code>stranded.page/your-team/your-agent</code> and anyone can sign
          in and use it. Charging for it is a separate step you can take whenever you like.
        </p>
      </div>

      <h2>1. Signing in</h2>
      <p>
        Google is the only way in, for you and for your customers, and that is deliberate
        rather than unfinished. It means an email address on this platform is verified by
        construction — there is no confirmation mail to send, no mail provider to pay for,
        and no unverified account to abuse. There is no password to reset because there is no
        password.
      </p>

      <h2>2. Your team, and the slug that becomes your address</h2>
      <p>
        Your first sign-in creates a team. Its slug is the first half of every URL you will
        ever hand a customer — <code>stranded.page/&lt;team&gt;/&lt;agent&gt;</code> — so pick
        the name you would put on an invoice rather than a scratch name. A team is not a
        login: you can invite people into it as members or admins, and what they may do is
        scoped by that role.
      </p>

      <h2>3. Your model key</h2>
      <p>
        Stranded does not sell you tokens. You paste a key from Anthropic, OpenAI, OpenRouter,
        Groq or any OpenAI-compatible endpoint, and every run your agents make bills to your
        account with that provider. We store it in a per-team vault and never in a Durable
        Object, and the only thing we do with it is call the model you picked.
      </p>
      <p>
        After the key loads, pick a model. If the provider publishes per-model capabilities —
        Anthropic and OpenRouter do — you will also get a <strong>reasoning effort</strong>{" "}
        control offering exactly the levels that model advertises, and no control at all on a
        model with none. OpenAI, Groq and custom endpoints publish nothing, so there you get
        the full range with a warning saying so: it is a preference, not a fact about the
        model, and leaving it on <code>Provider default</code> is the right answer unless you
        know the model reasons.
      </p>

      <h2>4. Naming the agent</h2>
      <p>
        <strong>This one is permanent.</strong> The name you choose is the agent&apos;s
        storage identity and the second half of its public URL, and neither can be changed
        afterwards without losing everything the agent has learned. Its display name and its
        listing copy are all editable later; the name in the address is not.
      </p>

      <h2>5. Telling it the job</h2>
      <p>
        You describe what the agent is for in plain language, in a chat, and it proposes its
        own configuration back to you — instructions, the tools it thinks it needs, the shape
        of the work. You approve or edit. You are never writing a config file, and you are
        never picking from a list of blocks.
      </p>
      <p>
        What you write in those instructions is what a customer will later read on the public
        listing, so write them as though a stranger deciding whether to trust this agent will
        read them. They will.
      </p>

      <h2>6. Connecting tools</h2>
      <p>There are exactly two kinds of connection, and no third:</p>
      <ul>
        <li>
          <strong>A pasted API key.</strong> One key, held by the team, used by the agent for
          everybody. This is the operator&apos;s own credential.
        </li>
        <li>
          <strong>MCP or OAuth.</strong> A server you point the agent at, or an account
          somebody connects with a consent screen. A customer connecting their own Gmail
          connects it to their own instance of your agent — never to yours, and never to
          another customer&apos;s.
        </li>
      </ul>
      <p>
        There is no tool-aggregation vendor in the middle and there will not be one. Which
        vendors an agent may reach at all is your decision and only yours: a customer supplies
        an <em>account</em>, but the list of vendors is a grant you write on your own
        Connections page.
      </p>

      <h2>7. The listing</h2>
      <p>
        Every agent built here is listed. At the end of the flow your agent writes a draft of
        its own listing — a category, a description and a note about what it costs — you edit
        anything that is wrong, and your submit publishes it to the{" "}
        <Link href="/directory">directory</Link>.
      </p>
      <p>
        Publishing governs the directory and the public page, never access: the address{" "}
        <code>stranded.page/&lt;team&gt;/&lt;agent&gt;</code> already works for anyone you send
        it to, published or not. The listing shows your agent&apos;s instructions and the tools
        it can reach, so someone deciding whether to trust it can see what it does. Nothing
        belonging to your customers is ever part of a listing. You can rewrite the words or
        unlist it entirely from the agent&apos;s Listing tab at any time.
      </p>

      <h2>8. Waking it up</h2>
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

      <h2>9. Capabilities worth knowing about</h2>
      <ul>
        <li>
          <strong>Memory.</strong> What an agent learns outlives the run that learned it, and
          every agent on your team reads the same store. Facts, with who decided them and
          when — not transcripts.
        </li>
        <li>
          <strong>Knowledge.</strong> Upload documents or point it at URLs and they are
          chunked, embedded and retrievable. PDFs, Word files, spreadsheets and web pages all
          go through the same converter. This is a separate store from memory and the two are
          deliberately never merged.
        </li>
        <li>
          <strong>Browser access.</strong> Two rungs, switched on per agent, no add-on.{" "}
          <code>read</code> fetches a page as markdown, pulls named fields out of it and
          screenshots it. <code>drive</code> adds a real Chrome the agent can click, type and
          sign in with.
        </li>
        <li>
          <strong>Code execution.</strong> The agent writes a program and runs it in a real
          container. This is an add-on rather than a switch, because a container bills for
          every second it is awake — ask and it is granted to your team.
        </li>
        <li>
          <strong>Long work.</strong> A run that takes days is a normal run here. Nothing is
          holding a connection open waiting for it.
        </li>
      </ul>

      <h2>10. What your customers get</h2>
      <p>
        A customer signs in with Google at your agent&apos;s address and immediately has their
        own dashboard: every agent they use from any operator, their own connected accounts,
        their run history, their balance, and an MCP endpoint so they can reach your agent
        from their editor. You build none of that.
      </p>
      <p>
        Four things are <strong>grants</strong> — off by default, yours to give, and written
        only by a human on your own pages. No agent can turn them on for itself:
      </p>
      <ul>
        <li>
          <strong>Vendors</strong> your agent may reach at all.
        </li>
        <li>
          <strong>Customer schedules</strong> — may a customer arm their own recurring run?
        </li>
        <li>
          <strong>Customer MCP</strong> — may a customer reach your agent from their editor?
          This spends your model key unattended, which is why it is off by default.
        </li>
        <li>
          <strong>Customer file uploads</strong> — may a customer attach an image or a
          document to a message?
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

      <h2>11. Charging for it</h2>
      <p>
        <strong>Money never flows through Stranded.</strong> You keep your own payment
        processor, we hold no key to it, we initiate no charge and we take no cut. What you
        declare here is the shape of your offer, not an integration.
      </p>
      <p>
        A tier grants a number of <strong>runs</strong> and optionally expires. That single
        fact is the whole difference between a subscription, a prepaid pack and a free tier —
        a monthly price that expires monthly, a one-off price that never expires, and a price
        of zero. A run is a turn in which your agent actually used a tool; a turn answered in
        words alone is not billed, and an error is refunded.
      </p>
      <p>
        To connect your processor you paste a webhook signing secret and point your processor
        at Stranded. The first payment is what binds a customer to their subscription, so the
        checkout has to carry the customer reference we give you — renewals do not carry one
        and could not otherwise be matched to anybody. Payments that cannot be matched park
        for you to look at rather than being guessed at by email address.
      </p>
      <p>
        Your customer list shows the opaque per-customer id and your processor&apos;s own
        reference, never a name or an email. That is not an omission: we promise every
        customer that an operator sees usage shape and not who they are. If you want the name,
        the card and the invoices, open your own processor — the reference on that list is
        what takes you there.
      </p>

      <h2>12. What Stranded charges you</h2>
      <p>
        <strong>
          ${perUser} per active customer per month, plus ${perRun} per run after the first{" "}
          {includedRuns}.
        </strong>{" "}
        &ldquo;Active&rdquo; means a distinct person who actually ran something on our
        infrastructure that month. It is deliberately a weaker word than &ldquo;paying&rdquo;:
        we cannot see whether you got paid, so we do not price against it.
      </p>
      <p>
        New teams start with ${welcome} of credit in the wallet. A month with no customers has
        no per-user line at all, and {includedRuns} runs covers ordinary building and testing
        — so the months you spend building cost nothing. Top up by hand, or set an automatic
        recharge with a threshold and an amount you choose, approved once on your
        processor&apos;s own page.
      </p>

      <h2>13. Things that are true and worth knowing early</h2>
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
