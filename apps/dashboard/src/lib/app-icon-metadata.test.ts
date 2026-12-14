import { describe, expect, test } from "bun:test";
import { Wordmark } from "@vellum/ui";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const DASHBOARD_ROOT = new URL("../../", import.meta.url);
const SITE_ROOT = new URL("../../../site/", import.meta.url);

async function bytes(url: URL): Promise<number[]> {
  return Array.from(new Uint8Array(await Bun.file(url).arrayBuffer()));
}

describe("app icon metadata", () => {
  test("uses the same Vellum artwork in the UI and both social previews", async () => {
    const logo = renderToStaticMarkup(createElement(Wordmark));
    expect(logo).toContain('role="img"');
    expect(logo).toContain('aria-label="Vellum"');
    const artwork = logo.match(/\b(?:points|d)="[^"]+"/g) ?? [];
    expect(artwork.length).toBeGreaterThan(1);

    for (const root of [SITE_ROOT, DASHBOARD_ROOT]) {
      const preview = await Bun.file(new URL("public/og.svg", root)).text();
      for (const shape of artwork) expect(preview).toContain(shape);
    }
  });

  test("shares the compact mark with the adaptive favicon", async () => {
    const compact = renderToStaticMarkup(createElement(Wordmark, { compact: true }));
    const favicon = await Bun.file(new URL("public/favicon.svg", SITE_ROOT)).text();
    expect(compact).toContain('aria-label="Vellum"');
    expect(favicon).toContain("prefers-color-scheme: dark");
    const symbol = favicon.match(/points="[^"]+"/)?.[0];
    if (!symbol) throw new Error("Missing favicon shape");
    expect(compact).toContain(symbol);
  });

  test("uses byte-identical favicon and touch icon assets", async () => {
    await expect(bytes(new URL("public/favicon.svg", SITE_ROOT))).resolves.toEqual(
      await bytes(new URL("public/favicon.svg", DASHBOARD_ROOT)),
    );
    await expect(bytes(new URL("public/apple-touch-icon.png", SITE_ROOT))).resolves.toEqual(
      await bytes(new URL("public/apple-touch-icon.png", DASHBOARD_ROOT)),
    );
    const touchIcon = await Bun.file(
      new URL("public/apple-touch-icon.png", SITE_ROOT),
    ).arrayBuffer();
    const header = new DataView(touchIcon);
    expect([header.getUint32(16), header.getUint32(20)]).toEqual([180, 180]);
  });

  test("uses the same cache version in both app shells", async () => {
    const siteHtml = await Bun.file(new URL("index.html", SITE_ROOT)).text();
    const dashboardHtml = await Bun.file(new URL("index.html", DASHBOARD_ROOT)).text();
    const expectedLinks = ['href="/favicon.svg?v=3"', 'href="/apple-touch-icon.png?v=3"'];

    for (const link of expectedLinks) {
      expect(siteHtml).toContain(link);
      expect(dashboardHtml).toContain(link);
    }
  });
});
