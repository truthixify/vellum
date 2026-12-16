import { ccc } from "@ckb-ccc/core";
import { filterCell } from "@ckb-ccc/core/advanced";
import { readClaims } from "@usevellum/sdk";
import { vellumSchemaRegistry } from "@vellum/schemas";
import { scoreReputation, VELLUM_REPUTATION_POLICY } from "@vellum/scoring";

import { siteClaimScripts } from "../src/lib/claim-scripts.js";
import {
  DAY,
  HISTORY_DAYS,
  SCHEMA_SOURCE,
  SOURCES,
  parseExplore,
  type Source,
  type ExploreSnapshot,
} from "../src/lib/explore.js";

const TESTNET_RPC = "https://testnet.ckbapp.dev";
const CACHE_SECONDS = 120;
const PAGE_SIZE = 512;
const MAX_PAGES = 20;
const SCHEMAS = new Map<string, Source>(
  Object.values(vellumSchemaRegistry).map((s) => [s.hash, SCHEMA_SOURCE[s.id]]),
);

async function scan(client: ccc.Client, script: ccc.ScriptInfoLike, withData: boolean) {
  const query = {
    script: ccc.Script.from({ codeHash: script.codeHash, hashType: script.hashType, args: "0x" }),
    scriptType: "type",
    scriptSearchMode: "prefix",
    withData,
  } as const;
  const cells: ccc.Cell[] = [];
  const outputs = new Set<string>();
  const cursors = new Set<string>();
  let after: string | undefined;

  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await client.findCellsPagedNoCache(query, "asc", PAGE_SIZE, after);
    if (page.cells.length > PAGE_SIZE) throw new Error("Oversized indexer page");
    for (const cell of page.cells) {
      const key = cell.outPoint.toHex();
      if (!filterCell(query, cell) || outputs.has(key))
        throw new Error("Inconsistent indexer results");
      outputs.add(key);
      cells.push(cell);
    }
    if (page.cells.length < PAGE_SIZE) return cells;
    if (!page.lastCursor || cursors.has(page.lastCursor)) throw new Error("Indexer cursor stalled");
    cursors.add(page.lastCursor);
    after = page.lastCursor;
  }
  throw new Error("Indexer scan exceeded its limit");
}

// Answer the SDK's exact subject and issuer queries from the same two scans.
class SnapshotClient extends ccc.ClientPublicTestnet {
  readonly claims = new Map<string, ccc.Cell[]>();
  readonly identities = new Map<string, ccc.Cell[]>();

  constructor(claims: ccc.Cell[], identities: ccc.Cell[]) {
    super({
      url: TESTNET_RPC,
      fallbacks: [],
      transport: {
        async request() {
          throw new Error("History is unavailable in the live snapshot");
        },
      },
    });
    for (const cell of claims) {
      const key = cell.cellOutput.lock.hash();
      const group = this.claims.get(key) ?? [];
      group.push(cell);
      this.claims.set(key, group);
    }
    for (const cell of identities) {
      const type = cell.cellOutput.type!;
      if (ccc.bytesFrom(type.args).length !== 20) continue;
      const key = type.hash();
      const group = this.identities.get(key) ?? [];
      group.push(cell);
      this.identities.set(key, group);
    }
  }

  override findCellsPagedNoCache: ccc.Client["findCellsPagedNoCache"] = async (
    key,
    order,
    limit,
    after,
  ) => {
    if (key.scriptSearchMode !== "exact" || order !== "asc" || !limit)
      throw new Error("Unsupported snapshot query");
    const index = key.scriptType === "lock" ? this.claims : this.identities;
    const group = index.get(ccc.Script.from(key.script).hash()) ?? [];
    const start = Number(after ?? 0);
    const end = start + Number(limit);
    return {
      cells: group.filter((c) => filterCell(key, c)).slice(start, end),
      lastCursor: String(end),
    };
  };
}

export async function readExplore(
  client: ccc.Client,
  observedAt: number,
): Promise<ExploreSnapshot> {
  const did = await client.getKnownScript(ccc.KnownScript.DidCkb);
  const [cells, identities] = await Promise.all([
    scan(client, siteClaimScripts.claimType, true),
    scan(client, did, false),
  ]);
  const snapshot = new SnapshotClient(cells, identities);
  const sources = Object.fromEntries(
    Object.keys(SOURCES).map((key) => [key, { cells: 0, accepted: 0 }]),
  ) as ExploreSnapshot["sources"];
  const dailyAccepted = Array<number>(HISTORY_DAYS).fill(0);
  const issuers = new Set<string>();
  let holders = 0;
  let accepted = 0;
  let classified = 0;

  for (const group of snapshot.claims.values()) {
    const lock = group[0].cellOutput.lock;
    if (
      lock.codeHash !== siteClaimScripts.didLock.codeHash ||
      lock.hashType !== siteClaimScripts.didLock.hashType ||
      snapshot.identities.get(lock.args)?.length !== 1
    )
      continue;
    holders++;
    const claims = await readClaims({
      client: snapshot,
      scripts: siteClaimScripts,
      filter: { subject: { lock }, evaluationTime: observedAt, order: "asc" },
    });
    for (const claim of claims.claims) {
      issuers.add(claim.issuerDid);
      const source = SCHEMAS.get(claim.schemaHash);
      if (!source) continue;
      const size = 1 + claim.duplicateCells.length;
      sources[source].cells += size;
      classified += size;
    }
    const result = scoreReputation({ claims, evaluatedAt: observedAt });
    if (result.status !== "available") throw new Error("Incomplete issuer read");
    for (const record of result.evidence) {
      const source = SCHEMAS.get(record.schemaHash);
      if (!source) throw new Error("Unknown accepted schema");
      accepted++;
      sources[source].accepted++;
      const age = Math.floor(observedAt / DAY) - Math.floor(record.issuedAt / DAY);
      if (age >= 0 && age < HISTORY_DAYS) dailyAccepted[HISTORY_DAYS - 1 - age]++;
    }
  }
  sources.other.cells = cells.length - classified;
  return parseExplore({
    network: "ckb_testnet",
    policyVersion: VELLUM_REPUTATION_POLICY.version,
    observedAt,
    cells: cells.length,
    holders,
    issuers: issuers.size,
    accepted,
    sources,
    dailyAccepted,
  });
}

async function loadSnapshot() {
  const client = new ccc.ClientPublicTestnet({ url: TESTNET_RPC, fallbacks: [], timeout: 8000 });
  return readExplore(client, Math.floor(Date.now() / 1000));
}

export function createExploreHandler(load: () => Promise<ExploreSnapshot>) {
  let pending: Promise<ExploreSnapshot> | undefined;
  let last: ExploreSnapshot | undefined;
  return async (request: Request): Promise<Response> => {
    if (request.method !== "GET")
      return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
    try {
      if (!last || Date.now() / 1000 - last.observedAt >= CACHE_SECONDS) {
        pending ??= load().finally(() => {
          pending = undefined;
        });
        last = await pending;
      }
      return Response.json(last, {
        headers: { "cache-control": `public, max-age=0, s-maxage=${CACHE_SECONDS}` },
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
