"use client";

import { useState, type FormEvent } from "react";
import { Reveal } from "./HarmonyComponents";

export function NotifySection() {
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState(""); // honeypot - real users never see this field
  const [status, setStatus] = useState<"idle" | "submitting" | "done" | "error">("idle");

  async function onSubmit(e: FormEvent) {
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
    <section className="border-b border-black bg-[#f4f4f4] px-8 py-24 text-black md:px-12 md:py-32">
      <Reveal className="mx-auto max-w-xl text-center">
        <h2 className="mb-3 text-3xl font-thin uppercase tracking-tight md:text-5xl">
          Not ready <span className="italic">yet</span>?
        </h2>
        <p className="mb-10 font-mono text-xs uppercase tracking-widest text-gray-500">
          Leave your email — we&apos;ll let you know when the crew&apos;s aboard.
        </p>

        {status === "done" ? (
          <p className="font-mono text-sm font-bold uppercase tracking-widest text-black">
            Message in a bottle, received.
          </p>
        ) : (
          <form onSubmit={onSubmit} className="mx-auto flex max-w-sm items-end gap-4">
            <label className="flex-1 text-left">
              <span className="font-mono text-[10px] uppercase tracking-widest text-gray-500">
                Email
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="mt-1 w-full border-b border-black bg-transparent py-2 font-mono text-sm outline-none placeholder:text-gray-400"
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
            <button
              type="submit"
              disabled={status === "submitting"}
              className="whitespace-nowrap font-mono text-xs font-bold uppercase tracking-widest hover:underline disabled:opacity-50"
            >
              Notify me
            </button>
          </form>
        )}
        {status === "error" && (
          <p role="alert" className="mt-4 font-mono text-xs uppercase tracking-widest text-red-600">
            Something went wrong — try again.
          </p>
        )}
      </Reveal>
    </section>
  );
}
