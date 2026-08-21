"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/org", label: "Team" },
  { href: "/agents", label: "Agents" },
  { href: "/connections", label: "Connections" },
  { href: "/chat", label: "Chat" },
  { href: "/memory", label: "Memory" },
  { href: "/activity", label: "Activity" },
  { href: "/approvals", label: "Approvals" },
];

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <>
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "block border-l-2 px-4 py-3 font-mono text-xs uppercase tracking-widest transition-colors",
              active
                ? "border-black bg-black text-white"
                : "border-transparent text-black hover:bg-black/5",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const { data: org } = authClient.useActiveOrganization();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function onSignOut() {
    await authClient.signOut();
    router.push("/login");
  }

  return (
    <div className="min-h-screen bg-[#f4f4f4] text-black md:flex">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r-2 border-black bg-white md:flex">
        <Link href="/org" className="flex items-center gap-3 border-b border-black/10 px-5 py-5">
          <Image src="/logo.svg" alt="Stranded" width={24} height={24} />
          <span className="font-mono text-xs font-bold uppercase tracking-[0.2em]">Stranded</span>
        </Link>
        {org && (
          <p className="border-b border-black/10 px-5 py-3 font-mono text-[10px] uppercase tracking-widest text-gray-500">
            {org.name}
          </p>
        )}

        <nav className="flex-1 py-4">
          <NavLinks pathname={pathname} />
        </nav>

        <div className="border-t border-black/10 p-5">
          <p className="mb-3 truncate font-mono text-[10px] uppercase tracking-widest text-gray-500">
            {session?.user?.email}
          </p>
          <button
            onClick={onSignOut}
            className="w-full border-2 border-black px-3 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors hover:bg-black hover:text-white"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b border-black bg-white px-4 py-3 md:hidden">
        <Link href="/org" className="flex items-center gap-2">
          <Image src="/logo.svg" alt="Stranded" width={22} height={22} />
          <span className="font-mono text-xs font-bold uppercase tracking-[0.2em]">Stranded</span>
        </Link>
        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="flex h-9 w-9 items-center justify-center"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {mobileOpen && (
        <div className="fixed inset-x-0 top-[49px] z-30 border-b border-black bg-white md:hidden">
          <nav className="py-2">
            <NavLinks pathname={pathname} onNavigate={() => setMobileOpen(false)} />
          </nav>
          <div className="border-t border-black/10 p-4">
            <button
              onClick={onSignOut}
              className="w-full border-2 border-black px-3 py-2 font-mono text-[11px] uppercase tracking-widest hover:bg-black hover:text-white"
            >
              Sign out
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 px-5 pb-16 pt-20 md:ml-60 md:px-10 md:pb-16 md:pt-10">
        {children}
      </main>
    </div>
  );
}

export function PageHeader({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="mb-1 font-mono text-[11px] uppercase tracking-[0.2em] text-gray-500">{eyebrow}</p>
        <h1 className="font-sans text-4xl font-thin uppercase tracking-tight sm:text-5xl">{title}</h1>
      </div>
      {action}
    </div>
  );
}
