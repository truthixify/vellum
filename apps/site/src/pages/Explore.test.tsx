import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider } from "@vellum/ui";
import { CKBOOST_VERIFIED_PARTNER, VELLUM_REPUTATION_POLICY } from "@vellum/scoring";

import { config, renderProfileShell } from "../../middleware";
import { SiteShell } from "../components/SiteShell";
import { HISTORY_DAYS, SOURCES, type ExploreSnapshot } from "../lib/explore";
import { profilePath } from "../lib/profile-route";
import { Explore, ExploreActivity } from "./Explore";

function snapshot(): ExploreSnapshot {
  return {
    network: "ckb_testnet",
    observedAt: Date.UTC(2026, 11, 16) / 1000,
    policyVersion: VELLUM_REPUTATION_POLICY.version,
    cells: 0,
    holders: 0,
    accepted: 0,
    issuers: 0,
    sources: Object.fromEntries(
      Object.keys(SOURCES).map((key) => [key, { cells: 0, accepted: 0 }]),
    ) as ExploreSnapshot["sources"],
    dailyAccepted: Array<number>(HISTORY_DAYS).fill(0),
  };
}

describe("Explore page", () => {
  test("links both navigation menus and keeps profiles and integrations available while loading", () => {
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <SiteShell path="/explore">
          <Explore />
        </SiteShell>
      </ThemeProvider>,
    );
    expect(html.match(/href="\/explore"/g)).toHaveLength(2);
    expect(html).toContain('href="/explore" aria-current="page"');
    expect(html).toContain("<h1>Explore Vellum</h1>");
    expect(html).not.toContain("v-network-status");
    expect(html).not.toContain("Testnet");
    expect(html).toContain("Loading activity");
    expect(html).not.toContain("No unspent Claim Cells");
    expect(html).toContain("Find a public profile by DID");
    expect(html).toContain(profilePath(VELLUM_REPUTATION_POLICY.github.issuerDids[0]));
    expect(html).toContain(profilePath(CKBOOST_VERIFIED_PARTNER.issuerDid));
    expect(html).toContain(profilePath(VELLUM_REPUTATION_POLICY.rivet.issuerDids[0]));
    expect(html).toContain("/demo/governance");
    expect(html).toContain("Registered schema");
    expect(html).toContain("Filter integrations");
  });
  test("distinguishes no live cells from no accepted evidence within the selected range", () => {
    const data = snapshot();
    const empty = renderToStaticMarkup(<ExploreActivity data={data} />);
    expect(empty).toContain("No unspent Claim Cells");
    expect(empty).not.toContain("Claim sources");
    data.cells = 1;
    data.sources.other.cells = 1;
    const html = renderToStaticMarkup(<ExploreActivity data={data} />);
    expect(html).toContain("No accepted claims issued in the last 90 days");
    expect(html).toContain("Claim sources");
    expect(html).toContain("Other");
    expect(html).not.toContain("NaN");
  });
  test("shows a cumulative UTC window distinct from all accepted records", () => {
    const data = snapshot();
    data.cells = 4;
    data.holders = 1;
    data.issuers = 1;
    data.accepted = 3;
    data.sources.ckboost = { cells: 4, accepted: 3 };
    data.dailyAccepted[0] = 1;
    data.dailyAccepted[HISTORY_DAYS - 1] = 1;
    const html = renderToStaticMarkup(<ExploreActivity data={data} />);
    expect(html).toContain("Sep 18 – Dec 16 UTC");
    expect(html).toContain("Dec 16 · 1 issued · 2 cumulative");
    expect(html).toContain("2 issued");
    expect(html).toContain("CKBoost");
    expect(html.match(/CKB Testnet/g)).toHaveLength(1);
    expect(html).toContain("complete scans of CKB Testnet");
    expect(html).toContain("One person can have several DIDs");
    expect(html).not.toContain("did:ckb:");
  });
  test("uses a canonical Explore URL for shared links", async () => {
    const shell = await Bun.file(new URL("../../index.html", import.meta.url)).text();
    expect(config.matcher).toContain("/explore");
    for (const path of ["/explore", "/explore/?from=dashboard"]) {
      const response = await renderProfileShell(
        new Request("https://usevellum.xyz" + path),
        async () => new Response(shell),
      );
      const html = await response.text();
      expect(html).toContain("<title>Explore Vellum</title>");
      expect(html).toContain('rel="canonical" href="https://usevellum.xyz/explore"');
      expect(html).toContain('property="og:url" content="https://usevellum.xyz/explore"');
    }
  });
});
