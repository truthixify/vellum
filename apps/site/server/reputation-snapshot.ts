import { ccc } from "@ckb-ccc/core";
import { filterCell } from "@ckb-ccc/core/advanced";
import { argsToDid } from "@ckb-ccc/did-ckb";
import { readClaims, type ReadClaimsResult } from "@usevellum/sdk";
import {
  scoreReputation,
  VELLUM_REPUTATION_POLICY,
  type AvailableReputationResult,
} from "@vellum/scoring";

import { PublicJsonRpcTransport } from "../src/lib/public-rpc.js";
import { siteClaimScripts } from "../src/lib/claim-scripts.js";

const TESTNET_RPC = "https://testnet.ckbapp.dev";
const PAGE_SIZE = 512;
const MAX_PAGES = 20;
const REVIEWED_ISSUERS = new Set<string>([
  ...VELLUM_REPUTATION_POLICY.github.issuerDids,
  ...VELLUM_REPUTATION_POLICY.discord.issuerDids,
  ...VELLUM_REPUTATION_POLICY.telegram.issuerDids,
  ...VELLUM_REPUTATION_POLICY.bluesky.issuerDids,
  ...VELLUM_REPUTATION_POLICY.ckboost.issuerDids,
  ...VELLUM_REPUTATION_POLICY.rivet.issuerDids,
]);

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

  for (let i = 0; i <= MAX_PAGES; i++) {
    const page = await client.findCellsPagedNoCache(query, "asc", PAGE_SIZE, after);
    // A provider can return fewer cells than requested while a cursor still has results.
    if (page.cells.length === 0) return cells;
    if (i === MAX_PAGES) break;
    if (page.cells.length > PAGE_SIZE) throw new Error("Oversized indexer page");
    for (const cell of page.cells) {
      const key = cell.outPoint.toHex();
      if (!filterCell(query, cell) || outputs.has(key))
        throw new Error("Inconsistent indexer results");
      outputs.add(key);
      cells.push(cell);
    }
    if (!page.lastCursor || page.lastCursor === "0x" || cursors.has(page.lastCursor))
      throw new Error("Indexer cursor stalled");
    cursors.add(page.lastCursor);
    after = page.lastCursor;
  }
  throw new Error("Indexer scan exceeded its limit");
}

// Answer the SDK's exact subject and issuer queries from the same two scans.
class SnapshotClient extends ccc.ClientPublicTestnet {
  readonly claims = new Map<string, ccc.Cell[]>();
  readonly identities = new Map<string, ccc.Cell[]>();

  constructor(client: ccc.Client, claims: ccc.Cell[], identities: ccc.Cell[]) {
    super({
      url: TESTNET_RPC,
      fallbacks: [],
      transport: {
        async request() {
          throw new Error("Unsupported snapshot request");
        },
      },
    });
    // Only reviewed issuers can require history to distinguish deactivation from a failed read.
    const history = new Map<string, Promise<ccc.ClientFindTransactionsGroupedResponse>>();
    const transactions = new Map<string, ReturnType<ccc.Client["getTransaction"]>>();
    this.findTransactionsPaged = ((key, order, limit, after) => {
      if (
        !key.groupByTransaction ||
        key.scriptType !== "type" ||
        key.scriptSearchMode !== "exact" ||
        order !== "asc" ||
        !REVIEWED_ISSUERS.has(argsToDid(key.script.args))
      ) {
        throw new Error("Unsupported issuer history query");
      }
      const prefix = ccc.Script.from(key.script).hash() + ":" + limit + ":";
      const id = prefix + after;
      const cached = history.get(id);
      if (cached) return cached;
      if (history.size >= MAX_PAGES) throw new Error("Issuer history exceeded its page limit");
      const page = client
        .findTransactionsPaged({ ...key, groupByTransaction: true }, order, limit, after)
        .then((page) => {
          if (page.transactions.length >= Number(limit) && history.has(prefix + page.lastCursor))
            throw new Error("Issuer history cursor stalled");
          return page;
        });
      history.set(id, page);
      return page;
    }) as ccc.Client["findTransactionsPaged"];
    this.getTransaction = (hash) => {
      const id = ccc.hexFrom(hash);
      const cached = transactions.get(id);
      if (cached) return cached;
      const transaction = client.getTransaction(id);
      transactions.set(id, transaction);
      return transaction;
    };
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
    const cells = group.slice(start, end);
    if (!cells.every((cell) => filterCell(key, cell)))
      throw new Error("Inconsistent snapshot query");
    return { cells, lastCursor: String(end) };
  };
}

type SubjectRecord = {
  identity: ccc.Cell;
  claims: ReadClaimsResult;
  result: AvailableReputationResult;
};

export async function visitReputations(
  client: ccc.Client,
  observedAt: number,
  options: { withIdentityData: boolean },
  visit: (record: SubjectRecord) => void,
): Promise<number> {
  const did = await client.getKnownScript(ccc.KnownScript.DidCkb);
  const [cells, identities] = await Promise.all([
    scan(client, siteClaimScripts.claimType, true),
    scan(client, did, options.withIdentityData),
  ]);
  const snapshot = new SnapshotClient(client, cells, identities);

  for (const group of snapshot.claims.values()) {
    const lock = group[0].cellOutput.lock;
    const owners = snapshot.identities.get(lock.args);
    if (
      lock.codeHash !== siteClaimScripts.didLock.codeHash ||
      lock.hashType !== siteClaimScripts.didLock.hashType ||
      owners?.length !== 1
    )
      continue;
    const claims = await readClaims({
      client: snapshot,
      scripts: siteClaimScripts,
      filter: { subject: { lock }, evaluationTime: observedAt, order: "asc" },
    });
    const result = scoreReputation({ claims, evaluatedAt: observedAt });
    if (result.status !== "available") throw new Error("Incomplete issuer read");
    visit({ identity: owners[0], claims, result });
  }
  return cells.length;
}

export function createSnapshotClient() {
  const deadline = AbortSignal.timeout(16_000);
  const transport = new PublicJsonRpcTransport(TESTNET_RPC, 8000, (url, init) =>
    fetch(url, {
      ...init,
      signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
    }),
  );
  return new ccc.ClientPublicTestnet({ url: TESTNET_RPC, fallbacks: [], transport });
}

// Only a complete scan can replace the snapshot. Different lookups share one in-flight read.
export function cacheSnapshot<T extends { observedAt: number; validUntil?: number }>(
  load: () => Promise<T>,
  lifetime: number,
  clock: () => number,
) {
  const remaining = (snapshot: T) => {
    const end = Math.min(snapshot.observedAt + lifetime, snapshot.validUntil ?? Infinity);
    const now = Math.floor(clock() / 1000);
    return now < snapshot.observedAt ? 0 : Math.max(0, end - now);
  };
  let pending: Promise<T> | undefined;
  let last: T | undefined;
  return async () => {
    if (!last || remaining(last) === 0) {
      pending ??= load().finally(() => {
        pending = undefined;
      });
      last = await pending;
    }
    return { snapshot: last, remaining: remaining(last) };
  };
}
