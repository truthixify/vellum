import type { ccc } from "@ckb-ccc/core";
import { vellumSchemaRegistry } from "@vellum/schemas";
import { VELLUM_REPUTATION_POLICY } from "@vellum/scoring";

import { cacheSnapshot, createSnapshotClient, visitReputations } from "./reputation-snapshot.js";
import {
  DAY,
  HISTORY_DAYS,
  SCHEMA_SOURCE,
  SOURCES,
  parseExplore,
  type Source,
  type ExploreSnapshot,
} from "../src/lib/explore.js";

const CACHE_SECONDS = 120;
const SCHEMAS = new Map<string, Source>(
  Object.values(vellumSchemaRegistry).map((s) => [s.hash, SCHEMA_SOURCE[s.id]]),
);

export async function readExplore(
  client: ccc.Client,
  observedAt: number,
): Promise<ExploreSnapshot> {
  const sources = Object.fromEntries(
    Object.keys(SOURCES).map((key) => [key, { cells: 0, accepted: 0 }]),
  ) as ExploreSnapshot["sources"];
  const dailyAccepted = Array<number>(HISTORY_DAYS).fill(0);
  const issuers = new Set<string>();
  let holders = 0;
  let accepted = 0;
  let classified = 0;

  const cells = await visitReputations(
    client,
    observedAt,
    { withIdentityData: false },
    ({ claims, result }) => {
      holders++;
      for (const claim of claims.claims) {
        issuers.add(claim.issuerDid);
        const source = SCHEMAS.get(claim.schemaHash);
        if (!source) continue;
        const size = 1 + claim.duplicateCells.length;
        sources[source].cells += size;
        classified += size;
      }
      for (const record of result.evidence) {
        const source = SCHEMAS.get(record.schemaHash);
        if (!source) throw new Error("Unknown accepted schema");
        accepted++;
        sources[source].accepted++;
        const age = Math.floor(observedAt / DAY) - Math.floor(record.issuedAt / DAY);
        if (age >= 0 && age < HISTORY_DAYS) dailyAccepted[HISTORY_DAYS - 1 - age]++;
      }
    },
  );
  sources.other.cells = cells - classified;
  return parseExplore({
    network: "ckb_testnet",
    policyVersion: VELLUM_REPUTATION_POLICY.version,
    observedAt,
    cells,
    holders,
    issuers: issuers.size,
    accepted,
    sources,
    dailyAccepted,
  });
}

async function loadSnapshot() {
  return readExplore(createSnapshotClient(), Math.floor(Date.now() / 1000));
}

export function createExploreHandler(load: () => Promise<ExploreSnapshot>, clock = Date.now) {
  const read = cacheSnapshot(load, CACHE_SECONDS, clock);
  return async (request: Request): Promise<Response> => {
    if (request.method !== "GET")
      return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
    try {
      const { snapshot, remaining } = await read();
      return Response.json(snapshot, {
        headers: { "cache-control": `public, max-age=0, s-maxage=${remaining}` },
      });
    } catch {
      return Response.json(
        { status: "unavailable" },
        { status: 503, headers: { "cache-control": "no-store" } },
      );
    }
  };
}
export const handleExploreRequest = createExploreHandler(loadSnapshot);
