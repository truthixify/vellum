import { describe, expect, test } from "bun:test";
import { ccc } from "@ckb-ccc/core";
import { argsToDid, didToArgs, DidCkbData } from "@ckb-ccc/did-ckb";
import { ClaimData } from "@usevellum/sdk";
import { discordSnowflakeTimestamp } from "@vellum/schemas";
import { VELLUM_REPUTATION_POLICY as policy, type ReputationAccount } from "@vellum/scoring";

import { createResolveHandler, readAccountIndex } from "../../server/resolve";
import { siteClaimScripts } from "./claim-scripts";

const now = 1_798_000_000;
const deployment = await new ccc.ClientPublicTestnet().getKnownScript(ccc.KnownScript.DidCkb);
const issuerId = didToArgs(policy.github.issuerDids[0]);
const telegramId = "9007199254740993123";
const discordId = "1234567890123456789";
const blueskyId = "did:plc:" + "a".repeat(24);
const github = (id = 42) => ({
  user_id: id,
  login: "builder",
  profile_url: "https://github.com/builder",
  account_created_at: now - 50_000_000,
});
const bluesky = (did: string) => ({
  did,
  handle: "builder.example",
  profile_url: "https://bsky.app/profile/" + did,
});

function metadata(args: string, index: number) {
  return ccc.Cell.from({
    outPoint: { txHash: "0x" + "aa".repeat(32), index },
    cellOutput: {
      capacity: 20_000_000_000n,
      lock: { ...siteClaimScripts.didLock, args: "0x" },
      type: { ...deployment, args },
    },
    outputData: DidCkbData.fromV1({ document: {} }).toHex(),
  });
}

const issuer = metadata(issuerId, 0);
const alice = metadata("0x" + "11".repeat(20), 1);
const bob = metadata("0x" + "22".repeat(20), 2);
const aliceDid = argsToDid(alice.cellOutput.type!.args);
const bobDid = argsToDid(bob.cellOutput.type!.args);

function social(
  index: number,
  platform: ReputationAccount["platform"] = "github",
  fields: object = github(),
  options: { owner?: ccc.Cell; issuedAt?: number; expiresAt?: number; issuer?: ccc.Hex } = {},
) {
  const issuedAt = options.issuedAt ?? now;
  const owner = options.owner ?? alice;
  return ccc.Cell.from({
    outPoint: { txHash: "0x" + "bb".repeat(32), index },
    cellOutput: {
      capacity: 20_000_000_000n,
      lock: { ...siteClaimScripts.didLock, args: owner.cellOutput.type!.hash() },
      type: {
        ...siteClaimScripts.claimType,
        args: ccc.hexFrom(
          ccc.bytesConcat(
            deployment.codeHash,
            ccc.hashTypeToBytes(deployment.hashType),
            policy[platform].identitySchema.hash,
          ),
        ),
      },
    },
    outputData: ClaimData.fromV1({
      issuerId: options.issuer ?? issuerId,
      nonce: "0x" + "55".repeat(32),
      issuedAt: BigInt(issuedAt),
      expiresAt: options.expiresAt === undefined ? undefined : BigInt(options.expiresAt),
      payload: { verified_at: issuedAt, ...fields },
    }).toHex(),
  });
}

function fixture(cells: ccc.Cell[], identities = [issuer, alice, bob]) {
  const client = new ccc.ClientPublicTestnet();
  client.findCellsPagedNoCache = async (key, _order, _limit, after) => ({
    cells: after ? [] : key.script.codeHash === deployment.codeHash ? identities : cells,
    lastCursor: after ? "0x" : "0x01",
  });
  client.findTransactionsPaged = async () => {
    throw new Error("Issuer read failed");
  };
  return client;
}

const request = (suffix: string, method = "GET") =>
  new Request("https://usevellum.xyz/api/resolve" + suffix, { method });

describe("Public social account lookup", () => {
  test("matches all four platforms by stable ID and publishes only the requested evidence reference", async () => {
    const client = fixture([
      social(0),
      social(1, "telegram", { user_id: telegramId, display_name: "Private display" }),
      social(2, "discord", {
        user_id: discordId,
        username: "builder",
        profile_url: "https://discord.com/users/" + discordId,
        account_created_at: discordSnowflakeTimestamp(discordId),
      }),
      social(3, "bluesky", bluesky(blueskyId)),
    ]);
    const handler = createResolveHandler(
      () => readAccountIndex(client, now),
      () => now * 1000,
    );
    for (const [platform, id] of [
      ["github", "42"],
      ["telegram", telegramId],
      ["discord", discordId],
      ["bluesky", blueskyId],
    ]) {
      const response = await handler(request("/" + platform + "/" + encodeURIComponent(id)));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(await response.json()).toEqual({
        ok: true,
        version: "1",
        network: "ckb_testnet",
        policyVersion: policy.version,
        evaluatedAt: now,
        platform,
        accountId: id,
        matches: [
          {
            did: aliceDid,
            reputation: expect.any(Number),
            verifiedAt: now,
            issuerDid: policy.github.issuerDids[0],
            claimId: expect.stringMatching(/^0x[0-9a-f]{64}$/),
          },
        ],
      });
    }
    const noMatch = await handler(request("/telegram/42"));
    expect(noMatch.status).toBe(200);
    expect(await noMatch.json()).toMatchObject({ matches: [] });
  });

  test("keeps multiple holders, deduplicates repeated claims, and respects newer account selection", async () => {
    const client = fixture([
      social(0, "github", github(10), { issuedAt: now - 20 }),
      social(1, "github", github(), { issuedAt: now - 10 }),
      social(2, "github", github(), { issuedAt: now - 10 }),
      social(3, "github", github(), { owner: bob }),
    ]);
    const handler = createResolveHandler(
      () => readAccountIndex(client, now),
      () => now * 1000,
    );
    const rewritten = await handler(request("?platform=github&id=42"));
    expect(await rewritten.json()).toMatchObject({
      matches: [
        { did: bobDid, verifiedAt: now, reputation: 160 },
        { did: aliceDid, verifiedAt: now - 10, reputation: 160 },
      ],
    });
    expect(await (await handler(request("/github/10"))).json()).toMatchObject({ matches: [] });
  });

  test("the integrator example matches the route and the exact synthetic claim", async () => {
    const client = fixture([social(1, "github", github(), { issuedAt: now - 10 })]);
    const handler = createResolveHandler(
      () => readAccountIndex(client, now),
      () => now * 1000,
    );
    const guide = await Bun.file(
      import.meta.dir + "/../../../../docs/social-account-lookup.md",
    ).text();
    const sample = JSON.parse(guide.split("```json")[1].split("```")[0]);
    expect(await (await handler(request("/github/42"))).json()).toEqual(sample);
  });

  test("community claims can affect reputation without creating additional links", async () => {
    const member = social(
      1,
      "telegram",
      {
        user_id: telegramId,
        memberships: [
          {
            chat_id: "-1009999999999",
            community_name: "Nervos Network",
            community_type: "supergroup",
            member_role: "member",
          },
        ],
      },
      { expiresAt: now + policy.telegram.communityTtlSeconds },
    );
    member.cellOutput.type!.args = ccc.hexFrom(
      ccc.bytesConcat(
        deployment.codeHash,
        ccc.hashTypeToBytes(deployment.hashType),
        policy.telegram.communitySchema.hash,
      ),
    );
    const alone = await readAccountIndex(fixture([member]), now);
    expect(alone.accounts.size).toBe(0);
    const account = social(0, "telegram", { user_id: telegramId, display_name: "Builder" });
    const linked = await readAccountIndex(fixture([account, member]), now);
    const key = "telegram:" + telegramId;
    const identity = (await readAccountIndex(fixture([account]), now)).accounts.get(key)![0];
    expect(linked.accounts.get(key)).toEqual([
      { ...identity, reputation: identity.reputation + policy.telegram.communityPoints },
    ]);
  });

  test("preserves encoded AT Protocol DIDs exactly and breaks ties by canonical DID", async () => {
    const id = "did:web:builder.example%3A8443";
    const client = fixture([
      social(1, "bluesky", bluesky(id), { owner: bob }),
      social(2, "bluesky", bluesky(id)),
    ]);
    const handler = createResolveHandler(
      () => readAccountIndex(client, now),
      () => now * 1000,
    );
    for (const prefix of [
      "/bluesky/",
      "?platform=bluesky&id=",
      "/bluesky/" + encodeURIComponent(id) + "?platform=bluesky&id=",
    ]) {
      const response = await handler(request(prefix + encodeURIComponent(id)));
      expect(await response.json()).toMatchObject({
        accountId: id,
        matches: [aliceDid, bobDid].sort().map((did) => ({ did })),
      });
    }
  });

  test("excludes untrusted, expired, future, malformed and incorrectly bound claims", async () => {
    const foreign = social(0);
    foreign.cellOutput.lock.codeHash = ccc.hexFrom("0x" + "ab".repeat(32));
    const wrongIssuer = bob.cellOutput.type!.args;
    const client = fixture([
      foreign,
      social(1, "github", github(), { issuer: wrongIssuer }),
      social(2, "github", github(), { issuedAt: now - 1, expiresAt: now }),
      social(3, "github", github(), { issuedAt: now + 1 }),
      social(4, "github", { ...github(), verified_at: now - 1 }),
      social(5, "github", { user_id: 42 }),
    ]);
    expect((await readAccountIndex(client, now)).accounts.size).toBe(0);
  });

  test("requires one live decodable subject and does not use self-reported profile fields", async () => {
    const invalid = metadata(alice.cellOutput.type!.args, 3);
    invalid.outputData = "0x";
    const duplicate = metadata(alice.cellOutput.type!.args, 4);
    for (const subjects of [[], [invalid], [alice, duplicate]]) {
      const client = fixture([social(0)], [issuer, ...subjects]);
      expect((await readAccountIndex(client, now)).accounts.size).toBe(0);
    }
    const profile = metadata(alice.cellOutput.type!.args, 5);
    profile.outputData = DidCkbData.fromV1({ document: { github: "builder" } }).toHex();
    expect((await readAccountIndex(fixture([], [issuer, profile]), now)).accounts.size).toBe(0);
  });

  test("rejects handles, noncanonical IDs, ambiguous routes and mutations before scanning", async () => {
    let reads = 0;
    const handler = createResolveHandler(async () => {
      reads++;
      throw new Error("Unexpected read");
    });
    for (const suffix of [
      "",
      "/github/",
      "/github/builder",
      "/github/1.0",
      "/github/01",
      "/github/0",
      "/github/9007199254740992",
      "/github/1%0A",
      "/discord/123",
      "/telegram/-1",
      "/telegram/123456789012345678901",
      "/bluesky/builder.example",
      "/bluesky/did:plc:short",
      "/github/%ZZ",
      "/telegram/1/2",
      "/github/1?id=2",
      "/github/1?platform=github&id=2",
      "/github/1?platform=telegram&id=1",
      "/unknown/1",
      "/__proto__/1",
      "?platform=github&id=1&id=2",
      "?id=1&id=2",
      "?platform=github&platform=telegram",
    ]) {
      const result = await handler(request(suffix));
      expect(result.status).toBe(400);
    }
    expect((await handler(request("/github/1", "OPTIONS"))).status).toBe(204);
    const post = await handler(request("/github/1", "POST"));
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, OPTIONS");
    expect(reads).toBe(0);
  });

  test("refreshes at identity expiry even within the normal cache window", async () => {
    let clock = now;
    const client = fixture([social(0, "github", github(), { expiresAt: now + 2 })]);
    const handler = createResolveHandler(
      () => readAccountIndex(client, clock),
      () => clock * 1000,
    );
    expect(await (await handler(request("/github/42"))).json()).toMatchObject({
      matches: [{ did: aliceDid }],
    });
    clock += 2;
    expect(await (await handler(request("/github/42"))).json()).toMatchObject({ matches: [] });
  });

  test("coalesces lookups and removes spent claims on refresh without serving incomplete or stale results", async () => {
    let reads = 0;
    let clock = now;
    const handler = createResolveHandler(
      async () => {
        reads++;
        if (reads === 2) return readAccountIndex(fixture([social(0)], [alice]), clock);
        return readAccountIndex(fixture(reads === 1 ? [social(0)] : []), clock);
      },
      () => clock * 1000,
    );
    const [a, b] = await Promise.all([
      handler(request("/github/42")),
      handler(request("/github/43")),
    ]);
    expect(await a.json()).toMatchObject({ matches: [{ did: aliceDid }] });
    expect(await b.json()).toMatchObject({ matches: [] });
    clock += 59;
    await handler(request("/telegram/42"));
    expect(reads).toBe(1);
    clock++;
    const failed = await handler(request("/github/42"));
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({
      ok: false,
      version: "1",
      error: { code: "service_unavailable", message: "Account lookup is temporarily unavailable." },
    });
    const refreshed = await handler(request("/github/42"));
    expect(await refreshed.json()).toMatchObject({ matches: [] });
    expect(reads).toBe(3);
  });
});
