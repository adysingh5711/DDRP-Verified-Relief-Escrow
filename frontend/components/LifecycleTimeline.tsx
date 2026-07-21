import type { SubgraphCommitment } from "@/lib/subgraph";
import { formatTimestamp } from "@/lib/format";
import { AddressLabel } from "@/components/AddressLabel";

function Milestone({
  done,
  label,
  detail,
}: {
  done: boolean;
  label: string;
  detail?: React.ReactNode;
}) {
  return (
    <li className="flex gap-3 py-2.5">
      <span
        className="mt-0.5 h-2 w-2 shrink-0 rounded-full"
        style={{ background: done ? "var(--accent)" : "var(--border)" }}
      />
      <div className="flex-1">
        <div className={done ? "text-sm text-foreground" : "text-sm text-muted"}>{label}</div>
        {detail && <div className="mt-0.5 text-xs text-muted">{detail}</div>}
      </div>
    </li>
  );
}

export function LifecycleTimeline({ commitment: c }: { commitment: SubgraphCommitment }) {
  const isGated = c.ctype === "DECLARATION_GATED";
  const attestCount = c.attestations.length;

  return (
    <ul className="divide-y divide-border">
      <Milestone done label="Commitment registered" detail={`terms hash ${c.termsHash.slice(0, 10)}...`} />
      <Milestone done={Boolean(c.fundedAt)} label="Funded" detail={c.fundedAt ? formatTimestamp(c.fundedAt) : "awaiting funder"} />
      {isGated && (
        <Milestone
          done={Boolean(c.declarationHash)}
          label="Round opened by disaster declaration"
          detail={c.declarationHash ? `declaration hash ${c.declarationHash.slice(0, 10)}...` : "awaiting oracle"}
        />
      )}
      {!isGated && (
        <Milestone done={Boolean(c.openedAt)} label="Round opened" detail={c.openedAt ? formatTimestamp(c.openedAt) : undefined} />
      )}
      <Milestone
        done={attestCount > 0}
        label={`Attestations (${attestCount}/${c.threshold} required)`}
        detail={
          attestCount > 0 && (
            <ul className="mt-1 space-y-1">
              {c.attestations.map((a) => (
                <li key={a.attestor} className="flex items-center gap-2">
                  <AddressLabel address={a.attestor} />
                  <span>·</span>
                  <span>{formatTimestamp(a.timestamp)}</span>
                </li>
              ))}
            </ul>
          )
        }
      />
      <Milestone
        done={c.settlements.length > 0}
        label={
          c.settlements.length > 0
            ? `Settled (round ${c.round}) — ${c.settlements[c.settlements.length - 1].kind.toLowerCase().replace("_", " ")}`
            : "Settled"
        }
        detail={
          c.settlements.length > 0
            ? `${formatTimestamp(c.settlements[c.settlements.length - 1].timestamp)} · ${c.settlements.length} round${c.settlements.length === 1 ? "" : "s"} settled lifetime`
            : "pending"
        }
      />
    </ul>
  );
}
