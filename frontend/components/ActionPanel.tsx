"use client";

import { useEffect, useState } from "react";
import { formatUnits, keccak256, parseUnits, stringToHex } from "viem";
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { ddrpEscrowConfig, ERC20_ABI, USDC_ADDRESS, VOLUNTEER_BIT, CAMP_BIT } from "@/lib/contracts";
import { formatUSDC } from "@/lib/format";
import type { LiveCommitment } from "@/lib/useCommitment";

function Button({
  onClick,
  disabled,
  pending,
  children,
  variant = "primary",
}: {
  onClick: () => void;
  disabled?: boolean;
  pending?: boolean;
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "danger";
}) {
  const styles =
    variant === "primary"
      ? "bg-accent text-accent-foreground hover:opacity-90"
      : variant === "danger"
        ? "border border-[var(--state-refunded)] text-[var(--state-refunded)] hover:bg-[var(--state-refunded)]/10"
        : "border border-border hover:border-accent";
  return (
    <button
      onClick={onClick}
      disabled={disabled || pending}
      className={`rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles}`}
    >
      {pending ? "Confirming..." : children}
    </button>
  );
}

// Mock GPS+photo upload (idea.md §5): the hash is real keccak256, the
// "file" behind it stays in localStorage — nothing leaves the browser.
function captureMockEvidence(label: string) {
  const evidence = {
    label,
    lat: (17.9 + Math.random() * 0.05).toFixed(6),
    lng: (79.6 + Math.random() * 0.05).toFixed(6),
    capturedAt: Math.floor(Date.now() / 1000),
  };
  const json = JSON.stringify(evidence);
  const hash = keccak256(stringToHex(json));
  try {
    localStorage.setItem(`ddrp-evidence-${hash}`, json);
  } catch {
    // localStorage unavailable — hash still submitted on-chain either way
  }
  return hash;
}

function useAction() {
  const { writeContract, data: hash, isPending, reset } = useWriteContract();
  const { isLoading: isConfirming } = useWaitForTransactionReceipt({ hash });
  return { writeContract, pending: isPending || isConfirming, reset };
}

export function ActionPanel({
  id,
  commitment: c,
  onDone,
}: {
  id: string;
  commitment: LiveCommitment;
  onDone: () => void;
}) {
  const { address } = useAccount();

  const isNgo = address?.toLowerCase() === c.ngo.toLowerCase();
  const isVolunteer = address?.toLowerCase() === c.volunteer.toLowerCase();
  const isCamp = address?.toLowerCase() === c.camp.toLowerCase();
  const myAttestBit = isVolunteer ? VOLUNTEER_BIT : isCamp ? CAMP_BIT : 0;
  const alreadyAttested = myAttestBit !== 0 && (c.attestMask & myAttestBit) !== 0;

  const [evidenceNote, setEvidenceNote] = useState("");

  // Date.now() can't be called during render (breaks purity), so deadline
  // checks are seeded to 0 and refreshed on an interval after mount —
  // reclaim/thaw/abandon buttons appear within 15s of becoming eligible, not
  // on next full page load.
  const [now, setNow] = useState(0n);
  useEffect(() => {
    const update = () => setNow(BigInt(Math.floor(Date.now() / 1000)));
    update();
    const t = setInterval(update, 15_000);
    return () => clearInterval(t);
  }, []);
  const deadlinePassed = c.state === "Open" && now > c.openedAt + c.duration;
  const declarationWindowPassed = c.state === "AwaitingDeclaration" && now > c.fundedAt + c.declarationWindow;
  const freezeWindowPassed = c.state === "Frozen" && now > c.frozenAt + c.freezeWindow;
  const fundingWindowPassed = c.state === "Registered" && now > c.registeredAt + c.fundingWindow;

  const approve = useAction();
  const contribute = useAction();
  const poke = useAction();
  const attest = useAction();
  const freeze = useAction();
  const resume = useAction();
  const cancel = useAction();
  const reclaim = useAction();
  const thaw = useAction();
  const abandon = useAction();
  const withdraw = useAction();

  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    address: USDC_ADDRESS,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: address && ddrpEscrowConfig.address ? [address, ddrpEscrowConfig.address] : undefined,
    query: { enabled: Boolean(address && USDC_ADDRESS && ddrpEscrowConfig.address) },
  });

  const { data: myContributionData, refetch: refetchMyContribution } = useReadContract({
    ...ddrpEscrowConfig,
    functionName: "contributions",
    // Scoped to the current round — a past round's contribution (already
    // released to payee) must never read as withdrawable here.
    args: address ? [BigInt(id), c.round, address] : undefined,
    query: { enabled: Boolean(address) },
  });
  const myContribution = (myContributionData as bigint | undefined) ?? 0n;
  const isContributor = myContribution > 0n;

  const remaining = c.amount - c.raised;
  // Defaults the contribute input to "the full remaining gap" and resets it
  // whenever `remaining` itself changes (new commitment loaded, or a
  // contribution just landed) — adjusted during render rather than in an
  // effect, so typing in the field doesn't fight a re-seed on every render.
  const [amountSeed, setAmountSeed] = useState(() => ({
    for: remaining,
    text: formatUnits(remaining > 0n ? remaining : 0n, 6),
  }));
  if (amountSeed.for !== remaining) {
    setAmountSeed({ for: remaining, text: formatUnits(remaining > 0n ? remaining : 0n, 6) });
  }
  const contributeAmountInput = amountSeed.text;
  const setContributeAmountInput = (text: string) => setAmountSeed((s) => ({ ...s, text }));
  let contributeAmountRaw = 0n;
  try {
    contributeAmountRaw = contributeAmountInput ? parseUnits(contributeAmountInput, 6) : 0n;
  } catch {
    contributeAmountRaw = 0n;
  }
  const contributeAmountValid = contributeAmountRaw > 0n && contributeAmountRaw <= remaining;
  const needsApproval = (allowance ?? 0n) < contributeAmountRaw;

  if (!address) {
    return <p className="text-sm text-muted">Connect a wallet to see what actions you can take on this commitment.</p>;
  }

  const actions: React.ReactNode[] = [];

  if (c.state === "Registered") {
    if (isVolunteer || isCamp) {
      actions.push(
        <p key="attestor-note" className="text-sm text-muted">
          Volunteer/camp attestors can&apos;t also contribute funds — it keeps the delivery quorum financially
          disinterested.
        </p>
      );
    } else {
      actions.push(
        <div key="contribute" className="flex flex-1 flex-col gap-2">
          <p className="text-xs text-muted">
            Round {c.round.toString()}: ${formatUSDC(c.raised)} / ${formatUSDC(c.amount)} raised — anyone can
            contribute, no registration needed.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="number"
              min="0"
              step="0.000001"
              value={contributeAmountInput}
              onChange={(e) => setContributeAmountInput(e.target.value)}
              placeholder="Amount in USDC"
              className="w-40 rounded-md border border-border bg-transparent px-3 py-2 text-sm placeholder:text-muted"
            />
            {needsApproval ? (
              <Button
                pending={approve.pending}
                disabled={!contributeAmountValid}
                onClick={() =>
                  approve.writeContract(
                    { address: USDC_ADDRESS!, abi: ERC20_ABI, functionName: "approve", args: [ddrpEscrowConfig.address!, contributeAmountRaw] },
                    { onSuccess: () => refetchAllowance() }
                  )
                }
              >
                1. Approve {contributeAmountInput || "0"} USDC
              </Button>
            ) : (
              <Button
                pending={contribute.pending}
                disabled={!contributeAmountValid}
                onClick={() =>
                  contribute.writeContract(
                    { ...ddrpEscrowConfig, functionName: "contribute", args: [BigInt(id), contributeAmountRaw] },
                    {
                      onSuccess: () => {
                        refetchMyContribution();
                        onDone();
                      },
                    }
                  )
                }
              >
                2. Contribute
              </Button>
            )}
          </div>
          {!contributeAmountValid && contributeAmountInput !== "" && (
            <p className="text-xs text-[var(--state-refunded)]">Enter an amount between 0 and ${formatUSDC(remaining)}.</p>
          )}
        </div>
      );
    }
    if (fundingWindowPassed && c.raised < c.amount) {
      actions.push(
        <Button
          key="abandon"
          variant="danger"
          pending={abandon.pending}
          onClick={() =>
            abandon.writeContract({ ...ddrpEscrowConfig, functionName: "abandonIfUnderfunded", args: [BigInt(id)] }, { onSuccess: onDone })
          }
        >
          Abandon (underfunded, funding window elapsed) — lets contributors withdraw
        </Button>
      );
    }
  }

  if (c.state === "AwaitingDeclaration") {
    actions.push(
      <Button
        key="poke"
        variant="secondary"
        pending={poke.pending}
        onClick={() => poke.writeContract({ ...ddrpEscrowConfig, functionName: "poke", args: [BigInt(id)] }, { onSuccess: onDone })}
      >
        Poke (check declaration)
      </Button>
    );
    if (declarationWindowPassed) {
      actions.push(
        <Button
          key="reclaim-decl"
          variant="danger"
          pending={reclaim.pending}
          onClick={() => reclaim.writeContract({ ...ddrpEscrowConfig, functionName: "reclaim", args: [BigInt(id)] }, { onSuccess: onDone })}
        >
          Reclaim (declaration window expired, anyone can call)
        </Button>
      );
    }
  }

  if (c.state === "Open") {
    if ((isVolunteer || isCamp) && !alreadyAttested) {
      actions.push(
        <div key="attest" className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <input
            value={evidenceNote}
            onChange={(e) => setEvidenceNote(e.target.value)}
            placeholder="Evidence note (e.g. photo caption)"
            className="min-w-0 flex-1 rounded-md border border-border bg-transparent px-3 py-2 text-sm placeholder:text-muted"
          />
          <Button
            pending={attest.pending}
            onClick={() => {
              const hash = captureMockEvidence(evidenceNote || (isVolunteer ? "volunteer delivery photo" : "camp signature"));
              attest.writeContract({ ...ddrpEscrowConfig, functionName: "attest", args: [BigInt(id), hash] }, { onSuccess: onDone });
            }}
          >
            Attest (evidence simulated, hash is real)
          </Button>
        </div>
      );
    }
    if ((isContributor || isNgo) && (c.attestMask & c.requiredMask) !== c.requiredMask) {
      actions.push(
        <Button
          key="freeze"
          variant="secondary"
          pending={freeze.pending}
          onClick={() => freeze.writeContract({ ...ddrpEscrowConfig, functionName: "freeze", args: [BigInt(id)] }, { onSuccess: onDone })}
        >
          Freeze
        </Button>
      );
    }
    if (deadlinePassed) {
      actions.push(
        <Button
          key="reclaim"
          variant="danger"
          pending={reclaim.pending}
          onClick={() => reclaim.writeContract({ ...ddrpEscrowConfig, functionName: "reclaim", args: [BigInt(id)] }, { onSuccess: onDone })}
        >
          Reclaim (deadline expired, anyone can call)
        </Button>
      );
    }
  }

  if (c.state === "Frozen") {
    if (isContributor || isNgo) {
      const myResume = isContributor ? c.contributorResume : c.ngoResume;
      const myCancel = isContributor ? c.contributorCancel : c.ngoCancel;
      actions.push(
        <Button
          key="resume"
          variant="secondary"
          disabled={myResume}
          pending={resume.pending}
          onClick={() => resume.writeContract({ ...ddrpEscrowConfig, functionName: "resume", args: [BigInt(id)] }, { onSuccess: onDone })}
        >
          Vote resume {myResume ? "(voted)" : ""}
        </Button>
      );
      actions.push(
        <Button
          key="cancel"
          variant="danger"
          disabled={myCancel}
          pending={cancel.pending}
          onClick={() => cancel.writeContract({ ...ddrpEscrowConfig, functionName: "cancel", args: [BigInt(id)] }, { onSuccess: onDone })}
        >
          Vote cancel {myCancel ? "(voted)" : ""}
        </Button>
      );
    }
    if (freezeWindowPassed) {
      actions.push(
        <Button
          key="thaw"
          variant="secondary"
          pending={thaw.pending}
          onClick={() => thaw.writeContract({ ...ddrpEscrowConfig, functionName: "thaw", args: [BigInt(id)] }, { onSuccess: onDone })}
        >
          Thaw (freeze window elapsed, anyone can call)
        </Button>
      );
    }
  }

  if (c.state === "Refunded") {
    if (isContributor) {
      actions.push(
        <Button
          key="withdraw"
          pending={withdraw.pending}
          onClick={() =>
            withdraw.writeContract(
              { ...ddrpEscrowConfig, functionName: "withdrawContribution", args: [BigInt(id)] },
              {
                onSuccess: () => {
                  refetchMyContribution();
                  onDone();
                },
              }
            )
          }
        >
          Withdraw my contribution (${formatUSDC(myContribution)})
        </Button>
      );
    } else {
      actions.push(
        <p key="no-contribution" className="text-sm text-muted">
          This wallet has nothing to withdraw from this commitment.
        </p>
      );
    }
  }

  if (actions.length === 0) {
    return <p className="text-sm text-muted">No action available for your connected address in the current state.</p>;
  }

  return <div className="flex flex-wrap items-center gap-2">{actions}</div>;
}
