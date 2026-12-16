import { describe, expect, test } from "bun:test";
import { ccc } from "@ckb-ccc/core";
import { didToArgs } from "@ckb-ccc/did-ckb";
import { ClaimData } from "@usevellum/sdk";
import { GITHUB_CLAIM_SCHEMA_HASH } from "@vellum/schemas";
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
  client.findCellsPagedNoCache = async (key) => ({
    cells: key.script.codeHash === did.codeHash ? identities : cells,
    lastCursor: "0x",
  });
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

  test("rejects unavailable issuer reads and inconsistent indexer pages", async () => {
    await expect(readExplore(fixture([claim(0)], [owner]), now)).rejects.toThrow(
      "Incomplete issuer",
    );
    await expect(readExplore(fixture([claim(0), claim(0)]), now)).rejects.toThrow("Inconsistent");
    await expect(readExplore(fixture([owner]), now)).rejects.toThrow("Inconsistent");
  });

  test("continues a full page and rejects a missing cursor", async () => {
    const client = fixture([]);
    let cursor = "0xff";
    client.findCellsPagedNoCache = async (key, _, limit, after) => {
      if (key.script.codeHash === did.codeHash) return { cells: [], lastCursor: "" };
      return {
        cells: after
          ? [claim(Number(limit))]
          : Array.from({ length: Number(limit) }, (_, i) => claim(i)),
        lastCursor: cursor,
      };
    };
    expect((await readExplore(client, now)).cells).toBe(513);
    cursor = "";
    await expect(readExplore(client, now)).rejects.toThrow("cursor");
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
