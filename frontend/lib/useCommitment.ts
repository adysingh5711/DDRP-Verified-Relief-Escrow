"use client";

import { useMemo } from "react";
import { useReadContract, useWatchContractEvent } from "wagmi";
import { ddrpEscrowConfig, CTYPE_NAMES } from "@/lib/contracts";

export type LiveCommitment = {
  funder: string; // first contributor, display-only — no special rights
  ngo: string;
  payee: string;
  volunteer: string;
  camp: string;
  oracle: string;
  ctype: (typeof CTYPE_NAMES)[number];
  regionId: `0x${string}`;
  amount: bigint; // funding target
  token: string;
  termsHash: `0x${string}`;
  duration: bigint;
  declarationWindow: bigint;
  freezeWindow: bigint;
  fundedAt: bigint;
  openedAt: bigint;
  frozenAt: bigint;
  state: "Registered" | "AwaitingDeclaration" | "Open" | "Released" | "Frozen" | "Refunded";
  attestMask: number;
  requiredMask: number;
  threshold: number;
  contributorResume: boolean;
  ngoResume: boolean;
  contributorCancel: boolean;
  ngoCancel: boolean;
  raised: bigint; // contributed so far in the current round, toward `amount`
  registeredAt: bigint; // start-of-round timestamp; reset when a new round begins
  fundingWindow: bigint; // max time to reach `amount` before anyone can abandonIfUnderfunded
  totalContributed: bigint; // lifetime sum of every contribution ever made, across all rounds
  totalReleased: bigint; // lifetime sum actually released to payee, across all rounds
  round: bigint; // current round index, starts at 0, increments on every release
};

const STATE_NAMES: LiveCommitment["state"][] = [
  "Registered",
  "AwaitingDeclaration",
  "Open",
  "Released",
  "Frozen",
  "Refunded",
];

// commitments(id) returns the struct's 31 fields as a positional tuple —
// this is the one place that ordering is decoded into a named shape the
// rest of the UI reads. raised/registeredAt/fundingWindow/totalContributed/
// totalReleased/round are appended at the end (not inlined next to their
// logical neighbors) so this tuple never has to be reindexed if the
// contract grows another trailing field.
function toLiveCommitment(tuple: readonly unknown[]): LiveCommitment {
  const t = tuple as readonly [
    string, string, string, string, string, string,
    number, `0x${string}`, bigint, string, `0x${string}`,
    bigint, bigint, bigint, bigint, bigint, bigint,
    number, number, number, number,
    boolean, boolean, boolean, boolean,
    bigint, bigint, bigint, bigint, bigint, bigint,
  ];
  return {
    funder: t[0],
    ngo: t[1],
    payee: t[2],
    volunteer: t[3],
    camp: t[4],
    oracle: t[5],
    ctype: CTYPE_NAMES[t[6]],
    regionId: t[7],
    amount: t[8],
    token: t[9],
    termsHash: t[10],
    duration: t[11],
    declarationWindow: t[12],
    freezeWindow: t[13],
    fundedAt: t[14],
    openedAt: t[15],
    frozenAt: t[16],
    state: STATE_NAMES[t[17]],
    attestMask: t[18],
    requiredMask: t[19],
    threshold: t[20],
    contributorResume: t[21],
    ngoResume: t[22],
    contributorCancel: t[23],
    ngoCancel: t[24],
    raised: t[25],
    registeredAt: t[26],
    fundingWindow: t[27],
    totalContributed: t[28],
    totalReleased: t[29],
    round: t[30],
  };
}

export function useCommitment(id: string) {
  const idArg = BigInt(id);

  const { data, refetch, isLoading, error } = useReadContract({
    ...ddrpEscrowConfig,
    functionName: "commitments",
    args: [idArg],
  });

  // D7: live chain reads + watched events, so demo state flips (fund,
  // poke, attest, release, freeze, resume, refund) land in the same block
  // instead of waiting on subgraph indexing lag.
  useWatchContractEvent({
    ...ddrpEscrowConfig,
    onLogs: (logs) => {
      if (logs.some((log) => "args" in log && (log.args as { id?: bigint })?.id === idArg)) {
        refetch();
      }
    },
  });

  const commitment = useMemo(() => (data ? toLiveCommitment(data as readonly unknown[]) : undefined), [data]);

  return { commitment, refetch, isLoading, error };
}
