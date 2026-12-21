import type { RivetRepositoryBackupClaimPayload } from "@vellum/schemas";
import type { ReputationPolicyV10 } from "./types.js";

type Backup = {
  claimId: string;
  payload: RivetRepositoryBackupClaimPayload;
};

export function scoreRivetBackups<T extends Backup>(
  candidates: readonly T[],
  policy: ReputationPolicyV10["rivet"],
  availablePoints: number,
) {
  const repositories = new Set<string>();
  const anchors = new Set<string>();
  let remaining = Math.min(availablePoints, policy.maximum);
  return [...candidates]
    .sort(
      (a, b) =>
        a.payload.backed_up_at - b.payload.backed_up_at ||
        (a.claimId < b.claimId ? -1 : a.claimId > b.claimId ? 1 : 0),
    )
    .map((candidate) => {
      const { github_repository_id, snapshot_tx_hash, snapshot_output_index } = candidate.payload;
      const anchor = `${snapshot_tx_hash}:${snapshot_output_index}`;
      if (repositories.has(github_repository_id) || anchors.has(anchor)) {
        return { candidate, duplicate: true, points: 0 };
      }
      repositories.add(github_repository_id);
      anchors.add(anchor);
      const points = Math.min(remaining, policy.pointsPerRepository);
      remaining -= points;
      return { candidate, duplicate: false, points };
    });
}
