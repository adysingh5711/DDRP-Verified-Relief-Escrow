import Link from "next/link";
import type { SubgraphCommitment } from "@/lib/subgraph";
import { StateBadge } from "@/components/StateBadge";
import { AddressLabel } from "@/components/AddressLabel";
import { formatUSDC } from "@/lib/format";

// Display-only ₹ conversion (idea.md §8.2: token is USDC, ₹ shown in UI only).
const USD_TO_INR = 83;

export function CommitmentCard({ commitment: c }: { commitment: SubgraphCommitment }) {
  const usd = formatUSDC(c.amount);
  const inr = Math.round(Number(usd) * USD_TO_INR).toLocaleString("en-IN");

  return (
    <Link
      href={`/commitment/${c.id}`}
      className="block rounded-lg border border-border bg-surface p-5 transition-colors hover:border-accent"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted">
            {c.ctype === "DECLARATION_GATED" ? "Declaration-gated" : "Routine"} · commitment #{c.id}
          </div>
          <div className="mt-1 font-mono text-lg">
            ${usd} <span className="text-sm text-muted">(~₹{inr})</span>
          </div>
        </div>
        <StateBadge state={c.state} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
        <span>
          Funder <AddressLabel address={c.funder} />
        </span>
        <span>
          NGO <AddressLabel address={c.ngo} />
        </span>
        <span>
          {c.attestations.length}/{c.threshold} attestations
        </span>
      </div>
    </Link>
  );
}
