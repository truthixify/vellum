import { describe, expect, test } from "bun:test";
import { ccc } from "@ckb-ccc/core";
import { didToArgs } from "@ckb-ccc/did-ckb";
import { ClaimData } from "@usevellum/sdk";
import {
  ckbIdlReleaseSchema,
  GITHUB_CLAIM_SCHEMA_HASH,
  rivetRepositoryBackupSchema,
} from "@vellum/schemas";
import { VELLUM_REPUTATION_POLICY } from "@vellum/scoring";
import { createExploreHandler, readExplore } from "../../server/explore";
import { siteClaimScripts } from "./claim-scripts";
import { DAY, HISTORY_DAYS, parseExplore } from "./explore";

const now = 1_798_000_000;
const trusted = didToArgs(VELLUM_REPUTATION_POLICY.github.issuerDids[0]);
const subject = "0x" + "11".repeat(20);
const stranger = ccc.hexFrom("0x" + "22".repeat(20));
const did = await new ccc.ClientPublicTestnet().getKnownScript(ccc.KnownScript.DidCkb);

function identity(args: string, index: number) {
  return ccc.Cell.from({
    outPoint: { txHash: "0x" + "33".repeat(32), index },
    cellOutput: {
      capacity: 20_000_000_000n,
      lock: { ...siteClaimScripts.didLock, args: "0x" },
      type: { ...did, args },
    },
    outputData: "0x",
  });
}
const owner = identity(subject, 0);
const issuer = identity(trusted, 1);

function claim(index: number, issuerId = trusted, issuedAt = now) {
  return ccc.Cell.from({
    outPoint: { txHash: "0x" + "44".repeat(32), index },
    cellOutput: {
      capacity: 20_000_000_000n,
      lock: { ...siteClaimScripts.didLock, args: owner.cellOutput.type!.hash() },
      type: {
        ...siteClaimScripts.claimType,
        args: ccc.hexFrom(
          ccc.bytesConcat(
            did.codeHash,
            ccc.hashTypeToBytes(did.hashType),
            GITHUB_CLAIM_SCHEMA_HASH,
          ),
        ),
      },
    },
    outputData: ClaimData.fromV1({
      issuerId,
      nonce: "0x" + "55".repeat(32),
      issuedAt: BigInt(issuedAt),
      payload: {
        user_id: 1,
        login: "builder",
        profile_url: "https://github.com/builder",
        account_created_at: now - 1000 * DAY,
        verified_at: issuedAt,
      },
    }).toHex(),
  });
}

function fixture(cells: ccc.Cell[], identities = [owner, issuer]) {
  const client = new ccc.ClientPublicTestnet();
  client.findCellsPagedNoCache = async (key, _order, _limit, after) => ({
    cells: after ? [] : key.script.codeHash === did.codeHash ? identities : cells,
    lastCursor: after ? "0x" : "0x01",
  });
  client.findTransactionsPaged = async () => {
    throw new Error("History read failed");
  };
  client.getTransaction = async () => undefined;
  return client;
}

describe("Explore activity", () => {
  test("counts unspent cells separately from distinct holders, issuers and accepted evidence", async () => {
    const invalid = claim(3);
    invalid.outputData = "0x";
    const foreign = claim(4);
    foreign.cellOutput.lock.args = "0x";
    const data = await readExplore(
      fixture(
        [claim(0), claim(1), claim(2, stranger), invalid, foreign],
        [owner, issuer, identity(stranger, 2)],
      ),
      now,
    );
    expect(data).toMatchObject({
      cells: 5,
      holders: 1,
      issuers: 2,
      accepted: 1,
      sources: { github: { cells: 3, accepted: 1 }, other: { cells: 2, accepted: 0 } },
    });
    expect(data.dailyAccepted.at(-1)).toBe(1);
    const json = JSON.stringify(data);
    for (const value of [subject, "did:ckb:", "builder", "0x", "user_id"])
      expect(json).not.toContain(value);
  });

  test("encodes the registry Rust SDK receipt vector", () => {
    const { id, example } = ckbIdlReleaseSchema;
    const data = ClaimData.fromV1({
      issuerId: "0x" + "11".repeat(20),
      nonce: ccc.hashCkb(ccc.bytesFrom(`${id}:${example.release_id}`, "utf8")),
      issuedAt: 1798000010n,
      payload: example,
    });
    expect(ccc.hashCkb(data.toHex())).toBe(
      "0x9ed4f26decf053b3f45148312948936e40b03c07c4f4f6d258d4726e357e4e3c",
    );
  });

  for (const [source, schema] of [
    ["rivet", rivetRepositoryBackupSchema],
    ["ckbIdl", ckbIdlReleaseSchema],
  ] as const) {
    test(`lists ${source} receipts from a different issuer without awarding reputation`, async () => {
      const receipt = claim(0);
      receipt.cellOutput.type!.args = ccc.hexFrom(
        ccc.bytesConcat(did.codeHash, ccc.hashTypeToBytes(did.hashType), schema.hash),
      );
      receipt.outputData = ClaimData.fromV1({
        issuerId: trusted,
        nonce: "0x" + "55".repeat(32),
        issuedAt: BigInt(now),
        payload: schema.example,
      }).toHex();

      const snapshot = parseExplore(await readExplore(fixture([receipt]), now));
      expect(snapshot.sources[source]).toEqual({ cells: 1, accepted: 0 });
      expect(snapshot.accepted).toBe(0);
    });
  }

  test("accepts a Rivet backup only once across repeated receipts", async () => {
    const issuerId = didToArgs(VELLUM_REPUTATION_POLICY.rivet.issuerDids[0]);
    const cells = [1, 2].map((index) => {
      const receipt = claim(index);
      receipt.cellOutput.type!.args = ccc.hexFrom(
        ccc.bytesConcat(
          did.codeHash,
          ccc.hashTypeToBytes(did.hashType),
          rivetRepositoryBackupSchema.hash,
        ),
      );
      receipt.outputData = ClaimData.fromV1({
        issuerId,
        nonce: "0x" + String(index).repeat(64),
        issuedAt: BigInt(now),
        payload: { ...rivetRepositoryBackupSchema.example, backed_up_at: now },
      }).toHex();
      return receipt;
    });
    const data = await readExplore(fixture(cells, [owner, identity(issuerId, 1)]), now);
    expect(data.sources.rivet).toEqual({ cells: 2, accepted: 1 });
    expect(data.dailyAccepted.at(-1)).toBe(1);
  });

  test("groups issue dates by UTC day and retains older evidence only in totals", async () => {
    const midnight = Math.floor(now / DAY) * DAY;
    for (const age of [0, 1, HISTORY_DAYS - 1, HISTORY_DAYS]) {
      const issuedAt = age === 0 ? midnight : midnight - (age - 1) * DAY - 1;
      const data = await readExplore(fixture([claim(0, trusted, issuedAt)]), now);
      expect(data.accepted).toBe(1);
      expect(data.dailyAccepted.indexOf(1)).toBe(HISTORY_DAYS - 1 - age);
    }
  });

  test("does not infer a DID from a lock without a unique live identity", async () => {
    for (const ids of [[issuer], [issuer, owner, identity(subject, 2)]]) {
      const data = await readExplore(fixture([claim(1)], ids), now);
      expect(data).toMatchObject({
        cells: 1,
        holders: 0,
        issuers: 0,
        accepted: 0,
        sources: { other: { cells: 1 } },
      });
    }
  });

  test("excludes a confirmed deactivated issuer and never requests unreviewed issuer history", async () => {
    const client = fixture([claim(0), claim(1, stranger)], [owner]);
    const creation = ccc.Transaction.from({ outputs: [issuer.cellOutput], outputsData: ["0x"] });
    const deactivation = ccc.Transaction.from({
      inputs: [{ previousOutput: { txHash: creation.hash(), index: 0 } }],
    });
    const events = [creation, deactivation];
    const queries: string[] = [];
    client.findTransactionsPaged = (async (key) => {
      queries.push(ccc.Script.from(key.script).hash());
      return {
        lastCursor: "0xff",
        transactions: events.map((tx, i) => ({
          txHash: tx.hash(),
          blockNumber: BigInt(i + 1),
          txIndex: 0n,
          cells: [{ isInput: i === 1, cellIndex: 0n }],
        })),
      };
    }) as ccc.Client["findTransactionsPaged"];
    client.getTransaction = async (hash) => {
      const transaction = events.find((tx) => tx.hash() === hash);
      return transaction
        ? ccc.ClientTransactionResponse.from({ transaction, status: "committed" })
        : undefined;
    };
    expect(await readExplore(client, now)).toMatchObject({
      cells: 2,
      holders: 1,
      issuers: 2,
      accepted: 0,
    });
    expect(queries).toEqual([issuer.cellOutput.type!.hash()]);
    client.getTransaction = async () => undefined;
    await expect(readExplore(client, now)).rejects.toThrow("Incomplete issuer");
  });

  test("stops an issuer history cursor cycle before following cached pages again", async () => {
    const client = fixture([claim(0)], [owner]);
    let pages = 0;
    client.findTransactionsPaged = (async (_key, _order, limit, after) => {
      pages++;
      return {
        lastCursor: after === "0x01" ? "0x02" : "0x01",
        transactions: Array.from({ length: Number(limit) }, () => ({
          txHash: issuer.outPoint.txHash,
          blockNumber: 1n,
          txIndex: 0n,
          cells: [{ isInput: false, cellIndex: 0n }],
        })),
      };
    }) as ccc.Client["findTransactionsPaged"];
    await expect(readExplore(client, now)).rejects.toThrow("Incomplete issuer");
    expect(pages).toBe(3);
  });

  test("rejects unavailable issuer reads and inconsistent indexer pages", async () => {
    await expect(readExplore(fixture([claim(0)], [owner]), now)).rejects.toThrow(
      "Incomplete issuer",
    );
    await expect(readExplore(fixture([claim(0), claim(0)]), now)).rejects.toThrow("Inconsistent");
    await expect(readExplore(fixture([owner]), now)).rejects.toThrow("Inconsistent");
  });

  test("continues short and full pages until the indexer returns no cells", async () => {
    const client = fixture([]);
    client.findCellsPagedNoCache = async (key, _, limit, after) => {
      if (key.script.codeHash === did.codeHash || after === "0x02")
        return { cells: [], lastCursor: "0x" };
      if (!after) return { cells: [claim(0)], lastCursor: "0x01" };
      return {
        cells: Array.from({ length: Number(limit) }, (_, i) => claim(i + 1)),
        lastCursor: "0x02",
      };
    };
    expect((await readExplore(client, now)).cells).toBe(513);
  });

  test("counts repeated evidence across SDK pages only once", async () => {
    const claims = Array.from({ length: 205 }, (_, i) => claim(i));
    const data = await readExplore(fixture(claims), now);
    expect(data.cells).toBe(205);
    expect(data.sources.github).toEqual({ cells: 205, accepted: 1 });
  });

  test("fails closed when a short page stalls or a scan never completes", async () => {
    for (const cursor of ["", "0x", "0xab", undefined]) {
      const client = fixture([]);
      let count = 0;
      client.findCellsPagedNoCache = async (key) => {
        if (key.script.codeHash === did.codeHash) return { cells: [], lastCursor: "0x" };
        return { cells: [claim(++count)], lastCursor: cursor ?? String(count) };
      };
      await expect(readExplore(client, now)).rejects.toThrow(
        cursor === undefined ? "limit" : "cursor",
      );
    }
  });

  test("rejects older refreshes and impossible evidence counts", async () => {
    const data = await readExplore(fixture([claim(0)]), now);
    expect(parseExplore(data, now)).toEqual(data);
    expect(() => parseExplore(data, now + 1)).toThrow();
    expect(() => parseExplore({ ...data, holders: 0 })).toThrow();
    expect(() => parseExplore({ ...data, issuers: 0 })).toThrow();
    expect(() =>
      parseExplore({
        ...data,
        sources: { ...data.sources, github: data.sources.other, other: data.sources.github },
      }),
    ).toThrow();
  });

  test("shares the same freshness deadline between process and CDN caches", async () => {
    const data = await readExplore(fixture([]), now);
    let elapsed = 0;
    let attempts = 0;
    const handler = createExploreHandler(
      async () => {
        attempts++;
        return { ...data, observedAt: now + elapsed };
      },
      () => (now + elapsed) * 1000,
    );
    const request = new Request("https://usevellum.xyz/api/explore");
    for (const [age, ttl] of [
      [0, 120],
      [119, 1],
      [120, 120],
    ]) {
      elapsed = age;
      expect((await handler(request)).headers.get("cache-control")).toBe(
        "public, max-age=0, s-maxage=" + ttl,
      );
    }
    expect(attempts).toBe(2);
  });

  test("distinguishes empty activity from malformed and incomplete summaries", async () => {
    const data = await readExplore(fixture([], []), now);
    expect(data.cells).toBe(0);
    expect(data.dailyAccepted).toEqual(Array(HISTORY_DAYS).fill(0));
    for (const patch of [
      { cells: 1 },
      { network: "ckb" },
      { accepted: -1 },
      { sources: {} },
      { observedAt: 0 },
      { dailyAccepted: [] },
      { dailyAccepted: Array(HISTORY_DAYS).fill(1) },
    ]) {
      expect(() => parseExplore({ ...data, ...patch })).toThrow();
    }
  });

  test("rejects mutations, retries failed reads and coalesces concurrent GETs", async () => {
    let attempts = 0;
    const handler = createExploreHandler(async () => {
      if (++attempts === 1) throw new Error("private RPC details");
      return readExplore(fixture([]), Math.floor(Date.now() / 1000));
    });
    const request = new Request("https://usevellum.xyz/api/explore");
    expect((await handler(new Request(request, { method: "POST" }))).status).toBe(405);
    const failed = await handler(request);
    expect(failed.status).toBe(503);
    expect(failed.headers.get("cache-control")).toBe("no-store");
    expect(await failed.json()).toEqual({ status: "unavailable" });
    const responses = await Promise.all([handler(request), handler(request)]);
    for (const response of [...responses, await handler(request)]) {
      expect(response.status).toBe(200);
      expect(parseExplore(await response.json()).cells).toBe(0);
    }
    expect(attempts).toBe(2);
  });
});
