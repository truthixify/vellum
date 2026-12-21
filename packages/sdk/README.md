# Vellum SDKs

Use [`@usevellum/sdk` for TypeScript](./ts/README.md) or [`vellum-sdk` for Rust](./rust/README.md).
Both implement the [Claim Cell protocol](../../docs/claim-cell.md). Applications choose the trusted
CKB node, accepted issuers and schemas. Wallets retain signing and submission.

| Operation                                   | TypeScript          | Rust                                   |
| ------------------------------------------- | ------------------- | -------------------------------------- |
| Encode or decode a versioned claim          | `ClaimData`         | `Claim::encode`, `Claim::decode`       |
| Encode or decode the V1 table               | `ClaimDataV1`       | `Claim::encode_v1`, `Claim::decode_v1` |
| Scan a DID or lock                          | `readClaims`        | `read_claims`                          |
| Parse a schema-bound payload                | `parseClaimPayload` | `parse_claim_payload`                  |
| Check issuer and schema requirements        | `checkPolicy`       | `check_policy`                         |
| Build an unsigned transaction               | `writeClaim`        | `write_claim`                          |
| Build an atomic batch of up to eight claims | `writeClaims`       | `write_claims`                         |

Both suites check the same [V1 vectors](./claim-v1.vectors.json) for identical output bytes,
data, capacity and claim IDs. The [TypeScript test](./ts/testnet/read-claims.test.ts) and
[Rust example](./rust/examples/read_testnet.rs) read the same public Testnet claim.
