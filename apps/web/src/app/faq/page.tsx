import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import { describePrice } from "@/lib/pricing";
import { isValidElement, type ReactNode } from "react";
import { serializeJsonLd } from "@/components/directory/listing-jsonld";
import { DIRECTORY_LINKED } from "@/lib/features";

export const metadata: Metadata = {
  title: "FAQ: selling and using AI agents — Stranded",
  description:
    "The questions builders and their customers actually ask: who pays for what, who can see what, what a run is, and what happens when something runs out.",
  alternates: { canonical: "/faq" },
};

// TWO AUDIENCES, SPLIT AT THE TOP (21 Sep 2026), because they are two
// different people with two opposite worries and one shared vocabulary.
//
// A BUILDER is asking "what does this cost me and what do I keep". A CUSTOMER
// is asking "who is charging me and who can read this". Interleaving them
// produces a page where every answer has to name which of the two it is for,
// which is the tell that the page needed splitting.
//
// `<details>` RATHER THAN A CLIENT COMPONENT. Twenty-odd questions is a wall
// of text, and the browser has had an accordion element for years. It needs
// no JavaScript, it is keyboard-operable and screen-reader-correct without
// any help, and Ctrl+F opens the matching one on its own in every current
// browser. A React accordion here would be a state hook per question earning
// nothing.
//
// EVERY ANSWER IS ONE THE PRODUCT ACTUALLY GIVES. An FAQ is the surface most
// likely to drift into marketing, and a wrong answer here is worse than a
// missing one - it is the page somebody quotes back during a support
// conversation. Where the honest answer is "your operator decides", it says
// that, and does not promise on their behalf.

type Entry = { q: string; a: React.ReactNode };

const BUILDER: Entry[] = [
  {
    q: "Do I need to write code?",
    a: (
      <>
        No. Your agent interviews you in one chat — model key, job, tools, what customers may
        do — and each answer is a card you confirm. The parts people normally spend two months building —
        sign-in, a paywall, a per-customer dashboard, a credential vault — already exist and
        are not yours to write.
      </>
    ),
  },
  {
    q: "Whose model key pays for the runs?",
    a: (
      <>
        Yours. You paste a key from Anthropic, OpenAI, OpenRouter, Google or any
        OpenAI-compatible endpoint, and every token your agents spend bills to your account
        with that provider. We never buy tokens on your behalf and never resell them, which is
        the reason there is nothing for us to meter.
      </>
    ),
  },
  {
    q: "Do you take a cut of what my customers pay me?",
    a: (
      <>
        No — none, on any plan. Your customers pay you through your own payment processor.
        Stranded holds no key to it, initiates no charge and never sees the money. We bill you
        separately for running the infrastructure: {describePrice()}
      </>
    ),
  },
  {
    q: "Then how do I actually charge for my agent?",
    a: (
      <>
        You declare tiers, and a tier grants a number of runs and optionally expires. That one
        fact is the whole difference between a subscription, a prepaid pack and a free tier.
        You paste your Stripe checkout link on each paid tier, so customers can pay from your
        listing. Then you point Stripe&apos;s webhook at us and paste its signing secret; when
        a payment arrives and verifies, the runs are granted. We are counting what was bought
        and what is left — the money itself never touches us.
      </>
    ),
  },
  {
    q: "What counts as a run?",
    a: (
      <>
        One message your agent answers, whether it replied in words or used tools. A turn that
        errors is refunded. A turn somebody aborts is not
        refunded, because the model call was already made and already paid for. Per-tool-call
        billing was considered and rejected: one sentence can fan out into fifteen steps, and
        a unit nobody can count before spending it is not one anybody can choose between.
      </>
    ),
  },
  {
    q: "Can I change my agent's name later?",
    a: (
      <>
        No. The name is the agent&apos;s storage identity and the second half of its public
        URL, and changing it would mean a new, empty agent. Its display name and everything on
        its listing are editable whenever you like — the name in the address is the one thing
        that is not.
      </>
    ),
  },
  {
    q: "Do I have to list my agent publicly?",
    a: (
      <>
        Every agent built here is listed once you press Go live. Before that, a checklist asks
        you to write the listing (the Listing tab drafts it for you), set pricing and try the
        agent as a customer. You can unlist it afterwards with one button on its Listing tab. Listing governs the {DIRECTORY_LINKED ? <Link href="/directory">directory</Link> : "directory"} and the
        public page, never access — the agent&apos;s address works for anyone you send it to
        either way.
      </>
    ),
  },
  {
    q: "What does the public page show about my agent?",
    a: (
      <>
        Its name, category, description, what it costs and the tools it can reach — so
        somebody deciding whether to trust it can see what it connects to. Its instructions
        stay yours: they are not published and your customers never see them. Nothing
        belonging to your customers is ever part of a listing. If you want to show a real
        conversation, you record one by using your own agent as a customer and picking which
        messages to show; you cannot type a demo, by design.
      </>
    ),
  },
  {
    q: "Can I see what my customers are asking my agent?",
    a: (
      <>
        No, and this is not a setting. A customer&apos;s message text is never written to your
        Activity log, never searchable, and never part of a listing. You see usage shape — run
        counts, what was bought, what is left — because a bill nobody can itemise is not a
        bill. You do not see who did what, and you cannot export your customers as contacts.
      </>
    ),
  },
  {
    q: "Can my customers connect their own accounts?",
    a: (
      <>
        Yes, for anything connected over MCP or OAuth, and each customer&apos;s grant is
        scoped to their own instance of your agent. It is never shared with another customer
        and never falls back to yours. A vendor you connect with a single pasted API key works
        differently — that is your credential, used for everybody, so a customer cannot
        &ldquo;connect&rdquo; there and overwrite it.
      </>
    ),
  },
  {
    q: "Can my agent run code, or browse the web?",
    a: (
      <>
        Not yet - both are coming soon. Browsing will read a page as markdown and pull fields
        out of it, or drive a real Chrome through a sign-in and a form. Code execution will
        run a real container, granted per org because it bills for every second it is awake.
      </>
    ),
  },
  {
    q: "What happens if my Stranded balance runs out?",
    a: (
      <>
        Runs stop, which your customers experience as a dead product rather than as an unpaid
        invoice. That is why setup ends with adding $20 to your wallet through Dodo Payments,
        with an automatic top-up of $20 whenever it drops below $5. You can change the
        threshold and amount, or top up by hand, on your org&apos;s Billing page.
      </>
    ),
  },
  {
    q: "Can I bring other people into my org?",
    a: (
      <>
        Yes — owners, admins and members, and the role decides what each may do. When a member
        uses one of your org&apos;s agents as a customer, those runs count as your own, not
        as a customer&apos;s.
      </>
    ),
  },
  {
    q: "What if I want to leave?",
    a: (
      <>
        Offboarding removes your org and its agents, and unpublishes their listings. Your
        model key and your customers&apos; connected accounts were only ever held in your
        org&apos;s vault, and they go with it. Your payment processor is yours and is
        untouched — we were never in it.
      </>
    ),
  },
];

const CUSTOMER: Entry[] = [
  {
    q: "Who am I actually buying from?",
    a: (
      <>
        The operator whose name is on the agent. They built it, they set its price, they take
        the payment through their own processor, and they are who you contact about it.
        Stranded is the infrastructure it runs on — we are not a party to your purchase and we
        never see the money.
      </>
    ),
  },
  {
    q: "Do I need an account?",
    a: (
      <>
        Yes. Sign in with Google, or with an email address and a password (we email you a link
        to confirm it). One account covers every agent you use, from every operator, in one
        dashboard.
      </>
    ),
  },
  {
    q: "Can the operator read my conversations?",
    a: (
      <>
        No. What you type is not written into the operator&apos;s activity log, is not
        searchable by them, and is never part of a public listing. They see how many runs you
        used, because that is the number being billed — not what you said, and not which
        person said it.
      </>
    ),
  },
  {
    q: "Will the agent change things in my accounts without asking?",
    a: (
      <>
        Not unless the operator has switched approval off. By default, before an agent changes
        anything in an account you connected, it stops and asks, and you press Allow, Deny or
        Always.
      </>
    ),
  },
  {
    q: "Who is charging my card?",
    a: (
      <>
        The operator, on their own payment processor. Stranded holds no card details of yours
        and never will. That means refunds, receipts and cancellations are theirs to handle —
        their processor is where your invoices live.
      </>
    ),
  },
  {
    q: "What happens when my runs run out?",
    a: (
      <>
        The agent tells you before it happens, not after: your remaining balance is shown at
        the start of every metered turn and you get a warning while there are still runs left.
        When it does reach zero the agent says so and points you at what the operator offers —
        a renewal if you had a plan, a price if you never started one.
      </>
    ),
  },
  {
    q: "Can I connect my own Gmail, Drive or Slack?",
    a: (
      <>
        Where the operator allows it, yes — and your account is connected to <em>your</em>{" "}
        instance of that agent, never to theirs and never to another customer&apos;s. If you
        do not see the option, that operator has not enabled it. Nothing here shows you a
        control that leads to &ldquo;not offered&rdquo;.
      </>
    ),
  },
  {
    q: "Can I use an agent from my editor or coding agent?",
    a: (
      <>
        If the operator has switched it on. Your dashboard gives you one MCP endpoint per
        operator you use agents from — the address names whose agents it reaches, because you
        may hold agents from several. It is off by default because it spends the
        operator&apos;s model key with nobody watching.
      </>
    ),
  },
  {
    q: "Can I make an agent run on a schedule?",
    a: (
      <>
        That is the operator&apos;s decision to grant, and it is off by default. If they have
        granted it, the Schedule page appears in your agent&apos;s own tabs; if they have not,
        it is absent rather than greyed out. A private webhook, so your other tools can start a
        run, is a separate grant that works the same way.
      </>
    ),
  },
  {
    q: "Can I send it a file?",
    a: (
      <>
        Where the operator allows uploads, yes — images, and documents like PDFs,
        spreadsheets, Word files and plain text. A document is converted to text before the
        agent reads it, so it works whatever model sits behind the agent. Big files are
        refused with a sentence telling you why rather than failing silently.
      </>
    ),
  },
  {
    q: "Is what I type used to train a model?",
    a: (
      <>
        Not by us — Stranded trains nothing. The model itself is called on the
        operator&apos;s own key at whichever provider they chose, so that provider&apos;s terms
        are the ones that govern it. If it matters to you, ask the operator which provider
        they use.
      </>
    ),
  },
  {
    q: "How do I stop using an agent?",
    a: (
      <>
        Stop opening it, and cancel anything recurring with the operator — their processor is
        where the subscription lives, so it is the only place that can end it. Read the{" "}
        <Link href="/privacy">privacy page</Link> for what is kept and for how long.
      </>
    ),
  },
];

function Questions({ entries }: { entries: Entry[] }) {
  return (
    <>
      {entries.map(({ q, a }) => (
        <details key={q} className="faq-item">
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </>
  );
}

// The answer's words with the markup taken off, for the FAQPage graph below.
// Walks the same nodes the page renders, so the two cannot say different things.
function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}

// FAQPage (27 Sep 2026). Google shows no FAQ rich result for a site like this
// one any more; the graph is here for answer engines, which read question and
// answer pairs far more reliably out of markup than out of <details>.
function FaqJsonLd() {
  const graph = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [...BUILDER, ...CUSTOMER].map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: textOf(a).replace(/\s+/g, " ").trim() },
    })),
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(graph) }}
    />
  );
}

export default function FaqPage() {
  return (
    <LegalShell
      eyebrow="FAQ"
      title={
        <>
          Questions <span className="italic font-normal">answered</span>
        </>
      }
      updated="September 26, 2026"
    >
      <FaqJsonLd />
      <p>
        Two sets, because two different people arrive here. If you are building and selling an
        agent, the first set is yours. If you are using somebody else&apos;s, skip to the
        second. The <Link href="/docs">docs</Link> walk the whole build path in order.
      </p>

      <h2>If you are building an agent</h2>
      <Questions entries={BUILDER} />

      <h2>If you are using someone&apos;s agent</h2>
      <Questions entries={CUSTOMER} />

      <p>
        Still stuck? <Link href="/contact">Contact us</Link> — a person reads it.
      </p>
    </LegalShell>
  );
}
