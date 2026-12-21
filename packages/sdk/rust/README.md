# Vellum Rust SDK

Read, evaluate, build and decode V1 Claim Cells in Rust. The crate uses the same Molecule schema
and parser as Vellum's on-chain contract. It connects directly to CKB. The codecs and policy checks work offline.

## Install from source

Use Rust 1.92 or newer. Keep the repository checkout intact so Cargo can load the sibling
`vellum-claim-types` crate. Adjust this path relative to your application's `Cargo.toml`.
The crate is unpublished.

```toml
[dependencies]
vellum-sdk = { path = "../vellum/packages/sdk/rust" }
serde_json = "1"
```

## Build and decode an output

The example uses synthetic deployment locators, identifiers and a schema hash. Use the actual
deployment for your network and validate the payload against the chosen schema in your application.

```rust
use vellum_sdk::{Claim, ClaimScripts, Deployment, Did, ScriptHashType};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let deployment = |byte| Deployment {
        code_hash: [byte; 32],
        hash_type: ScriptHashType::Type,
    };
    let scripts = ClaimScripts {
        claim_type: deployment(1),
        did_type: deployment(2),
    };

    let subject: Did = "did:ckb:ceirceirceirceirceirceirceirceir".parse()?;
    let lock = scripts.subject_lock(deployment(3), subject);
    let payload = serde_json::from_str(r#"{"project":"example","level":2}"#)?;
    let claim = Claim::new(Did([4; 20]), 1_798_000_000, payload)?;
    let schema_hash = [5; 32];
    let cell = scripts.build_claim_cell(&claim, schema_hash, lock, None)?;

    let decoded = scripts.decode_claim_cell(&cell.output, &cell.output_data)?;
    assert_eq!(decoded.claim_id, cell.claim_id);
    assert_eq!(decoded.schema_hash, schema_hash);
    assert_eq!(decoded.claim, claim);
    Ok(())
}
```

- `Claim::new` generates a fresh nonce. Keep the same nonce and issuance time when retrying the same
  event. Set `expires_at` in Unix seconds if needed. It must be later than `issued_at`.
- `Claim::encode` and `Claim::decode` operate on the Molecule data alone. Payloads use canonical
  DAG-CBOR. Use integers for whole numbers in JavaScript's safe integer range. The 16 KiB limit
  covers the full encoded data, including framing and optional expiry.
- `build_claim_cell` accepts a complete subject lock. Pass `None` for the exact occupied capacity or
  specify a larger amount in shannons. A DID Lock binds the output to the subject's DID Type script.
- `decode_claim_cell` checks the Claim Type and issuer DID deployments, capacity and data format.
  Compare the output lock, schema hash and issuer with your own requirements before trusting a claim.

## Read claims and check policies

Use the default `rpc` feature with a Tokio runtime and a CKB node with its indexer enabled. To
use an existing backend, implement `Chain` and set `default-features = false` to omit the HTTP
client. The SDK checks the configured prefix and genesis block. Use a trusted node. These reads
depend on its live cell and transaction responses.

```rust
use vellum_sdk::*;

async fn check(client: &impl Chain, subject: Did, issuer: Did, hash: [u8; 32], at: u64)
    -> Result<bool, Error>
{
    let mut filter = ClaimFilter::new(Subject::Did(subject));
    filter.evaluation_time = Some(at);
    let result = read_claims(client, &ScriptConfig::testnet(), &filter).await?;
    let policy = ClaimPolicy {
        mode: PolicyMode::All,
        requirements: vec![ClaimPolicyRequirement { issuer, schema_hash: hash }],
    };
    check_policy(&result.claims, &policy, at)
}
```

- Query by DID or complete lock, optionally filtering by issuer and schema. Page sizes from
  1 to 100 control each request. The reader follows every page and groups duplicate IDs in
  indexer order. A failed scan returns an error. Inspect `result.invalid` for rejected cells.
- `LiveClaim::evidence()` exposes the cell, payload bytes, decoded V1 claim and evaluation time.
  `issuer_state()` distinguishes active, ambiguous, missing, deactivated and unavailable issuers.
  Deactivation requires a connected history of committed transactions ending in consumption.
- Pass one subject's results to `check_policy`. Only active issuers and claims active at the
  supplied Unix second count. Each issuer/schema pair counts once for `Any`, `All` or
  `Threshold(n)`. Without an evaluation time no claim qualifies. Use `parse_claim_payload` with
  a `ClaimSchema` to check the exact schema hash before running an application parser.
- Run `cargo run --locked --example read_testnet` to check the same live fixture as the
  TypeScript SDK. It uses the public Testnet node unless you set `CKB_RPC_URL`.

## Verify locally

Run in `packages/sdk/rust` with the pinned toolchain.

```sh
cargo fmt --all -- --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
```
