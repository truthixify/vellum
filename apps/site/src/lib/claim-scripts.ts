import { ccc } from "@ckb-ccc/core";
import type { ClaimScriptConfigLike } from "@usevellum/sdk";

import deployment from "../../../../deployments/testnet.json" with { type: "json" };

function scriptInfo(
  contract: (typeof deployment.contracts)[keyof typeof deployment.contracts],
): ccc.ScriptInfoLike {
  return {
    codeHash: contract.codeHash,
    hashType: contract.hashType,
    cellDeps: [
      {
        cellDep: {
          outPoint: contract.outPoint,
          depType: contract.depType,
        },
      },
    ],
  };
}

export const siteClaimScripts = {
  claimType: scriptInfo(deployment.contracts.claimType),
  didLock: scriptInfo(deployment.contracts.didLock),
} satisfies ClaimScriptConfigLike;
