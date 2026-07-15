import { Reveal } from "@/components/landing/Reveal";
import { SectionHeading } from "@/components/landing/SectionHeading";
import Link from "next/link";

export function VerifyCTA() {
  return (
    <section className="bg-paper px-6 py-24 text-ink">
      <div className="mx-auto max-w-3xl">
        <Reveal>
          <SectionHeading eyebrow="Verify it yourself" title="Don&apos;t take the pitch&apos;s word for it" />
          <p className="max-w-xl text-ink-muted">
            Every commitment below is read straight from the chain or the subgraph — not from a
            database any single party in this flow controls.
          </p>
        </Reveal>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <Reveal delay={0}>
            <div className="border border-rule p-6 transition-all duration-150 hover:-translate-y-0.5 hover:border-ink">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted">01 · LIVE DATA</p>
              <h3 className="mt-2 font-display text-xl font-semibold">View live commitments</h3>
              <p className="mt-2 text-sm text-ink-muted">
                Every registered commitment, attestation, and settlement, read live off the chain.
              </p>
              <div className="mt-4">
                <Link
                  href="/dashboard"
                  className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground transition-transform hover:scale-[1.03]"
                >
                  Open the dashboard →
                </Link>
              </div>
            </div>
          </Reveal>

          <Reveal delay={80}>
            <div className="border border-rule p-6 transition-all duration-150 hover:-translate-y-0.5 hover:border-ink">
              <p className="text-[11px] uppercase tracking-wide text-ink-muted">
                02 · INDEPENDENT AUDIT
              </p>
              <h3 className="mt-2 font-display text-xl font-semibold">Query the subgraph</h3>
              <p className="mt-2 text-sm text-ink-muted">
                Run the same audit query a judge or journalist would, independently of this
                frontend.
              </p>
              <div className="mt-4">
                <a
                  href="https://thegraph.com/studio/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-ink underline decoration-rule underline-offset-4 transition-colors hover:decoration-ink"
                >
                  Open the subgraph playground →
                </a>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
