import { Reveal } from "@/components/landing/Reveal";
import { SectionHeading } from "@/components/landing/SectionHeading";

type Status = "REAL" | "REAL_TESTNET" | "SIMULATED";

function StatusTag({ status }: { status: Status }) {
  const label = status === "REAL_TESTNET" ? "REAL, TESTNET-ONLY" : status;
  const isSimulated = status === "SIMULATED";
  return (
    <span
      className={`flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] uppercase tracking-wide ${
        isSimulated ? "text-stamp" : "text-ink-muted"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isSimulated ? "bg-stamp" : "bg-accent"}`} />
      {label}
    </span>
  );
}

function MaterialCard({
  name,
  role,
  status,
  proof,
}: {
  name: string;
  role: string;
  status: Status;
  proof: string;
}) {
  return (
    <div className="border border-rule p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-ink">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-xl font-semibold">{name}</h3>
        <StatusTag status={status} />
      </div>
      <p className="mt-2 text-sm text-ink-muted">{role}</p>
      <p className="mt-2 font-mono text-[11px] text-ink-muted">{proof}</p>
    </div>
  );
}

export function Materials() {
  return (
    <section className="border-b border-rule bg-paper px-6 py-24 text-ink">
      <div className="mx-auto max-w-3xl">
        <Reveal>
          <SectionHeading
            eyebrow="Materials"
            title="What's actually load-bearing, and what's simulated"
          />
        </Reveal>

        <div className="grid gap-4 sm:grid-cols-2">
          <Reveal delay={0}>
            <MaterialCard
              name="Base"
              role="The escrow contract itself — the neutral settlement layer no single party runs."
              status="REAL"
              proof="33 Foundry tests cover every money path; full register→fund→attest→release flow smoke-tested end to end."
            />
          </Reveal>
          <Reveal delay={70}>
            <MaterialCard
              name="Chainlink CRE"
              role="Fetches a public disaster-declaration signal that opens a gated relief round. Never decides who gets paid."
              status="SIMULATED"
              proof="A fallback script signs the identical on-chain call a real CRE forwarder would make — clearly labeled, same contract interface either way."
            />
          </Reveal>
          <Reveal delay={140}>
            <MaterialCard
              name="ENS"
              role="Human-readable identity for every funder, NGO, camp, and supplier."
              status="REAL_TESTNET"
              proof="Live wagmi ENS lookups against Ethereum Sepolia — a genuine on-chain resolution, just not mainnet yet."
            />
          </Reveal>
          <Reveal delay={210}>
            <MaterialCard
              name="The Graph"
              role="Indexes every commitment, attestation, and settlement into a public audit trail nobody in the flow controls."
              status="REAL"
              proof="Schema and mappings build clean to WASM; independently queryable once deployed to Subgraph Studio."
            />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
