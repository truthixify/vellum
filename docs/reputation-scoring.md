# Reputation scoring

Vellum computes reputation from live, validated Claim Cells. The score is a reproducible view of
public evidence, not a second reputation record: the service keeps no reputation database and does
not issue a score claim. Given the same accepted claims, policy version, and evaluation time, the
result is identical.

The active Testnet policy is `vellum.reputation.v11`. Policies v1 through v10 remain exported.
Use `scoreReputationV10` to reproduce the previous scoring rules. The existing governance proposal
continues to use `scoreReputationV7`.

## Score model

The score is an integer from 0 to 1000. Category caps are fixed and missing evidence remains zero;
the result is never normalized around the categories a subject happens to have.

| Category     |  Maximum | Evidence scored in v11                                                    |
| ------------ | -------: | ------------------------------------------------------------------------- |
| Technical    |      300 | Accepted code-bearing GitHub work                                         |
| Contribution |      300 | GitHub work, eligible CKBoost quest completions and Rivet backups         |
| Community    |      200 | Strongest recognized Discord or Telegram community evidence               |
| Tenure       |      100 | Best verified GitHub or Discord account age                               |
| Recency      |      100 | Most recent accepted GitHub, Discord, Telegram, or Bluesky identity proof |
| **Overall**  | **1000** | Sum of category scores                                                    |

Technical points require qualifying GitHub work. Contribution points can also come from eligible
CKBoost quest completions and confirmed public repository backups on Rivet. Account ownership
alone earns neither.

### Identity tenure

Account age is measured from the provider account creation time to the explicit evaluation time.
GitHub and Discord use the same bands. When both are present, only the highest qualifying result
contributes.

| Account age        | Points |
| ------------------ | -----: |
| Less than 30 days  |      0 |
| At least 30 days   |     20 |
| At least 180 days  |     40 |
| At least 365 days  |     60 |
| At least 730 days  |     80 |
| At least 1460 days |    100 |

The rule IDs are `github-account-tenure.v5` and `discord-account-tenure.v5`. Telegram and Bluesky
claims do not contain a provider-backed account creation timestamp, so neither contributes tenure
points.

### Verification recency

Verification age is measured from `verified_at` to the evaluation time. An exact boundary enters
the next lower band. Only the highest qualifying result contributes.

| Verification age          | Points |
| ------------------------- | -----: |
| Less than 30 days         |    100 |
| 30 to less than 90 days   |     75 |
| 90 to less than 180 days  |     50 |
| 180 to less than 365 days |     25 |
| At least 365 days         |      0 |

The rule IDs are `github-verification-recency.v5`, `discord-verification-recency.v5`,
`telegram-verification-recency.v5`, and `bluesky-verification-recency.v5`.

### GitHub ecosystem contributions

`vellum.contribution.github.v1` records accepted public work from the 365 days before verification.
The signed snapshot still expires exactly 30 days after issuance. That deadline applies to
consumers requiring fresh proof. For reputation, v11 keeps previously verified merges and reviews
eligible after expiry, even when they fall outside the next collection window. This also applies
to existing claims without reissuance. A refresh can add new work and update identity Recency.

The contribution Claim Cell must still be live, have the correct signed lifetime and verification
time, and come from an active, trusted issuer. The accepted `vellum.social.github.v1` claim must
identify the same stable GitHub user ID. Spending the last Claim Cell that records a contribution
removes that work from the score. The service keeps no separate archive.

Repository eligibility comes from `ckb.public-contributions.v1`, a versioned registry keyed by
GitHub's stable repository node IDs. Names are display snapshots, so a rename does not change the
repository's identity. The registry contains 69 repositories:

- `ckb-devrel`: `ccc`, `offckb`, `create-ccc-app`, `known-scripts`, `ccc-locks`,
  `CKB-Developer-Resource`, `ssri-server`, `ccc-schedule-send`, and `nervdao`
- `nervosnetwork`: `ckb`, `ckb-vm`, `ckb-std`, `ckb-testtool`, `ckb-system-scripts`,
  `ckb-c-stdlib`, `ckb-cli`, `ckb-light-client`, `ckb-sdk-rust`, `ckb-sdk-go`, `ckb-sdk-java`,
  `ckb-sdk-ruby`, `neuron`, `molecule`, `sparse-merkle-tree`, `rfcs`, `docs.nervos.org`, `fiber`,
  `fiber-docs`, `fiber-py-integration-test`, `fiber-dashboard`, `fiber-scripts`, `fiber-sphinx`,
  `omnilock`, `anyone-can-pay`, `quantum-resistant-lock-script`, `ckb-py-integration-test`,
  `ckb-vm-contrib`, `ckb-standalone-debugger`, `ckb-script-templates`, `ckb-explorer`,
  `ckb-explorer-frontend`, `ckb-tui`, `ckb-discovery`, `ckb-sync`, `ckb-rpc-resources`,
  `ckb-vm-fuzzing-test`, `ckb-contract-tests`, `ckb-treasury-lab`, `CkbGuardian`, `ckb-js-vm`,
  `ckb-production-scripts`, `ckb-miscellaneous-scripts`, `capsule`, `ckb-light-test`,
  `force-bridge`, `force-bridge-btc`, `force-bridge-eth`, `tentacle`, and `ckb-auth`
- `ckb-js`: `ckb-sdk-js`, `lumos`, `kuai`, `ckit`, and `nexus`
- `RGBPlusPlus`: `rgbpp-sdk`, `btc-assets-api`, `rgbpp-explorer`, `ckb-bitcoin-spv`, and
  `ckb-bitcoin-spv-contracts`

The canonical IDs and current names live in
[`github-repositories.ts`](../apps/dashboard/server/verification/github-repositories.ts). Adding or
removing a repository requires a reviewed registry change. Forks are rejected unless their stable
repository ID has an explicit `allowFork` entry. The approved forks are `ckb-devrel/nervdao`,
`nervosnetwork/tentacle`, `nervosnetwork/ckb-auth`, and the five listed `RGBPlusPlus` repositories.
Keyword matches, repository ownership, stars, and activity outside the registry do not establish
eligibility.

Two artifact types qualify:

1. A pull request authored by the verified account and merged into an eligible repository.
2. One `APPROVED` or `CHANGES_REQUESTED` review by the verified account on another person's pull
   request that was later merged into an eligible repository.

Open or unmerged pull requests, comments, issues, repeated reviews of one pull request, self-review,
and direct activity in an unapproved repository award nothing. If the same pull request appears in
both searches, authorship takes precedence and it cannot stack as a review.

An artifact is Technical when at least one changed path is code, a test, a contract schema, build
configuration, CI configuration, or another executable project file. Documentation and other
non-code-only changes remain ecosystem contributions without Technical points. Line counts do not
affect points.

| Accepted artifact       | Technical | Contribution | Rule IDs                                                     |
| ----------------------- | --------: | -----------: | ------------------------------------------------------------ |
| Technical merged PR     |        60 |           30 | `github-merged-technical-pr.v5`, `github-merged-pr.v5`       |
| Non-technical merged PR |         0 |           30 | `github-merged-pr.v5`                                        |
| Technical formal review |        15 |           10 | `github-technical-review.v5`, `github-substantive-review.v5` |
| Other formal review     |         0 |           10 | `github-substantive-review.v5`                               |

Each snapshot records up to the 20 most recent qualifying artifacts, sorted by occurrence time
and then stable artifact ID. Fewer are retained to keep the exact encoded Claim data within
16 KiB. `eligible_artifact_count` discloses when qualifying artifacts were omitted by either bound.
Each record includes the repository node ID and current name, pull request and review
node IDs, pull number, title, URL, merge commit, merge time, activity time, changed-file count, and
classification.

V11 considers all eligible snapshots for the accepted account, newest issuance first. Equal
timestamps use ascending claim ID. Authorship takes precedence over a review of the same pull
request, even when the review appears in a newer snapshot. Stable artifact and pull request IDs
each count once across snapshots. For overlapping claims, each accepted claim lists only the
distinct work it supplies. Its `eligibleArtifactCount` still describes the original verification.
A fully redundant claim appears in `excludedEvidence` as `superseded`.

All snapshots share the same Technical and Contribution caps. The scorer applies them newest
snapshot first, in the recorded order within each snapshot. Artifacts remain visible after a cap
is reached. GitHub points apply first, followed by CKBoost and then Rivet.

Only OAuth accounts whose GitHub account type is `User` are accepted. The verifier rejects GitHub
bot identities before collecting contributions.

### CKBoost quest-completion history

`ckboost.quest.v1` records a completed CKBoost quest after its approved reward or points claim is
confirmed. Policy v11 accepts only the pinned schema hash from the trusted CKBoost issuer and only
quests in `ckboost.eligible-quests.v4`. The registry is keyed by the stable
`(campaign_type_id, quest_id)` pair; campaign and quest titles remain display snapshots.

Registry v4 adds three quests to the existing scoring rules.

| Campaign                                                                                                                  | Quest ID | Task                           | Classification |
| ------------------------------------------------------------------------------------------------------------------------- | -------: | ------------------------------ | -------------- |
| [Build on CKB 7](https://ckboost.netlify.app/campaign/0x56014597f45abc6d0442ef03bc940e166caafc861de1c675400ce163a92eeadc) |        1 | Send a multi-hop Fiber payment | Contribution   |
| [Build on CKB 8](https://ckboost.netlify.app/campaign/0x0846b87630f0c8cf2e4179bed0cf2b0dd0ed438b203a4be1129024465049cda9) |        1 | Pay to unlock a report         | Contribution   |
| Build on CKB 8                                                                                                            |        2 | Build a pay-to-unlock demo     | Delivery       |

Completing all three earns up to 60 Contribution points under `ckboost-completion-history.v11`.
Four completion units earn 40 points and the two distinct campaigns add 20. The existing
CKBoost and Contribution caps still apply.

Registry v3 added [Show Me the Use Case: Fiber Network Product Hackathon](https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450).
Registration (quest 1) records participation for zero points. Sharing project details (quest 2)
earns 10 points and project submission (quest 3) earns 20. The first scored quest in the campaign
adds another 10, for up to 40 Contribution points before the caps below.

V11 evaluates eligible live Claim Cells even when CKBoost issued them before the policy
update. A rewards-only transaction requires a separate portable claim from CKBoost to count.
Policy v7 uses registry v2, which added the Vellum Test Campaign to registry v1. The existing
public governance proposal uses v7 for voting weight.

Eligible quests have one of three classifications:

| Classification  | Completion units | Typical evidence                      |
| --------------- | ---------------: | ------------------------------------- |
| `participation` |                0 | Registration or social-only activity  |
| `contribution`  |                1 | Ecosystem, research, or on-chain task |
| `delivery`      |                2 | Final project or bounty delivery      |

The policy recomputes cumulative CKBoost contribution points from all accepted completions:

```text
depth   = 10 * min(total completion units, 5)
breadth = 10 * min(distinct campaigns with a scored completion, 5)

ckboost contribution = depth + breadth
maximum = 100
```

Raw `points_awarded` values are displayed as CKBoost platform rewards and never map directly to
Vellum points. Old and newly issued completions use the same formula, with no age reduction. A
participation-only quest remains accepted evidence with no direct points. GitHub contribution
evidence is applied first, so the normal 300-point Contribution category cap can reduce the points
shown on later CKBoost evidence even though the uncapped CKBoost history formula is bounded at 100.

One completion is counted for each `(campaign_type_id, quest_id, ckboost_user_type_id)` tuple.
Candidates are ordered by completion time and stable identifiers before scoring; later duplicates
are excluded. Unknown quests are excluded as `ineligible-quest`. Both distinct,
well-formed `approval_tx_hash` and `reward_claim_tx_hash` values are required, and `completed_at`
cannot be later than Claim Cell issuance.

The trusted CKBoost issuer is responsible for reconstructing and confirming the approval and final
reward-claim provenance before issuance. Policy v11 verifies the issuer DID and live controller
state, validates the required references, and exposes both transaction hashes for audit. It does
not independently decode CKBoost application transactions while scoring.

### Rivet repository backups

A [Rivet backup receipt](./schemas/rivet.repository-backup.v1.md) earns **5 Contribution points
per distinct public repository**, up to **25 points per profile**. The rule
`rivet-repository-backup.v10` applies after GitHub and CKBoost within the 300-point category cap.
A sixth eligible repository remains visible as accepted evidence with zero additional points.
Existing live receipts qualify without reissuance.

Rivet checks the linked GitHub account, the subject DID, public repository status and the
confirmed v2 backup anchor before issuing the receipt. Vellum relies on Rivet for those checks.
The scorer verifies the issuer, pinned schema, payload and claim lifetime. The backup time must
be at or before issuance. A backup records preservation activity and makes no claim about
authorship, repository ownership or code quality. The commit count has no effect on points.

Receipts are ordered by backup time and then claim ID, both ascending. Each accepted receipt
uses one GitHub repository ID and one backup output (transaction hash and output index). A receipt
that repeats either is excluded as `duplicate-backup`. Renames cannot earn extra points.

### CKB community history

Discord community evidence lists only the servers configured as recognized CKB communities. The
oldest current membership determines the category score; recognized role names remain visible
evidence but do not award arbitrary points.

| Membership age     | Points |
| ------------------ | -----: |
| Less than 30 days  |      0 |
| At least 30 days   |     40 |
| At least 180 days  |     80 |
| At least 365 days  |    120 |
| At least 730 days  |    160 |
| At least 1460 days |    200 |

The rule ID is `discord-ckb-membership-tenure.v5`. Community claims expire after exactly 30 days,
so the server must verify current membership again before stale evidence can contribute.

Telegram's Bot API proves current membership in configured chats but does not expose when a member
joined. An active `vellum.community.telegram.v1` claim therefore contributes a conservative fixed
40 points under `telegram-ckb-membership.v5`. It records the configured community name, chat type,
and current member role and expires after exactly 30 days.

Discord and Telegram community points do not stack. The source with more points contributes; equal
points use the more recently issued claim and then a stable provider-name tie-break. The other
valid community claim remains visible accepted evidence with no direct contribution.

## Trust and evidence selection

Policy v11 trusts Vellum issuer `did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no` for these schemas:

| Schema                          | Hash                                                                 |
| ------------------------------- | -------------------------------------------------------------------- |
| `vellum.social.github.v1`       | `0x25980dec7f198c7b228a621c61b911b8a20c55b340f398e495c4be65aa399f3c` |
| `vellum.contribution.github.v1` | `0xa08a1f034af0f1ebc75a6847dde6a90ee0c3dde63f3ffe4eaed248ea9e7730a1` |
| `vellum.social.discord.v1`      | `0x1d0169167b6c34b7818ba6932974679f8fd5284e4d5d79319da12f7d79df8b69` |
| `vellum.community.discord.v1`   | `0x3cba5b1c2967fee27bbde52d5e609137aa0d2cccaf68e1d8722e9b943e78f550` |
| `vellum.social.telegram.v1`     | `0xe8b7f0ba94a55a5676ab205d9e1a997e1953d1e5cb6b89fd295ad5d69356467f` |
| `vellum.community.telegram.v1`  | `0x8f8b0b59997ff96fde030314498c56008cb743006ae53b368339382640f8bd59` |
| `vellum.social.bluesky.v1`      | `0x60bfe9263501d3d17513463b9a3163793690dcf2b614ecc17d7dd52688a083f6` |

It separately trusts CKBoost issuer `did:ckb:tlitdhrdn7wdzmktk3kzhfua3ivpgiq2` for
`ckboost.quest.v1` at hash
`0x6f0fe424320c73627ac544d6666841623c2b15b88ffc93818dc9f78752dd8fae`. The verified-partner
registry records initial DID output
`0x7b848e46846536c837b9840c52b76de1e5d6cabdd92e59cf0acc21d17fcba2a0:0` and its observed
controller lock as verification metadata. Trust is pinned to the issuer DID, not that snapshot:
readers resolve the live DID Cell and current controller so legitimate key rotation does not change
the partner identity.

V10 trusts Rivet issuer `did:ckb:6jqzdh52zsc7ywbtfrexcewuor3vyxt3` only for
`rivet.repository-backup.v1` at hash
`0x53165e4ecfb86396f39b777bd7dca5b15994ae5ae2c330f0a4e49b733ab1b780`. Its
[observed DID output](https://testnet.explorer.nervos.org/transaction/0x37536986d5381c6dccc3264f9a773cdb3c765633bc869e0082bae823ed9bba60)
is at index 0. Readers resolve the current controller using the same policy as CKBoost.

The service scans every live Claim Cell for the subject before applying the trust policy. It does
not ask the SDK to hide other issuers or schemas, so present but rejected evidence remains visible.

Selection is deterministic:

1. Identical claim IDs count once. Every duplicate Cell is reported as `duplicate-claim`.
2. For one provider identity, the greatest `issued_at` wins. Bluesky uses its stable AT Protocol
   DID; the other providers use their stable account IDs. Equal timestamps use the
   lexicographically smaller claim ID.
3. Only one account per provider is accepted. Provider identity claims cannot stack tenure or
   recency.
4. Discord and Telegram community evidence each require the accepted identity claim for the same
   provider user ID.
5. Only the newest active community claim per provider user is accepted, and only the strongest
   community source contributes points.
6. GitHub contribution evidence requires the accepted GitHub identity claim for the same user ID.
7. GitHub work is combined across retained claims. Each artifact and pull request counts once.
8. CKBoost quests must appear in the published eligible-quest registry and carry both final
   transaction references.
9. Each CKBoost completion tuple counts once. Participation evidence remains visible without
   increasing depth or breadth.
10. Each Rivet repository ID and backup output counts at most once per profile.

At `evaluatedAt >= expiresAt`, only verified historical GitHub work can still qualify. Claims
issued after the checkpoint, malformed payloads, untrusted issuers, unsupported schemas, and claims
from missing, ambiguous, or deactivated issuers do not contribute. They appear in
`excludedEvidence` with a stable reason.

If the subject scan cannot be completed, or the current state of an otherwise trusted issuer is
unavailable, the entire result is `unavailable`. Vellum does not return a partial score as though it
were complete.

## API

The dashboard deployment exposes:

```text
GET /api/reputation/<did:ckb>
```

The endpoint is public, read-only, CORS-readable, Testnet-only, and does not require a connected
wallet. The server selects the current Unix time and returns it as `evaluatedAt`; callers cannot ask
the current-live-Cell endpoint to imply a historical chain snapshot.

An available response returns HTTP `200` with the aggregate, all five categories, accepted
evidence, excluded evidence, and `policyVersion: "vellum.reputation.v11"`. The response format
remains version `1`. The parser also accepts v8 through v10 responses using their original CKBoost
registry and rule. Rivet evidence is supported starting with v10. V8 allows a single unexpired
GitHub contribution snapshot.

Discord community evidence includes the matching identity Claim reference, configured community
names, join timestamps, and recognized roles. Telegram community evidence includes its matching
identity Claim reference, configured community names, chat types, and current roles. GitHub
contribution evidence includes its matching identity Claim reference, the registry version,
evidence window, artifact details, rule IDs, and points. Bluesky evidence includes the stable
AT Protocol DID and current handle.
CKBoost evidence includes the registry version, stable campaign and quest identifiers, display
snapshots, classification, completion units and time, raw reward points, and both provenance
transaction hashes. Rivet evidence includes the canonical backup payload in `rivetBackup`, including
the stable repository ID and anchor output reference. An incomplete chain read returns HTTP `503`,
`status: "unavailable"`, and no score fields.

## Interpretation

A social identity claim proves that the Vellum issuer verified control of that account at a stated
time. The Bluesky claim binds a current handle to the stable AT Protocol DID returned by the
provider. Discord and Telegram community claims additionally record current membership facts returned
for explicitly configured CKB communities. A GitHub contribution claim records public artifacts
accepted by maintainers of repositories named by the policy; it does not prove identity uniqueness
or make a universal judgment about skill. A CKBoost claim records a completion attested by the
trusted CKBoost issuer and preserves inspectable transaction references; it does not make CKBoost's
raw reward points interchangeable with Vellum score points. Consumers should inspect the evidence
and choose thresholds appropriate to their own use; governance eligibility is not defined by this
policy.

## Verification

Run the deterministic package and server tests with:

```bash
bun run --cwd packages/scoring test
bun run --cwd apps/dashboard test
```

Run the opt-in live Testnet check with:

```bash
bun run --cwd apps/dashboard test:reputation:testnet
```
