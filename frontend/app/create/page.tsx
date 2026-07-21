"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { decodeEventLog, keccak256, parseUnits, stringToHex, type Log } from "viem";
import { useAccount, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { ddrpEscrowConfig, DISASTER_ORACLE_ADDRESS, VOLUNTEER_BIT, CAMP_BIT } from "@/lib/contracts";
import { regionIdHash } from "@/lib/format";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

const inputClass = "rounded-md border border-border bg-transparent px-3 py-2 text-sm";

export default function CreateCommitmentPage() {
  const router = useRouter();
  const { isConnected } = useAccount();

  const [ngo, setNgo] = useState("");
  // Defaults payee to the NGO address until the user edits it directly,
  // adjusted during render (not an effect) so it doesn't fight typing.
  const [payee, setPayeeRaw] = useState("");
  const [payeeTouched, setPayeeTouched] = useState(false);
  if (!payeeTouched && payee !== ngo) setPayeeRaw(ngo);
  const setPayee = (value: string) => {
    setPayeeTouched(true);
    setPayeeRaw(value);
  };
  const [volunteer, setVolunteer] = useState("");
  const [camp, setCamp] = useState("");
  const [ctype, setCtype] = useState<"ROUTINE" | "GATED">("ROUTINE");
  const [oracle, setOracle] = useState<string>(DISASTER_ORACLE_ADDRESS ?? "");
  const [regionLabel, setRegionLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [termsText, setTermsText] = useState("");
  const [durationDays, setDurationDays] = useState("7");
  const [declarationWindowDays, setDeclarationWindowDays] = useState("30");
  const [freezeWindowDays, setFreezeWindowDays] = useState("3");
  const [fundingWindowDays, setFundingWindowDays] = useState("14");
  const [requireVolunteer, setRequireVolunteer] = useState(true);
  const [requireCamp, setRequireCamp] = useState(true);
  const [threshold, setThreshold] = useState<"1" | "2">("2");

  const { writeContract, data: hash, isPending, error: writeError } = useWriteContract();
  const { data: receipt, isLoading: isConfirming } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (!receipt) return;
    for (const log of receipt.logs as Log[]) {
      try {
        const decoded = decodeEventLog({ abi: ddrpEscrowConfig.abi, eventName: "CommitmentRegistered", ...log });
        router.push(`/commitment/${(decoded.args as unknown as { id: bigint }).id}`);
        return;
      } catch {
        // not the CommitmentRegistered log — keep scanning
      }
    }
  }, [receipt, router]);

  const requiredMask = (requireVolunteer ? VOLUNTEER_BIT : 0) | (requireCamp ? CAMP_BIT : 0);
  const canSubmit =
    isConnected && ngo && payee && volunteer && camp && amount && regionLabel && termsText && requiredMask !== 0 &&
    (ctype === "ROUTINE" || oracle);

  function submit() {
    writeContract({
      ...ddrpEscrowConfig,
      functionName: "register",
      args: [
        {
          ngo: ngo as `0x${string}`,
          payee: payee as `0x${string}`,
          volunteer: volunteer as `0x${string}`,
          camp: camp as `0x${string}`,
          oracle: (ctype === "GATED" ? oracle : ZERO_ADDRESS) as `0x${string}`,
          ctype: ctype === "GATED" ? 1 : 0,
          regionId: regionIdHash(regionLabel),
          amount: parseUnits(amount || "0", 6),
          token: process.env.NEXT_PUBLIC_USDC_ADDRESS as `0x${string}`,
          termsHash: keccak256(stringToHex(termsText)),
          duration: BigInt(Math.round(parseFloat(durationDays || "0") * 86400)),
          declarationWindow: BigInt(Math.round(parseFloat(declarationWindowDays || "0") * 86400)),
          freezeWindow: BigInt(Math.round(parseFloat(freezeWindowDays || "0") * 86400)),
          fundingWindow: BigInt(Math.round(parseFloat(fundingWindowDays || "0") * 86400)),
          requiredMask,
          threshold: Number(threshold),
        },
      ],
    });
  }

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Create a commitment</h1>
      <p className="mt-1 text-sm text-muted">
        Anyone can register a commitment — there&apos;s no admin gate on-chain. Funding is pooled and permissionless
        by default: once this is registered, any wallet can contribute toward the target, in any amount, without
        being named here.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Field label="NGO address">
          <input className={inputClass} value={ngo} onChange={(e) => setNgo(e.target.value)} placeholder="0x..." />
        </Field>
        <Field label="Payee address" hint="Who receives the released funds — usually the NGO itself.">
          <input className={inputClass} value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="0x..." />
        </Field>
        <Field label="Volunteer address" hint="One of the two delivery attestors.">
          <input className={inputClass} value={volunteer} onChange={(e) => setVolunteer(e.target.value)} placeholder="0x..." />
        </Field>
        <Field label="Camp address" hint="The other delivery attestor.">
          <input className={inputClass} value={camp} onChange={(e) => setCamp(e.target.value)} placeholder="0x..." />
        </Field>

        <Field label="Commitment type">
          <select className={inputClass} value={ctype} onChange={(e) => setCtype(e.target.value as "ROUTINE" | "GATED")}>
            <option value="ROUTINE">Routine — opens as soon as funded</option>
            <option value="GATED">Declaration-gated — opens once a disaster declaration is active</option>
          </select>
        </Field>
        {ctype === "GATED" && (
          <Field label="Oracle address" hint="The DisasterOracle this commitment's declaration is read from.">
            <input className={inputClass} value={oracle} onChange={(e) => setOracle(e.target.value)} placeholder="0x..." />
          </Field>
        )}

        <Field label="Region" hint='Human-readable, e.g. "IN-TG-warangal" — hashed client-side before it goes on-chain.'>
          <input className={inputClass} value={regionLabel} onChange={(e) => setRegionLabel(e.target.value)} />
        </Field>
        <Field label="Funding target (USDC)">
          <input className={inputClass} type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>

        <Field label="Terms" hint="Free text — hashed client-side, only the hash goes on-chain.">
          <textarea
            className={`${inputClass} sm:col-span-2`}
            rows={2}
            value={termsText}
            onChange={(e) => setTermsText(e.target.value)}
            placeholder="e.g. 500 relief kits to Camp 12, flood response"
          />
        </Field>

        <Field label="Delivery window (days)" hint="How long attestors have to deliver once opened.">
          <input className={inputClass} type="number" min="0" value={durationDays} onChange={(e) => setDurationDays(e.target.value)} />
        </Field>
        <Field label="Funding window (days)" hint="If the target isn't reached in time, anyone can unlock refunds for contributors.">
          <input className={inputClass} type="number" min="0" value={fundingWindowDays} onChange={(e) => setFundingWindowDays(e.target.value)} />
        </Field>
        {ctype === "GATED" && (
          <Field label="Declaration window (days)" hint="Max wait for a declaration before contributors can reclaim.">
            <input
              className={inputClass}
              type="number"
              min="0"
              value={declarationWindowDays}
              onChange={(e) => setDeclarationWindowDays(e.target.value)}
            />
          </Field>
        )}
        <Field label="Freeze window (days)" hint="Max pause length before anyone can thaw a frozen commitment.">
          <input className={inputClass} type="number" min="0" value={freezeWindowDays} onChange={(e) => setFreezeWindowDays(e.target.value)} />
        </Field>

        <Field label="Required attestors">
          <div className="flex gap-4 pt-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={requireVolunteer} onChange={(e) => setRequireVolunteer(e.target.checked)} />
              Volunteer
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={requireCamp} onChange={(e) => setRequireCamp(e.target.checked)} />
              Camp
            </label>
          </div>
        </Field>
        <Field label="Attestation threshold" hint="Total attestations needed to release funds (max 2 — there are only two attestor roles).">
          <select className={inputClass} value={threshold} onChange={(e) => setThreshold(e.target.value as "1" | "2")}>
            <option value="1">1</option>
            <option value="2">2</option>
          </select>
        </Field>
      </div>

      <div className="mt-8 flex items-center gap-3">
        <button
          onClick={submit}
          disabled={!canSubmit || isPending || isConfirming}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isPending || isConfirming ? "Confirming..." : "Register commitment"}
        </button>
        {!isConnected && <span className="text-sm text-muted">Connect a wallet first.</span>}
      </div>

      {writeError && <p className="mt-3 text-sm text-[var(--state-refunded)]">{writeError.message}</p>}
    </div>
  );
}
