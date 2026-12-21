import type { ccc } from "@ckb-ccc/core";
import { argsToDid, DidCkbData } from "@ckb-ccc/did-ckb";
import { AT_PROTOCOL_DID_PATTERN } from "@vellum/schemas";
import { VELLUM_REPUTATION_POLICY, type ReputationAccount } from "@vellum/scoring";

import { cacheSnapshot, createSnapshotClient, visitReputations } from "./reputation-snapshot.js";

type Platform = ReputationAccount["platform"];
type Match = {
  did: string;
  reputation: number;
  verifiedAt: number;
  issuerDid: string;
  claimId: string;
};

const CACHE_SECONDS = 60;
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "cache-control": "no-store",
};

function validAccount(platform: string, id: string): platform is Platform {
  switch (platform) {
    case "github":
      return /^[1-9][0-9]{0,15}$/.test(id) && Number.isSafeInteger(Number(id));
    case "discord":
      return /^[1-9][0-9]{16,19}$/.test(id);
    case "telegram":
      return /^[1-9][0-9]{0,19}$/.test(id);
    case "bluesky":
      return id.length >= 13 && id.length <= 2048 && AT_PROTOCOL_DID_PATTERN.test(id);
    default:
      return false;
  }
}

function lookupFromUrl(url: URL) {
  const path = /^\/api\/resolve\/([^/]+)\/([^/]+)$/.exec(url.pathname);
  let platform: string;
  let id: string;
  if (path) {
    platform = path[1];
    try {
      id = decodeURIComponent(path[2]);
    } catch {
      return;
    }
  } else {
    if (url.pathname !== "/api/resolve") return;
    platform = url.searchParams.get("platform") ?? "";
    id = url.searchParams.get("id") ?? "";
  }
  // A rewrite can supply path parameters in the query. Never accept conflicting IDs.
  if (
    url.search &&
    (url.searchParams.size !== 2 ||
      url.searchParams.get("platform") !== platform ||
      url.searchParams.get("id") !== id)
  )
    return;
  if (validAccount(platform, id)) return { platform, id };
}

export async function readAccountIndex(client: ccc.Client, observedAt: number) {
  const accounts = new Map<string, Match[]>();
  let validUntil = observedAt + CACHE_SECONDS;
  await visitReputations(
    client,
    observedAt,
    { withIdentityData: true },
    ({ identity, claims, result }) => {
      // Require the same decodable live metadata as the DID resolver. Profile fields
      // and self-reported handles never participate in account matching.
      try {
        DidCkbData.decode(identity.outputData);
      } catch {
        return;
      }
      const did = argsToDid(identity.cellOutput.type!.args);
      for (const record of result.evidence) {
        const { account } = record;
        if (
          !account ||
          record.schemaHash !== VELLUM_REPUTATION_POLICY[account.platform].identitySchema.hash
        )
          continue;
        const claim = claims.claims.find((item) => item.claimId === record.claim.claimId);
        if (!claim) throw new Error("Missing identity claim reference");
        if (claim.expiresAt !== undefined && claim.expiresAt < BigInt(validUntil)) {
          validUntil = Number(claim.expiresAt);
        }
        const key = account.platform + ":" + account.id;
        const matches = accounts.get(key) ?? [];
        matches.push({
          did,
          reputation: result.overall.score,
          verifiedAt: account.verifiedAt,
          issuerDid: record.issuerDid,
          claimId: claim.claimId,
        });
        accounts.set(key, matches);
      }
    },
  );
  for (const matches of accounts.values()) {
    matches.sort(
      (a, b) => b.verifiedAt - a.verifiedAt || (a.did < b.did ? -1 : a.did > b.did ? 1 : 0),
    );
  }
  return { observedAt, validUntil, accounts };
}

function failure(status: number, code: string, message: string) {
  return Response.json(
    { ok: false, version: "1", error: { code, message } },
    { status, headers: status === 405 ? { ...cors, allow: "GET, OPTIONS" } : cors },
  );
}

export function createResolveHandler(
  load: () => ReturnType<typeof readAccountIndex>,
  clock = Date.now,
) {
  const read = cacheSnapshot(load, CACHE_SECONDS, clock);
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET")
      return failure(405, "method_not_allowed", "Use GET for account lookup.");
    const lookup = lookupFromUrl(new URL(request.url));
    if (!lookup)
      return failure(400, "invalid_request", "Supply one platform and its stable account ID.");
    const { platform, id } = lookup;
    try {
      const { snapshot, remaining } = await read();
      if (!remaining) throw new Error("Lookup snapshot expired");
      return Response.json(
        {
          ok: true,
          version: "1",
          network: "ckb_testnet",
          policyVersion: VELLUM_REPUTATION_POLICY.version,
          evaluatedAt: snapshot.observedAt,
          platform,
          accountId: id,
          matches: snapshot.accounts.get(platform + ":" + id) ?? [],
        },
        { headers: cors },
      );
    } catch {
      return failure(503, "service_unavailable", "Account lookup is temporarily unavailable.");
    }
  };
}

export const handleResolveRequest = createResolveHandler(() =>
  readAccountIndex(createSnapshotClient(), Math.floor(Date.now() / 1000)),
);
