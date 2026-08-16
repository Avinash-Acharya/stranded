import Link from "next/link";

// Placeholder root — Block 9 owns the real landing page with email capture.
export default function Home() {
  return (
    <main>
      <h1>Stranded</h1>
      <p>
        <Link href="/signup">Sign up</Link> · <Link href="/login">Log in</Link>
      </p>
    </main>
  );
}
