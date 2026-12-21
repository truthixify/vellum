import { describe, expect, test } from "bun:test";
import { ckbIdlReleaseSchema as schema } from "../registry";

describe("CKB Script Registry publication", () => {
  const example = schema.example;
  test("accepts registry coordinates and canonical SemVer", () => {
    for (const version of [
      "0.0.0",
      "0.1.0-0.0a+001",
      "18446744073709551615.1.2",
      "1.0.0+" + "a".repeat(122),
    ]) {
      expect(schema.parse({ ...example, version }).version).toBe(version);
    }
  });

  test("rejects private extras, malformed release IDs and invalid timestamps", () => {
    for (const patch of [
      { github_user_id: "42" },
      { namespace: "Invalid" },
      { package: "a".repeat(65) },
      { release_id: example.release_id.toUpperCase() },
      { release_id: example.release_id.replace("-470e", "-170e") },
      { published_at: 0 },
      { published_at: 1.5 },
      { published_at: Number.MAX_SAFE_INTEGER + 1 },
    ])
      expect(() => schema.parse({ ...example, ...patch })).toThrow();
    for (const value of [null, [], {}, { namespace: "acme" }])
      expect(() => schema.parse(value)).toThrow();
  });

  test("enforces registry version limits", () => {
    for (const version of [
      "v1.0.0",
      "01.0.0",
      "0.01.0",
      "1.0.1-rc.01",
      "1.0.1+foo.",
      "1.0.0+" + "a".repeat(123),
      "18446744073709551616.0.0",
      "1.0.1\n",
    ]) {
      expect(() => schema.parse({ ...example, version })).toThrow();
    }
  });
});
