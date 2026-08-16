"use client";

import { useState } from "react";
import Link from "next/link";

export default function Home() {
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState(""); // honeypot - real users never see this field
  const [status, setStatus] = useState<"idle" | "submitting" | "done" | "error">("idle");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("submitting");
    const res = await fetch("/api/capture-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, company }),
    });
    setStatus(res.ok ? "done" : "error");
  }

  return (
    <main>
      <h1>Stranded</h1>
      <p>
        Give your AI agents a shared memory and the ability to keep working after you close the
        terminal. A stranger signs up, pastes one API key, closes the tab, and later sees that
        the agent did the job — and their teammate sees the same shared memory.
      </p>
      <p>
        <Link href="/signup">Sign up</Link> · <Link href="/login">Log in</Link>
      </p>

      <h2>Not ready yet?</h2>
      {status === "done" ? (
        <p>Thanks — we&apos;ll let you know.</p>
      ) : (
        <form onSubmit={onSubmit}>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <input
            type="text"
            name="company"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            style={{ position: "absolute", left: "-9999px", width: 1, height: 1 }}
            aria-hidden="true"
          />
          {status === "error" && <p role="alert">Something went wrong — try again.</p>}
          <button type="submit" disabled={status === "submitting"}>
            Notify me
          </button>
        </form>
      )}
    </main>
  );
}
