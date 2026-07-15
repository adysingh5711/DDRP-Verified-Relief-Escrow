import Link from "next/link";

export function Hero() {
  return (
    <section className="border-b border-rule bg-paper px-6 py-24 text-ink sm:py-32">
      <div className="mx-auto max-w-3xl">
        <p
          className="load-in font-mono text-xs uppercase tracking-[0.2em] text-ink-muted"
          style={{ animationDelay: "0ms" }}
        >
          Case file — DDRP v2 · Base Sepolia
        </p>
        <h1
          className="load-in mt-6 font-display text-[2.75rem] font-semibold leading-[1.05] tracking-tight sm:text-6xl"
          style={{ animationDelay: "90ms" }}
        >
          Money that releases itself when people who don&apos;t trust each other agree it should.
        </h1>
        <p
          className="load-in mt-6 max-w-xl text-lg text-ink-muted"
          style={{ animationDelay: "180ms" }}
        >
          DDRP escrows a relief-procurement budget and pays it out only when an independent quorum
          — not the funder, not the NGO — confirms delivery actually happened. No party in this
          flow holds an override key.
        </p>
        <div
          className="load-in mt-10 flex flex-wrap items-center gap-6"
          style={{ animationDelay: "270ms" }}
        >
          <Link
            href="/dashboard"
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground transition-transform hover:scale-[1.03]"
          >
            View live commitments →
          </Link>
          <a
            href="#record"
            className="text-sm text-ink underline decoration-rule underline-offset-4 transition-colors hover:decoration-ink"
          >
            Read the record ↓
          </a>
        </div>
      </div>
    </section>
  );
}
