import { expect, test } from "bun:test";
import { ccc } from "@ckb-ccc/core";
import { didToArgs } from "@ckb-ccc/did-ckb";

import cases from "../../../claim-v1.vectors.json";
import { ClaimData } from "./codec";
import { buildClaimCell } from "./write";

for (const vector of cases) {
  test(`V1 Claim Cell compatibility with Rust: ${vector.name}`, () => {
    const { claimType, didType, subjectDid, input, expected } = vector;
    const args = subjectDid
      ? ccc.Script.from({ ...didType, args: didToArgs(subjectDid) }).hash()
      : vector.lockArgs;
    expect(args).toBe(vector.lockArgs);

    const subjectLock = { ...vector.lock, args };
    const cell = buildClaimCell<unknown>({
      claimType: { ...claimType, cellDeps: [] },
      didCkb: { ...didType, cellDeps: [] },
      subjectLock,
      input: { ...input, subject: subjectDid ? { did: subjectDid } : { lock: subjectLock } },
    });

    expect(ccc.hexFrom(cell.output.toBytes())).toBe(ccc.hexFrom(expected.output));
    expect(cell.outputData).toBe(ccc.hexFrom(expected.outputData));
    expect(cell.output.capacity).toBe(BigInt(expected.capacity));
    expect(cell.claimId).toBe(ccc.hexFrom(expected.claimId));
    expect(ClaimData.decode(expected.outputData).value.payload).toEqual(input.payload);
  });
}
