import Link from "next/link";
import type { SubgraphCommitment } from "@/lib/subgraph";
import { StateBadge } from "@/components/StateBadge";
import { AddressLabel } from "@/components/AddressLabel";
import { formatUSDC } from "@/lib/format";

// Display-only ₹ conversion (idea.md §8.2: token is USDC, ₹ shown in UI only).
const USD_TO_INR = 83;

export function CommitmentCard({ commitment: c }: { commitment: SubgraphCommitment }) {
  const usd = formatUSDC(c.amount);
  const raisedUsd = formatUSDC(c.raised);
  const inr = Math.round(Number(usd) * USD_TO_INR).toLocaleString("en-IN");
  const pctRaised = c.amount === "0" ? 0 : Math.min(100, (Number(c.raised) / Number(c.amount)) * 100);

  return (
    <Link
      href={`/commitment/${c.id}`}
      className="block rounded-lg border border-border bg-surface p-5 transition-colors hover:border-accent"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted">
            {c.ctype === "DECLARATION_GATED" ? "Declaration-gated" : "Routine"} · commitment #{c.id} · round {c.round}
          </div>
          <div className="mt-1 font-mono text-lg">
            ${raisedUsd} / ${usd} <span className="text-sm text-muted">(~₹{inr} this round)</span>
          </div>
          <div className="mt-2 h-1.5 w-40 overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-accent" style={{ width: `${pctRaised}%` }} />
          </div>
        </div>
        <div className="text-right">
          <StateBadge state={c.state} />
          <div className="mt-2 text-xs text-muted">${formatUSDC(c.totalReleased)} delivered lifetime</div>
        </div>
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
