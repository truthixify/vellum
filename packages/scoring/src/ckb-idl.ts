import type { Claim } from "@usevellum/sdk";
import { ckbIdlReleaseSchema } from "@vellum/schemas";

export type CkbIdlReleasePolicy = {
  issuerDid: string;
  pointsPerPackage: number;
  maximum: number;
};

/** Evaluate registry receipts independently of the published Vellum score. */
export function scoreCkbIdlReleases(
  claims: readonly Claim[],
  subjectLockHash: Claim["subjectLockHash"],
  evaluatedAt: number,
  policy: CkbIdlReleasePolicy,
): number {
  if (
    !/^did:ckb:[a-z2-7]{32}$/.test(policy.issuerDid) ||
    !/^0x[0-9a-f]{64}$/.test(subjectLockHash) ||
    ![policy.pointsPerPackage, policy.maximum, evaluatedAt].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    )
  ) {
    throw new TypeError("Invalid registry scoring parameters");
  }
  const now = BigInt(evaluatedAt);
  const releases = new Map<string, string | null>();
  for (const claim of claims) {
    if (
      claim.schemaHash !== ckbIdlReleaseSchema.hash ||
      claim.issuerDid !== policy.issuerDid ||
      claim.subjectLockHash !== subjectLockHash ||
      claim.issuerState.status !== "active" ||
      claim.issuedAt > now ||
      (claim.expiresAt !== undefined && claim.expiresAt <= now)
    ) {
      continue;
    }
    let payload: ReturnType<typeof ckbIdlReleaseSchema.parse>;
    try {
      payload = ckbIdlReleaseSchema.parse(claim.payload);
    } catch {
      continue;
    }
    if (BigInt(payload.published_at) > claim.issuedAt) continue;
    const key = `${payload.namespace}/${payload.package}`;
    const prior = releases.get(payload.release_id);
    releases.set(payload.release_id, prior === undefined || prior === key ? key : null);
  }
  const packages = new Set(releases.values());
  packages.delete(null);
  return Math.min(policy.maximum, packages.size * policy.pointsPerPackage);
}
