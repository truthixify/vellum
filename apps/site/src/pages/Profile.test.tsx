import { describe, expect, test } from "bun:test";
import type { Claim } from "@usevellum/sdk";
import {
  GITHUB_CONTRIBUTION_CLAIM_TTL_SECONDS,
  githubContributionSchema,
  githubIdentitySchema,
} from "@vellum/schemas";
import { scoreReputation, VELLUM_REPUTATION_POLICY } from "@vellum/scoring";
import { renderToStaticMarkup } from "react-dom/server";

import { parsePublicReputationResponse } from "../lib/reputation";
import { ClaimLedger, Profile } from "./Profile";

const DID = "did:ckb:fn7u37m7vwerr4ojysgdwwp4mescjtrp";

describe("public profile page", () => {
  test("renders the wallet-free profile lookup as the profile index", () => {
    const html = renderToStaticMarkup(<Profile />);
    expect(html).toContain("Find a public profile");
    expect(html).toContain("did:ckb identifier");
    expect(html).toContain("View profile");
  });

  test("distinguishes historical work from fresh or excluded evidence at evaluation time", () => {
    const expiry =
      githubContributionSchema.example.verified_at + GITHUB_CONTRIBUTION_CLAIM_TTL_SECONDS;
    const [identity, work] = [githubIdentitySchema, githubContributionSchema].map(
      (schema, index) =>
        ({
          claimId: `0x${String(index + 1).repeat(64)}`,
          issuerDid: VELLUM_REPUTATION_POLICY.github.issuerDids[0],
          issuerState: { status: "active" },
          schemaHash: schema.hash,
          issuedAt: BigInt(schema.example.verified_at),
          expiresAt: schema === githubContributionSchema ? BigInt(expiry) : undefined,
          payload: schema.example,
          cell: { outPoint: { txHash: `0x${String(index + 3).repeat(64)}`, index: 0n } },
          duplicateCells: [],
        }) as unknown as Claim,
    );

    function render(evaluatedAt: number, claims: Claim[]) {
      const result = scoreReputation({ claims: { claims, invalid: [] }, evaluatedAt });
      const reputation = parsePublicReputationResponse(
        { ok: true, version: "1", network: "ckb_testnet", subject: DID, ...result },
        DID,
      );
      if (reputation.status !== "available") throw new Error("Expected a score");
      return renderToStaticMarkup(<ClaimLedger claims={claims} reputation={reputation} />);
    }

    const fresh = render(expiry - 1, [identity, work]);
    const historical = render(expiry, [identity, work]);
    const unlinked = render(expiry, [work]);
    expect(fresh).not.toContain("Historical work");
    expect(fresh).toContain("+90");
    expect(historical).toContain("Historical work");
    expect(historical).toContain("+90");
    expect(unlinked).toContain("Excluded");
    expect(unlinked).not.toContain("Historical work");
  });

  test("renders deterministic invalid and loading states on direct requests", () => {
    const invalid = renderToStaticMarkup(<Profile invalidPath />);
    expect(invalid).toContain("This is not a valid did:ckb profile");

    const loading = renderToStaticMarkup(<Profile did={DID} />);
    expect(loading).toContain('aria-label="Loading public profile"');
    expect(loading).toContain("Loading identity, Claim Cells, and reputation.");
  });
});
